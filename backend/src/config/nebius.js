/**
 * Nebius Token Factory Client (NVIDIA Nemotron, Moonshot Kimi, DeepSeek open models).
 *
 * Mirrors AdultGPT's dynamic model discovery pattern:
 * Instead of hard-coding brittle model IDs, `listNebiusModels()` queries
 * `GET /v1/models` (1-hour TTL cache) and `pickNebiusModel(ids, role)` selects
 * the best available model for each role (`fast`, `agent`, `reasoning`, `vision`).
 * Admins/envs can still pin an exact model ID via NEBIUS_MODEL_<ROLE>.
 */

const OpenAI = require('openai');
const config = require('./env');
const { recordChatCompletionUsage } = require('../services/usageLedger');

const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const _modelListCache = new Map(); // baseUrl -> { timestamp, ids }

let client = null;

if (config.nebiusApiKey) {
  client = new OpenAI({
    baseURL: config.nebiusBaseUrl,
    apiKey: config.nebiusApiKey,
    timeout: 60_000,
  });
  console.log('[Nebius] Token Factory client available');
} else {
  console.log('[Nebius] No NEBIUS_API_KEY set, using Gemini/DeepSeek');
}

// Role preference hints (first model ID containing all words of a hint wins)
const ROLE_HINTS = {
  fast: [
    ['nemotron', 'nano'],
    ['nemotron', 'lightning'],
    ['deepseek', 'flash'],
    ['kimi'],
    ['nemotron'],
  ],
  agent: [
    ['kimi', 'k2'],
    ['kimi'],
    ['nemotron', 'super'],
    ['nemotron', 'ultra'],
    ['nemotron'],
  ],
  reasoning: [
    ['nemotron', 'ultra'],
    ['kimi', 'k3'],
    ['kimi'],
    ['nemotron', 'super'],
    ['deepseek', 'r1'],
    ['deepseek', 'v3'],
    ['nemotron'],
  ],
  vision: [
    ['nemotron', 'vl'],
    ['nemotron', 'omni'],
    ['kimi', 'vl'],
  ],
};

function isNebiusAvailable() {
  return !!client;
}

/**
 * Pick the best model ID for a given role from a list of available model IDs.
 * @param {string[]} ids
 * @param {'fast'|'agent'|'reasoning'|'vision'} role
 * @returns {string|null}
 */
function pickNebiusModel(ids = [], role = 'agent') {
  if (!Array.isArray(ids) || ids.length === 0) return null;
  const lowered = ids.map(id => [id, String(id).toLowerCase()]);
  const hints = ROLE_HINTS[role] || ROLE_HINTS.agent;

  for (const words of hints) {
    for (const [original, low] of lowered) {
      if (words.every(w => low.includes(w))) {
        return original;
      }
    }
  }
  return null;
}

/**
 * Fetch available model IDs from Nebius Token Factory `/v1/models` (cached 1h).
 */
async function listNebiusModels({ refresh = false, fetchFn } = {}) {
  if (!config.nebiusApiKey && !fetchFn) return [];

  const baseUrl = (config.nebiusBaseUrl || 'https://api.tokenfactory.nebius.com/v1').replace(/\/+$/, '');
  const cached = _modelListCache.get(baseUrl);
  if (cached && !refresh && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return cached.ids;
  }

  const doFetch = fetchFn || fetch;
  const res = await doFetch(`${baseUrl}/models`, {
    headers: {
      Authorization: `Bearer ${config.nebiusApiKey || ''}`,
      Accept: 'application/json',
    },
  });

  if (!res.ok) {
    throw new Error(`Nebius /models failed with HTTP ${res.status}`);
  }

  const json = await res.json();
  const ids = (json.data || [])
    .map(m => m && m.id)
    .filter(Boolean)
    .map(String)
    .sort();

  _modelListCache.set(baseUrl, { timestamp: Date.now(), ids });
  return ids;
}

/**
 * Resolve the model ID to use for a role (pinned env override or live discovery).
 */
async function resolveNebiusModel(role = 'agent', opts = {}) {
  const pinned = config.nebiusModels?.[role];
  if (pinned) return pinned;

  const ids = await listNebiusModels(opts);
  const chosen = pickNebiusModel(ids, role);
  if (!chosen) {
    throw new Error(`Nebius: no suitable model found for role "${role}"`);
  }
  return chosen;
}

async function callWithRetry(fn, retries = 2, backoff = 1500) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const status = err.status || err.statusCode;
      if ((status === 429 || status === 503) && attempt < retries) {
        await new Promise(r => setTimeout(r, backoff * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
}

function buildMessages(systemPrompt, userPrompt) {
  const messages = [];
  if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
  messages.push({ role: 'user', content: userPrompt || systemPrompt || '' });
  return messages;
}

/**
 * Non-streaming chat completion on Nebius Token Factory.
 */
async function callNebiusChat({
  role = 'agent',
  model = null,
  systemPrompt = null,
  userPrompt,
  temperature = 0.2,
  maxTokens,
}) {
  if (!client) throw new Error('Nebius client not initialized');

  const resolvedModel = model || await resolveNebiusModel(role);
  const messages = buildMessages(systemPrompt, userPrompt);

  const completion = await callWithRetry(() =>
    client.chat.completions.create({
      model: resolvedModel,
      messages,
      temperature,
      ...(maxTokens ? { max_tokens: maxTokens } : {}),
    }),
  );

  recordChatCompletionUsage({
    provider: 'nebius',
    model: resolvedModel,
    usage: completion.usage,
    inputText: messages.map(m => m.content).join('\n'),
    outputText: completion.choices?.[0]?.message?.content,
  });

  return {
    content: completion.choices?.[0]?.message?.content || '',
    model: resolvedModel,
    provider: 'nebius',
  };
}

/**
 * Streaming chat completion on Nebius Token Factory.
 * Yields `{ type: 'text', text }` and finishes with `{ type: 'meta', model, provider: 'nebius' }`.
 */
async function* streamNebiusChat({
  role = 'agent',
  model = null,
  systemPrompt = null,
  userPrompt,
  temperature = 0.2,
  maxTokens,
}) {
  if (!client) throw new Error('Nebius client not initialized');

  const resolvedModel = model || await resolveNebiusModel(role);
  const messages = buildMessages(systemPrompt, userPrompt);

  const stream = await callWithRetry(() =>
    client.chat.completions.create({
      model: resolvedModel,
      messages,
      temperature,
      stream: true,
      ...(maxTokens ? { max_tokens: maxTokens } : {}),
    }),
  );

  // No stream_options here: not every Nebius model is confirmed to accept
  // include_usage, so stream usage is estimated from text length (flagged).
  let usage = null;
  let streamed = '';
  try {
    for await (const chunk of stream) {
      if (chunk.usage) usage = chunk.usage;
      const delta = chunk.choices?.[0]?.delta?.content;
      if (delta) {
        streamed += delta;
        yield { type: 'text', text: delta };
      }
    }
  } finally {
    recordChatCompletionUsage({
      provider: 'nebius',
      model: resolvedModel,
      usage,
      inputText: messages.map(m => m.content).join('\n'),
      outputText: streamed,
    });
  }

  yield { type: 'meta', model: resolvedModel, provider: 'nebius' };
}

module.exports = {
  ROLE_HINTS,
  isNebiusAvailable,
  pickNebiusModel,
  listNebiusModels,
  resolveNebiusModel,
  callNebiusChat,
  streamNebiusChat,
};
