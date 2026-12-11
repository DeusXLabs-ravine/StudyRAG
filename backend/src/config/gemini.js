const { GoogleGenerativeAI } = require('@google/generative-ai');
const { GoogleAICacheManager } = require('@google/generative-ai/server');
const { geminiApiKey, geminiApiKeys } = require('./env');
const { recordUsage } = require('../services/usageLedger');

// ─── GeminiKeyPool: Round-Robin Multi-Key Management ──────────

class GeminiKeyPool {
  constructor(apiKeys) {
    this.entries = apiKeys.map((key, idx) => ({
      key: key.slice(0, 8) + '...',
      genAI: new GoogleGenerativeAI(key),
      rateLimitedUntil: 0,
      slot: idx + 1,
    }));
    this.index = 0;
    this.lastUsedEntry = null;
    this.cooldownMs = 60_000;
  }

  getClient() {
    const now = Date.now();
    const total = this.entries.length;
    if (total === 0) throw new Error('Gemini API key not configured');

    for (let i = 0; i < total; i++) {
      const entry = this.entries[this.index % total];
      this.index = (this.index + 1) % total;
      if (entry.rateLimitedUntil <= now) {
        this.lastUsedEntry = entry;
        return entry;
      }
    }

    // All keys are rate-limited — return the one whose cooldown expires soonest
    const soonest = [...this.entries].sort((a, b) => a.rateLimitedUntil - b.rateLimitedUntil)[0];
    const waitMs = soonest.rateLimitedUntil - now;
    console.warn(`[GeminiKeyPool] All keys rate-limited, soonest available in ${Math.ceil(waitMs / 1000)}s`);
    this.lastUsedEntry = soonest;
    return soonest;
  }

  markRateLimited(entry, cooldownMs = this.cooldownMs) {
    if (!entry) return;
    entry.rateLimitedUntil = Date.now() + cooldownMs;
    console.warn(`[GeminiKeyPool] Key ${entry.key} (slot ${entry.slot}) sidelined, cooldown ${cooldownMs}ms`);
  }
}

// ─── Priority Request Queue ───────────────────────────────────
// Limits concurrent Gemini API calls to prevent overload at scale.
// Priority 0 = user-facing (interactive), 1 = background (generation).

class GeminiRequestQueue {
  constructor(maxConcurrent = 15) {
    this.maxConcurrent = maxConcurrent;
    this.running = 0;
    this.queue = []; // { fn, resolve, reject, priority }
    this.stats = { enqueued: 0, completed: 0, errored: 0, peakConcurrent: 0 };
  }

  /**
   * Execute an async function with concurrency control.
   * @param {Function} fn - Async function to execute
   * @param {number} priority - 0 = high (user-facing), 1 = low (background)
   */
  async execute(fn, priority = 0) {
    this.stats.enqueued++;
    if (this.running < this.maxConcurrent) {
      return this._run(fn);
    }
    // Queue the request, sorted by priority (lower = higher priority)
    return new Promise((resolve, reject) => {
      const item = { fn, resolve, reject, priority };
      // Insert in priority order (binary search for efficiency)
      let lo = 0, hi = this.queue.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (this.queue[mid].priority <= priority) lo = mid + 1;
        else hi = mid;
      }
      this.queue.splice(lo, 0, item);
    });
  }

  async _run(fn) {
    this.running++;
    if (this.running > this.stats.peakConcurrent) {
      this.stats.peakConcurrent = this.running;
    }
    try {
      const result = await fn();
      this.stats.completed++;
      return result;
    } catch (err) {
      this.stats.errored++;
      throw err;
    } finally {
      this.running--;
      this._drain();
    }
  }

  _drain() {
    while (this.running < this.maxConcurrent && this.queue.length > 0) {
      const { fn, resolve, reject } = this.queue.shift();
      this._run(fn).then(resolve, reject);
    }
  }

  getStats() {
    return {
      ...this.stats,
      running: this.running,
      queued: this.queue.length,
      maxConcurrent: this.maxConcurrent,
    };
  }
}

// ─── Initialize Pool & Queue ──────────────────────────────────

const keys = geminiApiKeys && geminiApiKeys.length > 0 ? geminiApiKeys : (geminiApiKey ? [geminiApiKey] : []);

