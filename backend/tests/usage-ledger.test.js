/**
 * Phase 0 usage ledger: pricing math, recording and batching, month-to-date
 * spend, cap enforcement, context propagation into detached async work, and the
 * rule that student data never reaches DeepSeek.
 *
 * Everything runs against injected fakes. The real database module exits the
 * process when Supabase env vars are missing, so it is never imported here.
 */
import { describe, it, expect, vi } from 'vitest';
import { createRequire } from 'node:module';

// Load the CommonJS modules through Node's own require, not Vite's loader.
// usageContext holds an AsyncLocalStorage; if the test and the modules under
// test resolved it through two different loaders they would get two separate
// stores and context would appear to vanish.
const nodeRequire = createRequire(import.meta.url);
const pricing = nodeRequire('../src/config/aiPricing.js');
const ledgerModule = nodeRequire('../src/services/usageLedger.js');
const contextModule = nodeRequire('../src/services/usageContext.js');
const tierAuth = nodeRequire('../src/middleware/tierAuth.js');
const llmRouter = nodeRequire('../src/services/rag/llmRouter.js');

const { estimateCostUsd, getPrice } = pricing;
const { createUsageLedger } = ledgerModule;
const { runWithUsageContext, getUsageContext, iterateWithUsageContext } = contextModule;
const { createEnforceUsageCap } = tierAuth;
const { getProviderChain, generateWithRouter } = llmRouter;

function fakeDb(initialSpendRows = []) {
  const inserted = [];
  const db = {
    inserted,
    failInsert: false,
    from() {
      const state = { filters: [] };
      const chain = {
        insert: async rows => {
          if (db.failInsert) return { error: new Error('db down') };
          inserted.push(...rows);
          return { error: null };
        },
        select: () => chain,
        gte: () => chain,
        eq: (col, val) => { state.filters.push([col, val]); return chain; },
        range: async () => ({
          data: initialSpendRows.filter(r => state.filters.every(([c, v]) => r[c] === v)),
          error: null,
        }),
      };
      return chain;
    },
  };
  return db;
}

const quiet = { warn: () => {}, log: () => {} };

describe('aiPricing', () => {
  it('prices fresh, cached and output tokens separately', () => {
    // gemini-3.1-flash-lite: in 0.25, cached 0.025, out 1.50 per 1M
    const usd = estimateCostUsd({
      model: 'gemini-3.1-flash-lite',
      inputTokens: 1_000_000,
      cachedTokens: 600_000,
      outputTokens: 100_000,
    });
    // 400k*0.25 + 600k*0.025 + 100k*1.5 = 0.10 + 0.015 + 0.15
    expect(usd).toBeCloseTo(0.265, 6);
  });

  it('matches by longest prefix and strips the models/ prefix', () => {
    expect(getPrice('models/gemini-2.5-flash-lite-preview').out).toBe(0.40);
    expect(getPrice('gemini-2.5-flash').out).toBe(2.50);
  });

  it('uses the conservative fallback for unknown models', () => {
    const p = getPrice('some-new-model');
    expect(p.out).toBe(2.0);
  });

  it('honours JSON overrides and ignores invalid JSON', () => {
    const o = JSON.stringify({ 'gemini-3.1-flash-lite': { in: 1, cached: 0.1, out: 2 } });
    expect(getPrice('gemini-3.1-flash-lite', o).out).toBe(2);
    expect(getPrice('gemini-3.1-flash-lite', '{not json').out).toBe(1.5);
  });

  it('never lets cached tokens exceed the input total', () => {
    const usd = estimateCostUsd({ model: 'deepseek-chat', inputTokens: 100, cachedTokens: 5000, outputTokens: 0 });
    expect(usd).toBeGreaterThanOrEqual(0);
    expect(usd).toBeCloseTo((100 * 0.006) / 1_000_000, 12);
  });
});

