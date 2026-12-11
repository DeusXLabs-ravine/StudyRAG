/**
 * Price table for the usage ledger: USD per 1M tokens.
 *
 * Gemini rows (3.5-flash-lite, 3.1-flash-lite, 2.5-flash-lite, embedding) were
 * checked against Google's pricing page on 2026-12-11 and match. The
 * gemini-2.5-flash row is NOT on that page any more, so it is unverified (it is
 * only the last-resort 'advanced' model). DeepSeek rows are unverified.
 * Override any entry with
 * AI_PRICE_JSON, for example:
 *   AI_PRICE_JSON='{"gemini-3.1-flash-lite":{"in":0.25,"cached":0.025,"out":1.5}}'
 * Matching is by longest model-name prefix, so a dated model id still matches.
 * DeepSeek is priced at the peak rate, the conservative choice.
 */
const config = require('./env');

const DEFAULT_PRICES = {
  'gemini-3.5-flash-lite': { in: 0.30, cached: 0.03, out: 2.50 },
  'gemini-3.1-flash-lite': { in: 0.25, cached: 0.025, out: 1.50 },
  'gemini-2.5-flash-lite': { in: 0.10, cached: 0.01, out: 0.40 },
  'gemini-2.5-flash': { in: 0.30, cached: 0.03, out: 2.50 },
  'gemini-embedding': { in: 0.15, cached: 0.15, out: 0 },
  'deepseek-chat': { in: 0.30, cached: 0.006, out: 1.20 },
  'deepseek-reasoner': { in: 0.30, cached: 0.006, out: 1.20 },
  'deepseek-flash': { in: 0.30, cached: 0.006, out: 1.20 },
};

// Used when a model is unknown. Deliberately on the expensive side so an
// unpriced model over-reports cost instead of hiding it.
const FALLBACK_PRICE = { in: 0.50, cached: 0.05, out: 2.00 };

const warned = new Set();

function loadOverrides(raw) {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    console.warn('[aiPricing] AI_PRICE_JSON is not valid JSON; ignoring it');
    return {};
  }
}

function normalizeModel(model) {
  return String(model || '').toLowerCase().replace(/^models\//, '');
}

/** Returns { in, cached, out } USD per 1M tokens for a model name. */
function getPrice(model, overridesRaw = config.aiPriceOverrides) {
  const name = normalizeModel(model);
  const table = { ...DEFAULT_PRICES, ...loadOverrides(overridesRaw) };
  const key = Object.keys(table)
    .filter(k => name.startsWith(k.toLowerCase()))
    .sort((a, b) => b.length - a.length)[0];
  if (key) return { ...FALLBACK_PRICE, ...table[key] };
  if (name && !warned.has(name)) {
    warned.add(name);
    console.warn(`[aiPricing] No price for model "${name}", using the fallback rate`);
  }
  return FALLBACK_PRICE;
}

/**
 * Cost in USD. `inputTokens` is the total prompt size and INCLUDES cached
 * tokens (both Gemini and OpenAI-style APIs report it that way).
 * Thinking tokens must be passed in `outputTokens`; providers bill them as output.
 */
function estimateCostUsd({ model, inputTokens = 0, outputTokens = 0, cachedTokens = 0 }, overridesRaw) {
  const p = getPrice(model, overridesRaw);
  const cached = Math.min(Math.max(cachedTokens, 0), Math.max(inputTokens, 0));
  const fresh = Math.max(inputTokens, 0) - cached;
  return (fresh * p.in + cached * p.cached + Math.max(outputTokens, 0) * p.out) / 1_000_000;
}

module.exports = { DEFAULT_PRICES, FALLBACK_PRICE, getPrice, estimateCostUsd };