if (keys.length === 0) {
  console.warn('WARNING: No GEMINI_API_KEY(s) set. AI features will not work.');
}

const keyPool = keys.length > 0 ? new GeminiKeyPool(keys) : null;
const cacheManager = keys.length > 0 ? new GoogleAICacheManager(keys[0]) : null; // Use first key for cache management

// Concurrency limit: ~15 per key (Gemini rate limit is ~15 RPM for free, 1500 for paid)
const maxConcurrent = Math.max(15, keys.length * 15);
const requestQueue = new GeminiRequestQueue(maxConcurrent);

if (keys.length > 0) {
  console.log(`[GeminiKeyPool] ${keys.length} key(s), max ${maxConcurrent} concurrent requests`);
}

// ─── Model Configuration ──────────────────────────────────────
// Primary models per tier. 3-pro is deprecated March 9 2026 → migrated to 3.1-pro.
const MODELS = {
  fast: process.env.GEMINI_MODEL_FAST || 'gemini-3.1-flash-lite',
  // Lower-latency tier for structurally-simple, quality-tolerant calls
  // (page summaries, module outlines). ~30-50% faster per call.
  fast_lite: process.env.GEMINI_MODEL_FAST_LITE || 'gemini-3.1-flash-lite',
  standard: process.env.GEMINI_MODEL_STANDARD || 'gemini-3.1-flash-lite',
  advanced: process.env.GEMINI_MODEL_ADVANCED || 'gemini-2.5-flash',
  imageGen: [
    'gemini-2.5-flash-image', // Supports image generation in some versions
    'gemini-3-pro-image-preview',
    'gemini-3.1-flash-image-preview',
  ],
};

// Fallback chains per tier. Includes cross-tier fallbacks so paid-only models
// degrade gracefully to free-tier models on free API keys.
//
// Every model here was probed live on 2026-08-22. gemini-2.0-flash-lite,
// gemini-2.0-flash, gemini-3-pro-preview and gemini-2.5-pro have been
// DECOMMISSIONED by Google and now return 404 — they were silently poisoning
// these chains, so any request that fell through to them failed outright after
// burning its retries. Removed rather than reordered.
//
// Verify with scripts/probe-models.js before adding a model here.
const FALLBACK_MODELS = {
  // NOTE: gemini-3.5-flash-lite is deliberately absent from these two chains.
  // It is reachable, but REJECTS generationConfig.thinkingConfig.thinkingBudget = 0
  // with a 400 — and every module/quiz generation call sets exactly that (thinking
  // tokens otherwise consume the output budget and truncate the JSON). Leaving it
  // here would produce a failure that only appears once the models above it are
  // rate limited, i.e. under load.
  fast: ['gemini-2.5-flash-lite', 'gemini-2.5-flash'],
  fast_lite: ['gemini-2.5-flash-lite', 'gemini-2.5-flash'],
  standard: ['gemini-2.5-flash-lite', 'gemini-2.5-flash'],
  advanced: [
    'gemini-3.1-flash-lite',
    'gemini-2.5-flash-lite',
  ],
};

// ─── Model Health Tracker ─────────────────────────────────────
// Tracks which models are currently failing. When a model hits 429/quota/unavailable,
// it's marked unhealthy for a cooldown period. Model getters auto-skip unhealthy models
// and fall back to the next in the chain. Resets automatically after cooldown.

const _modelHealth = {}; // { modelName: { failedUntil: timestamp, reason: string } }

function markModelUnhealthy(modelName, cooldownMs = 60_000, reason = '') {
  _modelHealth[modelName] = { failedUntil: Date.now() + cooldownMs, reason };
  console.warn(`[ModelHealth] "${modelName}" marked unhealthy for ${cooldownMs / 1000}s${reason ? ': ' + reason : ''}`);
}

function isModelHealthy(modelName) {
  const health = _modelHealth[modelName];
  if (!health) return true;
  if (health.failedUntil <= Date.now()) {
    delete _modelHealth[modelName]; // Cooldown expired, give it another chance
    return true;
  }
  return false;
}

/**
 * Resolve the best available model name for a tier, skipping unhealthy models.
 * Falls through the entire chain: primary → fallback1 → fallback2 → ... → last resort.
 */