describe('usageLedger', () => {
  it('records a row with context, cost and NGN', async () => {
    const db = fakeDb();
    const ledger = createUsageLedger({ getDb: () => db, usdNgnRate: 1000, flushMs: 5, log: quiet });
    runWithUsageContext({ userId: 'u1', feature: 'quiz' }, () => {
      ledger.recordUsage({ provider: 'gemini', model: 'gemini-3.1-flash-lite', inputTokens: 1000, outputTokens: 500 });
    });
    await ledger.flush();
    expect(db.inserted).toHaveLength(1);
    const row = db.inserted[0];
    expect(row).toMatchObject({ user_id: 'u1', feature: 'quiz', provider: 'gemini', data_class: 'student_data' });
    expect(row.est_cost_usd).toBeGreaterThan(0);
    expect(row.est_cost_ngn).toBeCloseTo(row.est_cost_usd * 1000, 1);
  });

  it('batches rows and flushes at the batch size', async () => {
    const db = fakeDb();
    const ledger = createUsageLedger({ getDb: () => db, maxBatch: 3, flushMs: 60_000, log: quiet });
    for (let i = 0; i < 3; i++) ledger.recordUsage({ provider: 'gemini', model: 'm', inputTokens: 1 });
    await new Promise(r => setTimeout(r, 10));
    expect(db.inserted.length).toBe(3);
  });

  it('swallows database failures instead of throwing', async () => {
    const db = fakeDb();
    db.failInsert = true;
    const ledger = createUsageLedger({ getDb: () => db, log: quiet });
    expect(() => ledger.recordUsage({ provider: 'gemini', model: 'm', inputTokens: 10 })).not.toThrow();
    await expect(ledger.flush()).resolves.toBe(0);
  });

  it('returns null and records nothing when disabled', () => {
    const ledger = createUsageLedger({ getDb: () => fakeDb(), enabled: false, log: quiet });
    expect(ledger.recordUsage({ provider: 'gemini', model: 'm', inputTokens: 10 })).toBeNull();
  });

  it('sums month-to-date spend per user and overall, and adds new rows to the cache', async () => {
    const db = fakeDb([
      { user_id: 'a', est_cost_usd: 1.5 },
      { user_id: 'a', est_cost_usd: 0.5 },
      { user_id: 'b', est_cost_usd: 3 },
    ]);
    const ledger = createUsageLedger({ getDb: () => db, log: quiet, flushMs: 60_000 });
    expect(await ledger.getMonthSpendUsd('a')).toBeCloseTo(2, 6);
    expect(await ledger.getMonthSpendUsd(null)).toBeCloseTo(5, 6);
    ledger.recordUsage({ provider: 'deepseek', model: 'deepseek-chat', inputTokens: 1_000_000, userId: 'a' });
    expect(await ledger.getMonthSpendUsd('a')).toBeGreaterThan(2.2);
  });

  it('fails open (returns 0) when the spend lookup errors', async () => {
    const db = { from: () => { throw new Error('boom'); } };
    const ledger = createUsageLedger({ getDb: () => db, log: quiet });
    expect(await ledger.getMonthSpendUsd('x')).toBe(0);
  });
});

describe('usageContext', () => {
  it('propagates into detached async work started inside the context', async () => {
    let seen = null;
    await new Promise(resolve => {
      runWithUsageContext({ userId: 'u9', feature: 'module' }, () => {
        // fire-and-forget job, like background module generation
        setTimeout(async () => {
          await Promise.resolve();
          seen = getUsageContext();
          resolve();
        }, 5);
      });
    });
    expect(seen).toMatchObject({ userId: 'u9', feature: 'module' });
  });

  it('keeps the parent fields and lets the child override', () => {
    runWithUsageContext({ userId: 'u1', feature: 'document' }, () => {
      runWithUsageContext({ feature: 'quiz' }, () => {
        expect(getUsageContext()).toMatchObject({ userId: 'u1', feature: 'quiz' });
      });
    });
  });

  it('applies the context on every step of an async generator', async () => {
    async function* gen() {
      for (let i = 0; i < 3; i++) {
        await Promise.resolve();
        yield getUsageContext().dataClass;
      }
    }
    const seen = [];
    for await (const v of iterateWithUsageContext({ dataClass: 'teacher_content' }, gen())) seen.push(v);
    expect(seen).toEqual(['teacher_content', 'teacher_content', 'teacher_content']);
  });
});

