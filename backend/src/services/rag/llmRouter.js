/**
 * Unified Role-Based Multi-Provider LLM Router.
 *
 * Supports:
 *   - Nebius Token Factory (NVIDIA Nemotron Nano/Super/Ultra, Moonshot Kimi K2/K3, DeepSeek)
 *   - Google Gemini (fast_lite, standard, advanced, search grounding, context caching)
 *   - DeepSeek (deepseek-chat, deepseek-reasoner)
 *
 * Mirrors AdultGPT's role-based ensemble + automatic fallback chain:
 *   - `fast`:      query contextualization, query decomposition
 *   - `agent`:     standard grounded RAG Q&A
 *   - `reasoning`: complex multi-hop synthesis & Self-RAG grounded repair
 */

const config = require('../../config/env');
const { runWithUsageContext, iterateWithUsageContext } = require('../usageContext');
const {
  getGenerativeModel,
  getSearchGroundedModel,
  selectModelTier,
  withRetryOnRateLimit,
  requestQueue,
  MODELS,
} = require('../../config/gemini');
const { isNebiusAvailable, callNebiusChat, streamNebiusChat } = require('../../config/nebius');
const { isDeepSeekAvailable, callDeepSeekChat, streamDeepSeekChat } = require('../../config/deepseek');

const ROLE_TO_GEMINI_TIER = {
  fast: 'fast_lite',
  agent: 'standard',
  reasoning: 'advanced',
};

function extractGroundingSources(result) {
  const groundingChunks =
    result?.response?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  return groundingChunks
    .filter(chunk => chunk.web?.uri)
    .map(chunk => ({
      title: chunk.web.title || '',
      url: chunk.web.uri,
    }));
}

function isGeminiConfigured() {
  return Boolean(
    (config.geminiApiKeys && config.geminiApiKeys.length > 0) || config.geminiApiKey,
  );
}

/**
 * Determine the ordered provider fallback chain for a call.
 */
function getProviderChain({
  role = 'agent',
  useWeb = false,
  hasCache = false,
  customChain = null,
  dataClass = 'student_data',
} = {}) {
  // Student data never goes to DeepSeek (operated from China; hardest transfer
  // to defend for minors' data). Only teacher-side content may use it.
  const allowed = list => (dataClass === 'teacher_content' ? list : list.filter(p => p !== 'deepseek'));
  let base;
  if (Array.isArray(customChain) && customChain.length > 0) {
    base = [...customChain];
  } else if (Array.isArray(config.llmProviderChain) && config.llmProviderChain.length > 0) {
    base = [...config.llmProviderChain];
  } else if (isNebiusAvailable()) {
    base = ['nebius', 'gemini', 'deepseek'];
  } else {
    base = ['gemini', 'deepseek', 'nebius'];
  }

  // Gemini-native capabilities (Search Grounding & Context Caching) prioritize Gemini first
  if (useWeb || hasCache) {
    return allowed(['gemini', ...base.filter(p => p !== 'gemini')]);
  }

  // Deduplicate while preserving order
  return allowed([...new Set(base)]);
}

function buildDefaultProviders() {
  return {
    nebius: {
      isAvailable: isNebiusAvailable,
      async generate({ role, prompt, systemPrompt }) {
        const res = await callNebiusChat({ role, systemPrompt, userPrompt: prompt });
        return { text: res.content, model: res.model, webSources: [] };
      },
      async *stream({ role, prompt, systemPrompt }) {
        for await (const ev of streamNebiusChat({ role, systemPrompt, userPrompt: prompt })) {
          yield ev;
        }
      },
    },

    gemini: {
      isAvailable: isGeminiConfigured,
      async generate({ role, prompt, systemPrompt, useWeb, cachedContent }) {
        const tier = selectModelTier({}) === 'advanced' && role === 'agent'
          ? 'advanced'
          : (ROLE_TO_GEMINI_TIER[role] || 'standard');
        const fullPrompt = systemPrompt ? `${systemPrompt}\n\n${prompt}` : prompt;

        const result = await withRetryOnRateLimit(async () => {
          if (cachedContent) {
            const model = getGenerativeModel(tier);
            return model.generateContent({
              contents: [{ role: 'user', parts: [{ text: fullPrompt }] }],
              cachedContent,
            });
          }
          const model = useWeb ? getSearchGroundedModel(tier) : getGenerativeModel(tier);
          return model.generateContent(fullPrompt);
        }, 2, 0);

        return {
          text: result.response.text(),
          model: MODELS[tier] || MODELS.standard,
          webSources: useWeb ? extractGroundingSources(result) : [],
        };
      },
      async *stream({ role, prompt, systemPrompt, useWeb, cachedContent }) {
        const tier = selectModelTier({}) === 'advanced' && role === 'agent'
          ? 'advanced'
          : (ROLE_TO_GEMINI_TIER[role] || 'standard');
        const fullPrompt = systemPrompt ? `${systemPrompt}\n\n${prompt}` : prompt;

        const streamResult = await requestQueue.execute(async () => {
          const model = useWeb ? getSearchGroundedModel(tier) : getGenerativeModel(tier);
          if (cachedContent) {
            return model.generateContentStream({
              contents: [{ role: 'user', parts: [{ text: fullPrompt }] }],
              cachedContent,
            });
          }
          return model.generateContentStream(fullPrompt);
        }, 0);

        for await (const chunk of streamResult.stream) {
          const text = chunk.text();
          if (text) yield { type: 'text', text };
        }

        let webSources = [];
        if (useWeb && streamResult.response) {
          try {
            const fullResponse = await streamResult.response;
            webSources = extractGroundingSources({ response: fullResponse });
          } catch {
            // Non-blocking
          }
        }

        yield {
          type: 'meta',
          model: MODELS[tier] || MODELS.standard,
          provider: 'gemini',
          webSources,
        };
      },
    },

    deepseek: {
      isAvailable: isDeepSeekAvailable,
      async generate({ role, prompt, systemPrompt }) {
        const modelName = role === 'reasoning' ? 'deepseek-chat' : 'deepseek-chat';
        const text = await callDeepSeekChat(systemPrompt, prompt);
        return { text, model: modelName, webSources: [] };
      },
      async *stream({ prompt, systemPrompt }) {
        for await (const ev of streamDeepSeekChat(systemPrompt, prompt, 'deepseek-chat')) {
          yield ev;
        }
      },
    },
  };
}