function resolveModel(tier) {
  const primary = MODELS[tier] || MODELS.standard;
  const fallbacks = FALLBACK_MODELS[tier] || [];
  const chain = [primary, ...fallbacks];

  for (const modelName of chain) {
    if (isModelHealthy(modelName)) return modelName;
  }

  // All unhealthy — use the one whose cooldown expires soonest
  const soonest = chain
    .filter(m => _modelHealth[m])
    .sort((a, b) => _modelHealth[a].failedUntil - _modelHealth[b].failedUntil)[0];
  return soonest || primary;
}

// ─── Model Getters (auto-fallback) ────────────────────────────

/**
 * Record a Gemini response's token usage in the AI usage ledger. Thinking
 * tokens are billed as output, so they are added to the output count.
 */
function recordGeminiUsage(modelName, response) {
  const um = response?.usageMetadata;
  if (!um) return;
  recordUsage({
    provider: 'gemini',
    model: modelName,
    inputTokens: um.promptTokenCount || 0,
    outputTokens: (um.candidatesTokenCount || 0) + (um.thoughtsTokenCount || 0),
    cachedTokens: um.cachedContentTokenCount || 0,
  });
}

/**
 * Wrap a Gemini model so every generateContent / generateContentStream call is
 * recorded, without touching the ~15 services that call it directly.
 */