describe('enforceUsageCap', () => {
  function run(middleware, req = { user: { id: 'u1' } }) {
    return new Promise(resolve => {
      const res = {
        statusCode: 200,
        status(c) { this.statusCode = c; return this; },
        json(body) { resolve({ blocked: true, status: this.statusCode, body }); },
      };
      middleware(req, res, () => resolve({ blocked: false, ctx: getUsageContext() }));
    });
  }

  it('allows the request and sets the usage context when under caps', async () => {
    const cap = createEnforceUsageCap({
      getSpend: async () => 0.1,
      getConfig: () => ({ aiMonthlyBudgetUsd: 10, aiUserMonthlyCapUsd: 1 }),
      log: quiet,
    });
    const r = await run(cap('quiz'));
    expect(r.blocked).toBe(false);
    expect(r.ctx).toMatchObject({ userId: 'u1', feature: 'quiz' });
  });

  it('blocks with 429 when the user cap is reached', async () => {
    const cap = createEnforceUsageCap({
      getSpend: async id => (id ? 2 : 3),
      getConfig: () => ({ aiMonthlyBudgetUsd: 100, aiUserMonthlyCapUsd: 1 }),
      log: quiet,
    });
    const r = await run(cap('quiz'));
    expect(r).toMatchObject({ blocked: true, status: 429 });
    expect(r.body.code).toBe('AI_USER_CAP_REACHED');
  });

  it('treats a platform budget of 0 as a kill switch', async () => {
    const cap = createEnforceUsageCap({
      getSpend: async () => 0,
      getConfig: () => ({ aiMonthlyBudgetUsd: 0, aiUserMonthlyCapUsd: null }),
      log: quiet,
    });
    const r = await run(cap('exam'));
    expect(r).toMatchObject({ blocked: true, status: 429 });
    expect(r.body.code).toBe('AI_BUDGET_EXHAUSTED');
  });

  it('applies no cap when none is configured', async () => {
    const getSpend = vi.fn(async () => 999);
    const cap = createEnforceUsageCap({
      getSpend,
      getConfig: () => ({ aiMonthlyBudgetUsd: null, aiUserMonthlyCapUsd: null }),
      log: quiet,
    });
    const r = await run(cap('flashcards'));
    expect(r.blocked).toBe(false);
    expect(getSpend).not.toHaveBeenCalled();
  });

  it('fails open when the spend check throws', async () => {
    const cap = createEnforceUsageCap({
      getSpend: async () => { throw new Error('db down'); },
      getConfig: () => ({ aiMonthlyBudgetUsd: 5, aiUserMonthlyCapUsd: 1 }),
      log: quiet,
    });
    const r = await run(cap('quiz'));
    expect(r.blocked).toBe(false);
  });
});

describe('data-class routing', () => {
  const chain = ['nebius', 'gemini', 'deepseek'];

  it('never includes deepseek for student data (the default)', () => {
    expect(getProviderChain({ customChain: chain })).toEqual(['nebius', 'gemini']);
    expect(getProviderChain({ customChain: chain, dataClass: 'student_data' })).not.toContain('deepseek');
    expect(getProviderChain({ customChain: chain, useWeb: true })).not.toContain('deepseek');
  });

  it('keeps deepseek for teacher content', () => {
    expect(getProviderChain({ customChain: chain, dataClass: 'teacher_content' })).toContain('deepseek');
  });

  it('does not call deepseek when other providers fail on student data', async () => {
    const calls = [];
    const failing = name => ({
      isAvailable: () => true,
      async generate() { calls.push(name); throw new Error(`${name} down`); },
    });
    const providersOverride = { nebius: failing('nebius'), gemini: failing('gemini'), deepseek: failing('deepseek') };
    await expect(
      generateWithRouter({ role: 'agent', prompt: 'hi', customChain: chain, providersOverride }),
    ).rejects.toThrow(/All LLM providers failed/);
    expect(calls).toEqual(['nebius', 'gemini']);
  });

  it('sets the data class in context while a provider runs', async () => {
    let seen = null;
    const providersOverride = {
      gemini: {
        isAvailable: () => true,
        async generate() { seen = getUsageContext().dataClass; return { text: 'ok', model: 'm' }; },
      },
    };
    await generateWithRouter({ role: 'agent', prompt: 'x', customChain: ['gemini'], providersOverride, dataClass: 'teacher_content' });
    expect(seen).toBe('teacher_content');
  });
});
