/**
 * AI usage ledger: records every provider call (tokens, model, estimated cost)
 * and answers "how much has this user / the whole platform spent this month".
 *
 * Recording is fire-and-forget and never throws into a request. Rows are
 * batched in memory and flushed on a short timer, so a database outage costs
 * ledger rows, not user requests.
 */
const config = require('../config/env');
const { estimateCostUsd } = require('../config/aiPricing');
const { getUsageContext } = require('./usageContext');

const TABLE = 'ai_usage_ledger';
const DATA_CLASSES = new Set(['student_data', 'teacher_content']);

function monthStartIso(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

function createUsageLedger({
  getDb = () => require('../config/database'),   // lazy: importing it exits the process without env vars
  now = () => new Date(),
  flushMs = 2000,
  maxBatch = 50,
  maxQueue = 5000,
  spendTtlMs = 60_000,
  usdNgnRate = config.aiUsdNgnRate,
  enabled = config.usageLedgerEnabled,
  log = console,
} = {}) {
  let queue = [];
  let timer = null;
  let lastWarnAt = 0;
  const spendCache = new Map();   // key -> { at, value }

  function warnThrottled(msg) {
    const t = Date.now();
    if (t - lastWarnAt > 60_000) {
      lastWarnAt = t;
      log.warn(`[usageLedger] ${msg}`);
    }
  }

  function scheduleFlush() {
    if (timer) return;
    timer = setTimeout(() => { timer = null; flush(); }, flushMs);
    if (typeof timer.unref === 'function') timer.unref();
  }

  async function flush() {
    if (queue.length === 0) return 0;
    const rows = queue;
    queue = [];
    try {
      const { error } = await getDb().from(TABLE).insert(rows);
      if (error) throw error;
      return rows.length;
    } catch (err) {
      warnThrottled(`dropped ${rows.length} ledger row(s): ${err?.message || err}`);
      return 0;
    }
  }

  /**
   * Record one provider call. `inputTokens` includes cached tokens. Context
   * (userId, schoolId, feature) comes from usageContext unless overridden.
   */
  function recordUsage({
    provider,
    model = '',
    dataClass,
    inputTokens = 0,
    outputTokens = 0,
    cachedTokens = 0,
    estimated = false,
    userId,
    schoolId,
    feature,
  } = {}) {
    if (!enabled || !provider) return null;
    try {
      const ctx = getUsageContext();
      const cls = dataClass || ctx.dataClass || 'student_data';
      const usd = estimateCostUsd({ model, inputTokens, outputTokens, cachedTokens });
      const row = {
        user_id: userId !== undefined ? userId : (ctx.userId || null),
        school_id: schoolId !== undefined ? schoolId : (ctx.schoolId || null),
        feature: feature || ctx.feature || 'unknown',
        provider,
        model: String(model || ''),
        data_class: DATA_CLASSES.has(cls) ? cls : 'student_data',
        input_tokens: Math.max(0, Math.round(inputTokens) || 0),
        output_tokens: Math.max(0, Math.round(outputTokens) || 0),
        cached_tokens: Math.max(0, Math.round(cachedTokens) || 0),
        estimated: Boolean(estimated),
        est_cost_usd: Number(usd.toFixed(6)),
        est_cost_ngn: Number((usd * usdNgnRate).toFixed(2)),
        created_at: now().toISOString(),
      };
      if (queue.length >= maxQueue) {
        queue.shift();
        warnThrottled('queue full, dropping the oldest row');
      }
      queue.push(row);
      for (const key of [`user:${row.user_id}`, 'all', `school:${row.school_id}`]) {
        const c = spendCache.get(key);
        if (c) c.value += row.est_cost_usd;
      }
      if (queue.length >= maxBatch) flush(); else scheduleFlush();
      return row;
    } catch (err) {
      warnThrottled(`record failed: ${err?.message || err}`);
      return null;
    }
  }

  async function querySpend(userId, schoolId = null) {
    const since = monthStartIso(now());
    let total = 0;
    const page = 1000;
    for (let from = 0; from < page * 50; from += page) {
      let q = getDb().from(TABLE).select('est_cost_usd').gte('created_at', since);
      if (userId) q = q.eq('user_id', userId);
      if (schoolId) q = q.eq('school_id', schoolId);
      const { data, error } = await q.range(from, from + page - 1);
      if (error) throw error;
      for (const r of data || []) total += Number(r.est_cost_usd) || 0;
      if (!data || data.length < page) break;
    }
    return total;
  }

  /**
   * Month-to-date spend in USD for one user, or for everyone when userId is
   * null. Cached briefly, and kept current by recordUsage between refreshes.
   * On a database error it returns 0 (fail open) so an outage never blocks users.
   */
  async function getMonthSpendUsd(userId = null, { forceRefresh = false } = {}) {
    const key = userId ? `user:${userId}` : 'all';
    const cached = spendCache.get(key);
    if (!forceRefresh && cached && Date.now() - cached.at < spendTtlMs) return cached.value;
    try {
      await flush();
      const value = await querySpend(userId);
      spendCache.set(key, { at: Date.now(), value });
      return value;
    } catch (err) {
      warnThrottled(`spend lookup failed, failing open: ${err?.message || err}`);
      return cached ? cached.value : 0;
    }
  }

  /** Month-to-date spend in USD for one school (same caching and fail-open rules). */
  async function getMonthSchoolSpendUsd(schoolId, { forceRefresh = false } = {}) {
    if (!schoolId) return 0;
    const key = `school:${schoolId}`;
    const cached = spendCache.get(key);
    if (!forceRefresh && cached && Date.now() - cached.at < spendTtlMs) return cached.value;
    try {
      await flush();
      const value = await querySpend(null, schoolId);
      spendCache.set(key, { at: Date.now(), value });
      return value;
    } catch (err) {
      warnThrottled(`school spend lookup failed, failing open: ${err?.message || err}`);
      return cached ? cached.value : 0;
    }
  }

  return { recordUsage, getMonthSpendUsd, getMonthSchoolSpendUsd, flush, _queue: () => queue };
}

let defaultLedger = null;
function getDefaultLedger() {
  if (!defaultLedger) defaultLedger = createUsageLedger();
  return defaultLedger;
}

/**
 * Record an OpenAI-compatible chat completion (DeepSeek, Nebius). Uses the
 * response's `usage` when present; otherwise estimates from text length
 * (about 4 characters per token) and flags the row as estimated.
 */
function recordChatCompletionUsage({ provider, model, usage, inputText = '', outputText = '' }) {
  if (usage && (usage.prompt_tokens || usage.completion_tokens)) {
    return getDefaultLedger().recordUsage({
      provider,
      model,
      inputTokens: usage.prompt_tokens || 0,
      outputTokens: usage.completion_tokens || 0,
      cachedTokens: usage.prompt_cache_hit_tokens || usage.prompt_tokens_details?.cached_tokens || 0,
    });
  }
  return getDefaultLedger().recordUsage({
    provider,
    model,
    inputTokens: Math.ceil(String(inputText).length / 4),
    outputTokens: Math.ceil(String(outputText).length / 4),
    estimated: true,
  });
}

module.exports = {
  createUsageLedger,
  monthStartIso,
  recordChatCompletionUsage,
  recordUsage: (...a) => getDefaultLedger().recordUsage(...a),
  getMonthSpendUsd: (...a) => getDefaultLedger().getMonthSpendUsd(...a),
  getMonthSchoolSpendUsd: (...a) => getDefaultLedger().getMonthSchoolSpendUsd(...a),
  flushUsage: () => getDefaultLedger().flush(),
};