function withUsageTracking(model, modelName) {
  return new Proxy(model, {
    get(target, prop) {
      const value = Reflect.get(target, prop, target);
      if (prop === 'generateContent') {
        return async (...args) => {
          const result = await value.apply(target, args);
          recordGeminiUsage(modelName, result?.response);
          return result;
        };
      }
      if (prop === 'generateContentStream') {
        return async (...args) => {
          const result = await value.apply(target, args);
          Promise.resolve(result?.response)
            .then(r => recordGeminiUsage(modelName, r))
            .catch(() => {});
          return result;
        };
      }
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

function getGenerativeModel(tier = 'standard') {
  if (!keyPool) throw new Error('Gemini API key not configured');
  const entry = keyPool.getClient();
  const modelName = resolveModel(tier);
  return withUsageTracking(entry.genAI.getGenerativeModel({ model: modelName }), modelName);
}

function getSearchGroundedModel(tier = 'standard') {
  if (!keyPool) throw new Error('Gemini API key not configured');
  const entry = keyPool.getClient();
  const modelName = resolveModel(tier);
  return withUsageTracking(entry.genAI.getGenerativeModel({
    model: modelName,
    tools: [{ googleSearch: {} }],
  }), modelName);
}

function getUrlContextModel(tier = 'standard') {
  if (!keyPool) throw new Error('Gemini API key not configured');
  const entry = keyPool.getClient();
  const modelName = resolveModel(tier);
  return withUsageTracking(entry.genAI.getGenerativeModel({
    model: modelName,
    tools: [{ urlContext: {} }],
  }), modelName);
}

function getSearchAndUrlModel(tier = 'standard') {
  if (!keyPool) throw new Error('Gemini API key not configured');
  const entry = keyPool.getClient();
  const modelName = resolveModel(tier);
  return withUsageTracking(entry.genAI.getGenerativeModel({
    model: modelName,
    tools: [{ googleSearch: {} }, { urlContext: {} }],
  }), modelName);
}

/**
 * Run Gemini Deep Research via REST API (Interactions API).
 * Returns { text, sources } or null if unavailable/failed.
 * This is async — it polls until complete or timeout.
 */
async function runDeepResearch(prompt, { timeoutMs = 600_000, pollIntervalMs = 5_000 } = {}) {
  if (!keyPool) throw new Error('Gemini API key not configured');
  const entry = keyPool.getClient();
  const rawKey = geminiApiKeys?.find(k => k.slice(0, 8) === entry.key.replace('...', '')) || geminiApiKey;
  if (!rawKey) throw new Error('Could not resolve raw API key for Deep Research');

  const baseUrl = 'https://generativelanguage.googleapis.com/v1beta';

  // Step 1: Create the interaction
  const createRes = await fetch(`${baseUrl}/interactions?key=${rawKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      agentId: 'deep-research-pro-preview-12-2025',
      userInput: { text: prompt },
      background: true,
      store: true,
    }),
  });

  if (!createRes.ok) {
    const errBody = await createRes.text();
    throw new Error(`Deep Research create failed (${createRes.status}): ${errBody}`);
  }

  const interaction = await createRes.json();
  const interactionId = interaction.name || interaction.id;
  if (!interactionId) throw new Error('Deep Research: no interaction ID returned');

  console.log(`[DeepResearch] Started interaction ${interactionId}`);

  // Step 2: Poll until complete
  const startTime = Date.now();
  while (Date.now() - startTime < timeoutMs) {
    await new Promise(r => setTimeout(r, pollIntervalMs));

    const pollRes = await fetch(`${baseUrl}/${interactionId}?key=${rawKey}`);
    if (!pollRes.ok) {
      console.warn(`[DeepResearch] Poll failed (${pollRes.status}), retrying...`);
      continue;
    }

    const state = await pollRes.json();
    const status = state.status || state.state;

    if (status === 'COMPLETED' || status === 'completed') {
      // Extract text and sources from the response
      const outputText = state.outputText || state.response?.text || '';
      const sources = (state.groundingMetadata?.groundingChunks || [])
        .filter(c => c.web?.uri)
        .map(c => ({ title: c.web.title || '', url: c.web.uri }));

      console.log(`[DeepResearch] Completed in ${Math.round((Date.now() - startTime) / 1000)}s, ${sources.length} sources`);
      return { text: outputText, sources };
    }

    if (status === 'FAILED' || status === 'failed') {
      throw new Error(`Deep Research failed: ${state.error?.message || 'unknown error'}`);
    }

    // Still running — continue polling
    const elapsed = Math.round((Date.now() - startTime) / 1000);
    if (elapsed % 30 === 0) {
      console.log(`[DeepResearch] Still running... (${elapsed}s elapsed)`);
    }
  }

  throw new Error(`Deep Research timed out after ${timeoutMs / 1000}s`);
}

function getEmbeddingModel() {
  if (!keyPool) throw new Error('Gemini API key not configured');
  const entry = keyPool.getClient();
  const model = entry.genAI.getGenerativeModel({ model: 'gemini-embedding-001' });
  // Embedding responses carry no token counts, so record an estimate from the
  // request text (about 4 characters per token), flagged as estimated.
  return new Proxy(model, {
    get(target, prop) {
      const value = Reflect.get(target, prop, target);
      if (prop === 'embedContent' || prop === 'batchEmbedContents') {
        return async (...args) => {
          const result = await value.apply(target, args);
          try {
            const chars = JSON.stringify(args[0] ?? '').length;
            recordUsage({
              provider: 'gemini',
              model: 'gemini-embedding-001',
              inputTokens: Math.ceil(chars / 4),
              estimated: true,
            });
          } catch { /* never block an embedding on bookkeeping */ }
          return result;
        };
      }
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

// Track which image model works to avoid wasting retries on unavailable models
let _workingImageModel = null;
let _failedImageModels = new Set();

function getImageGenerationModel() {
  if (!keyPool) throw new Error('Gemini API key not configured');
  const entry = keyPool.getClient();

  // If we already know a working model, use it directly
  if (_workingImageModel) {
    return entry.genAI.getGenerativeModel({
      model: _workingImageModel,
      generationConfig: { responseModalities: ['image', 'text'] },
    });
  }

  // Return the first non-failed model in the priority list
  const candidates = MODELS.imageGen.filter(m => !_failedImageModels.has(m));
  const modelName = candidates[0] || MODELS.imageGen[MODELS.imageGen.length - 1];
  return entry.genAI.getGenerativeModel({
    model: modelName,
    generationConfig: { responseModalities: ['image', 'text'] },
  });
}

function markImageModelFailed(modelName) {
  _failedImageModels.add(modelName);
  console.warn(`[GeminiImageGen] Model "${modelName}" marked unavailable, will try next fallback`);
}

function markImageModelWorking(modelName) {
  if (_workingImageModel !== modelName) {
    _workingImageModel = modelName;
    console.log(`[GeminiImageGen] Using "${modelName}" for image generation`);
  }
}

function selectModelTier(contentHints = {}) {
  // 'advanced' primary model (gemini-3.1-pro-preview) requires paid API keys.
  // On free-tier keys it has limit:0 and fails immediately every time.
  // Return 'standard' (flash) for all content — the advanced fallback chain
  // already includes Pro models as last-resort when paid keys become available.
  return 'standard';
}

async function generateContentWithVision(imageBuffer, mimeType, prompt, tier = 'standard') {
  return withModelFallback((modelName) => async () => {
    if (!keyPool) throw new Error('Gemini API key not configured');
    const entry = keyPool.getClient();
    const model = withUsageTracking(entry.genAI.getGenerativeModel({ model: modelName }), modelName);
    const result = await model.generateContent([
      prompt,
      { inlineData: { data: imageBuffer.toString('base64'), mimeType } },
    ]);
    return result.response.text();
  }, tier, 1);
}

// ─── Retry Wrapper with Queue Integration ─────────────────────

/**
 * Detect if an error is a rate limit / quota error.
 */
function isRateLimitError(err) {
  return err?.status === 429 ||
    err?.message?.includes('RESOURCE_EXHAUSTED') ||
    err?.message?.includes('429') ||
    err?.message?.includes('quota') ||
    err?.code === 429;
}

/**
 * Detect if an error is a server overload / unavailable error.
 */
function isOverloadError(err) {
  return err?.status === 503 ||
    err?.message?.includes('503') ||
    err?.message?.includes('Service Unavailable') ||
    err?.message?.includes('high demand') ||
    err?.message?.includes('UNAVAILABLE') ||
    err?.message?.includes('overloaded');
}

/**
 * Detect if an error means the specific API KEY used for this call is bad
 * (revoked, deleted, malformed) — distinct from rate-limit/quota errors, which
 * are about the key's usage, not its validity. Unlike a rate limit this never
 * self-heals: the only fix is replacing the key's value and redeploying. Found
 * live in production: 1 of 15 pooled keys had gone invalid, and every call that
 * round-robined onto it failed outright with no retry, because this error class
 * previously matched none of isRateLimitError/isOverloadError/isNetworkError —
 * so ~1/15 of all generation calls silently failed instead of falling back to
 * one of the 14 healthy keys still in the pool.
 */
function isInvalidKeyError(err) {
  return err?.status === 400 &&
    (err?.message?.includes('API_KEY_INVALID') || err?.message?.includes('API key not valid'));
}

/**
 * Detect if an error is a transient network/connection failure.
 */
function isNetworkError(err) {
  const msg = err?.message || String(err);
  return msg.includes('fetch failed') ||
    msg.includes('ECONNRESET') ||
    msg.includes('ETIMEDOUT') ||
    msg.includes('Socket closed') ||
    msg.includes('UND_ERR_CONNECT_TIMEOUT') ||
    msg.includes('Network Error');
}

/**
 * Extract the model name from a Gemini error message (if present).
 * Errors typically include the model name in the URL.
 */
function extractModelFromError(err) {
  const msg = err?.message || '';
  const match = msg.match(/models\/(gemini-[^:\/\s]+)/);
  return match ? match[1] : null;
}

/**
 * Execute an async function through the request queue with retry on 429/503.
 * Automatically marks failing models as unhealthy so subsequent calls fall back.
 * @param {Function} fn - Async function to execute
 * @param {number} maxRetries - Max retry attempts (default 3)
 * @param {number} priority - 0 = user-facing, 1 = background
 */
async function withRetryOnRateLimit(fn, maxRetries = 3, priority = 0) {
  return requestQueue.execute(async () => {
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await fn();
      } catch (err) {
        const rateLimited = isRateLimitError(err);
        const overloaded = isOverloadError(err);
        const networkErr = isNetworkError(err);
        const invalidKey = isInvalidKeyError(err);

        if ((rateLimited || overloaded || networkErr || invalidKey) && attempt < maxRetries && keyPool) {
          // Sideline the API key that was used for this attempt. A bad key is
          // permanent (only fixed by replacing its value and redeploying) so it
          // gets a long cooldown, not the short one used for a transient rate
          // limit — retrying it every 60s would just keep failing forever.
          if (rateLimited || invalidKey) {
            const targetEntry = keyPool.lastUsedEntry || keyPool.entries[0];
            keyPool.markRateLimited(targetEntry, invalidKey ? 24 * 60 * 60_000 : undefined);
          }

          // Mark the specific model as unhealthy so getGenerativeModel() auto-falls
          // back. Not for invalidKey: the MODEL is fine, only this one KEY is bad,
          // and sidelining the model too would wrongly punish the other 14 keys.
          const failedModel = extractModelFromError(err);
          if (failedModel && !invalidKey) {
            const isZeroQuota = err.message?.includes('limit: 0') || err.message?.includes('Not available');
            const cooldown = isZeroQuota ? 300_000 : 60_000; // 5 min for zero-quota, 1 min for rate limit
            markModelUnhealthy(failedModel, cooldown, rateLimited ? '429 rate limit' : '503 overloaded');
          }

          const waitMs = invalidKey ? 0 : (overloaded || networkErr) ? 2000 * (attempt + 1) : 1000 * (attempt + 1);
          const label = invalidKey ? 'Invalid API key' : networkErr ? 'Network error' : overloaded ? '503 overloaded' : 'Rate limited';
          console.warn(`[GeminiRetry] ${label}${failedModel ? ` (${failedModel})` : ''}, retrying${waitMs ? ` in ${waitMs}ms` : ''} with a different key (attempt ${attempt + 1}/${maxRetries})`);
          if (waitMs) await new Promise(r => setTimeout(r, waitMs));
          continue;
        }

        // Final attempt failed — mark model unhealthy before throwing
        if (rateLimited || overloaded) {
          const failedModel = extractModelFromError(err);
          if (failedModel) {
            markModelUnhealthy(failedModel, 120_000, 'retries exhausted');
          }
        }

        throw err;
      }
    }
  }, priority);
}

/**
 * Execute with explicit model fallback chain.
 * Tries each model in the tier's chain (skipping unhealthy ones), marks failures.
 * @param {Function} fnFactory - (modelName) => async () => result
 * @param {string} tier - 'fast' | 'standard' | 'advanced'
 * @param {number} priority - 0 = user-facing, 1 = background
 */
async function withModelFallback(fnFactory, tier = 'fast', priority = 0) {
  const primary = MODELS[tier] || MODELS.standard;
  const fallbacks = FALLBACK_MODELS[tier] || [];
  const allModels = [primary, ...fallbacks];

  for (let i = 0; i < allModels.length; i++) {
    const modelName = allModels[i];

    // Skip models we know are currently unhealthy (unless it's the last one)
    if (!isModelHealthy(modelName) && i < allModels.length - 1) continue;

    try {
      return await requestQueue.execute(async () => {
        return await fnFactory(modelName)();
      }, priority);
    } catch (err) {
      const rateLimited = isRateLimitError(err);
      const overloaded = isOverloadError(err);
      const networkErr = isNetworkError(err);

      if ((rateLimited || overloaded || networkErr) && i < allModels.length - 1) {
        if (!networkErr) markModelUnhealthy(modelName, 60_000, rateLimited ? '429' : '503');
        console.warn(`[ModelFallback] ${modelName} failed (${networkErr ? 'network' : 'api'}), trying ${allModels[i + 1]}`);
        await new Promise(r => setTimeout(r, 500));
        continue;
      }
      throw err;
    }
  }
}

// ─── Backward Compat ──────────────────────────────────────────

const genAI = keyPool ? new Proxy({}, {
  get(_, prop) {
    return keyPool.getClient().genAI[prop];
  },
}) : null;

module.exports = {
  genAI,
  keyPool,
  GeminiKeyPool,
  requestQueue,
  getGenerativeModel,
  getSearchGroundedModel,
  getUrlContextModel,
  getSearchAndUrlModel,
  runDeepResearch,
  getEmbeddingModel,
  getImageGenerationModel,
  markImageModelFailed,
  markImageModelWorking,
  selectModelTier,
  generateContentWithVision,
  withRetryOnRateLimit,
  withModelFallback,
  markModelUnhealthy,
  resolveModel,
  MODELS,
  FALLBACK_MODELS,
  cacheManager,
};