/**
 * Non-streaming generation with automatic multi-provider fallback.
 */
async function generateWithRouter({
  role = 'agent',
  prompt,
  systemPrompt = null,
  useWeb = false,
  cachedContent = null,
  customChain = null,
  providersOverride = null,
  dataClass = 'student_data',
}) {
  const providers = providersOverride || buildDefaultProviders();
  const chain = getProviderChain({
    role,
    useWeb,
    hasCache: Boolean(cachedContent),
    customChain,
    dataClass,
  });

  const callLog = [];
  const errors = [];

  for (const name of chain) {
    const adapter = providers[name];
    if (!adapter || !adapter.isAvailable()) {
      continue;
    }

    const started = Date.now();
    try {
      const res = await runWithUsageContext({ dataClass }, () =>
        adapter.generate({ role, prompt, systemPrompt, useWeb, cachedContent }));
      const ms = Date.now() - started;
      callLog.push({ role, provider: name, model: res.model || '', ms, ok: true });
      return {
        text: res.text || '',
        provider: name,
        model: res.model || '',
        webSources: res.webSources || [],
        callLog,
      };
    } catch (err) {
      const ms = Date.now() - started;
      const msg = err?.message || String(err);
      callLog.push({ role, provider: name, model: '', ms, ok: false, error: msg.slice(0, 200) });
      errors.push(`${name}: ${msg}`);
    }
  }

  throw new Error(`All LLM providers failed (${errors.join('; ') || 'none configured'})`);
}

/**
 * Streaming generation with automatic multi-provider fallback.
 * If a provider fails before emitting any tokens, seamlessly falls back to the next provider.
 */
async function* streamWithRouter({
  role = 'agent',
  prompt,
  systemPrompt = null,
  useWeb = false,
  cachedContent = null,
  customChain = null,
  providersOverride = null,
  dataClass = 'student_data',
}) {
  const providers = providersOverride || buildDefaultProviders();
  const chain = getProviderChain({
    role,
    useWeb,
    hasCache: Boolean(cachedContent),
    customChain,
    dataClass,
  });

  const callLog = [];
  const errors = [];

  for (const name of chain) {
    const adapter = providers[name];
    if (!adapter || !adapter.isAvailable()) {
      continue;
    }

    const started = Date.now();
    let emittedTokens = false;
    let resolvedModel = '';
    let webSources = [];

    try {
      for await (const ev of iterateWithUsageContext(
        { dataClass },
        adapter.stream({ role, prompt, systemPrompt, useWeb, cachedContent }),
      )) {
        if (ev.type === 'text' && ev.text) {
          emittedTokens = true;
          yield { type: 'text', text: ev.text };
        } else if (ev.type === 'meta') {
          resolvedModel = ev.model || '';
          webSources = ev.webSources || [];
        }
      }

      const ms = Date.now() - started;
      callLog.push({ role, provider: name, model: resolvedModel, ms, ok: true });
      yield {
        type: 'meta',
        provider: name,
        model: resolvedModel,
        webSources,
        callLog,
      };
      return;
    } catch (err) {
      const ms = Date.now() - started;
      const msg = err?.message || String(err);
      callLog.push({ role, provider: name, model: resolvedModel, ms, ok: false, error: msg.slice(0, 200) });
      errors.push(`${name}: ${msg}`);

      // Only fall back if no tokens were streamed to the client yet
      if (emittedTokens) {
        throw err;
      }
    }
  }

  throw new Error(`All streaming LLM providers failed (${errors.join('; ') || 'none configured'})`);
}

module.exports = {
  getProviderChain,
  generateWithRouter,
  streamWithRouter,
};
