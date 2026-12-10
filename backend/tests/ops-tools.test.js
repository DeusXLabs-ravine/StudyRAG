/**
 * Pure logic behind the ops tooling: backup retention, load-test statistics and
 * the cross-tenant probe evaluator. The scripts themselves (pg_dump, live HTTP)
 * need real infrastructure and are not run here.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';

const nodeRequire = createRequire(import.meta.url);
const { selectBackupsToDelete, parseKey, isoWeekKey } = nodeRequire('../scripts/lib/retention.js');
const { percentile, summarize, evaluate } = nodeRequire('../scripts/lib/stats.js');
const { evaluateAttempts } = nodeRequire('../scripts/lib/pentest.js');

const key = (iso) => `studyrag/studyrag-${iso.replace(/[-:]/g, '').replace(/\.\d+/, '')}.dump`;

describe('backup retention', () => {
  it('parses keys and ignores unrelated ones', () => {
    expect(parseKey('studyrag-20261211T020000Z.dump')?.toISOString()).toBe('2026-12-11T02:00:00.000Z');
    expect(parseKey('notes.txt')).toBeNull();
  });

  it('keeps the newest backup per day and per week, deletes the rest', () => {
    const now = new Date('2026-12-31T12:00:00Z');
    // 40 consecutive days, two backups on each day (02:00 and 14:00).
    const keys = [];
    for (let i = 0; i < 40; i++) {
      const d = new Date(now.getTime() - i * 86_400_000);
      const day = d.toISOString().slice(0, 10);
      keys.push(key(`${day}T02:00:00Z`), key(`${day}T01:00:00Z`));
    }
    const del = new Set(selectBackupsToDelete(keys, { now, daily: 7, weekly: 4 }));
    const kept = keys.filter(k => !del.has(k));
    // Dec 31 is a Thursday: the newest of the last 7 days, each one kept (02:00 beats 01:00)
    for (let i = 0; i < 7; i++) {
      const day = new Date(now.getTime() - i * 86_400_000).toISOString().slice(0, 10);
      expect(kept).toContain(key(`${day}T02:00:00Z`));
      expect(kept).not.toContain(key(`${day}T01:00:00Z`));
    }
    expect(kept.length).toBeLessThan(keys.length / 2);
    expect(kept.length).toBeGreaterThanOrEqual(7);
    // Old weeks beyond the weekly window are gone entirely.
    expect(kept.some(k => k.includes('20261125'))).toBe(false);
  });

  it('never deletes unparseable keys or future-dated ones', () => {
    const now = new Date('2026-12-31T00:00:00Z');
    const keys = ['readme.txt', key('2027-01-05T00:00:00Z'), key('2026-12-30T02:00:00Z')];
    expect(selectBackupsToDelete(keys, { now })).toEqual([]);
  });

  it('computes ISO weeks across a year boundary', () => {
    expect(isoWeekKey(new Date('2027-01-01T00:00:00Z'))).toBe('2026-W53');
    expect(isoWeekKey(new Date('2026-12-28T00:00:00Z'))).toBe('2026-W53');
  });

  it('works as a CLI reading keys from stdin', () => {
    const out = execFileSync(process.execPath, [
      new URL('../scripts/lib/retention.js', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'),
      '--daily', '1', '--weekly', '1', '--now', '2026-12-31T00:00:00Z',
    ], { input: `${key('2026-12-30T02:00:00Z')}\n${key('2026-12-30T01:00:00Z')}\n` }).toString();
    expect(out.trim()).toBe(key('2026-12-30T01:00:00Z'));
  });
});

describe('load-test statistics', () => {
  it('computes nearest-rank percentiles', () => {
    const s = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentile(s, 50)).toBe(50);
    expect(percentile(s, 95)).toBe(95);
    expect(percentile(s, 99)).toBe(99);
    expect(percentile([], 95)).toBeNull();
  });

  it('only counts successful requests in latency, all in error rate', () => {
    const r = summarize([{ ok: true, ms: 10 }, { ok: true, ms: 30 }, { ok: false, ms: 9000 }, { ok: true, ms: 20 }]);
    expect(r).toMatchObject({ total: 4, failed: 1, errorRate: 0.25, p50: 20, max: 30 });
  });

  it('fails a step on slow p95 or too many errors, and on no samples', () => {
    const fast = Array.from({ length: 100 }, () => ({ ok: true, ms: 100 }));
    const slow = Array.from({ length: 100 }, () => ({ ok: true, ms: 5000 }));
    const flaky = [...fast.slice(0, 90), ...Array.from({ length: 10 }, () => ({ ok: false, ms: 1 }))];
    expect(evaluate({ a: fast }).pass).toBe(true);
    expect(evaluate({ a: slow }, { p95Ms: 1500 }).failures[0]).toMatch(/p95/);
    expect(evaluate({ a: flaky }).failures[0]).toMatch(/error rate/);
    expect(evaluate({ a: [] }).failures[0]).toMatch(/no samples/);
  });
});

describe('cross-tenant probe evaluator', () => {
  it('passes when every probe is blocked and controls succeed', () => {
    const r = evaluateAttempts([
      { name: 'control', status: 200, expect: 'ok' },
      { name: 'B reads A', status: 404 },
      { name: 'student escalation', status: 403 },
      { name: 'no token', status: 401 },
    ]);
    expect(r.pass).toBe(true);
  });

  it('flags a leak when a cross-tenant probe succeeds', () => {
    const r = evaluateAttempts([{ name: 'control', status: 200, expect: 'ok' }, { name: 'B approves A bank', status: 200 }]);
    expect(r.pass).toBe(false);
    expect(r.leaks[0]).toMatch(/B approves A bank/);
  });

  it('refuses to pass when a control is blocked, because the test would prove nothing', () => {
    const r = evaluateAttempts([{ name: 'control', status: 403, expect: 'ok' }, { name: 'B reads A', status: 404 }]);
    expect(r.pass).toBe(false);
    expect(r.brokenControls).toHaveLength(1);
  });

  it('treats server errors and no response as failures, not as blocked', () => {
    const r = evaluateAttempts([{ name: 'x', status: 500 }, { name: 'y', status: 0 }]);
    expect(r.pass).toBe(false);
    expect(r.errors).toHaveLength(2);
  });
});
