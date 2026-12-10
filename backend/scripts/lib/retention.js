#!/usr/bin/env node
/**
 * Backup retention. Keys look like studyrag-YYYYMMDDTHHMMSSZ.dump (UTC).
 * Keep the newest backup of each of the last `daily` days plus the newest of
 * each of the last `weekly` ISO weeks; everything else is returned for deletion.
 * Unparseable keys are never deleted.
 *
 * CLI: `node retention.js [--daily 7] [--weekly 4] [--now ISO] < keys.txt` prints keys to delete.
 */
const KEY = /^(?:.*\/)?studyrag-(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z\.dump$/;

function parseKey(key) {
  const m = KEY.exec(key);
  if (!m) return null;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]));
}

function isoWeekKey(d) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t - yearStart) / 86400000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

function selectBackupsToDelete(keys, { now = new Date(), daily = 7, weekly = 4 } = {}) {
  const parsed = keys.map(k => ({ k, d: parseKey(k) })).filter(x => x.d).sort((a, b) => b.d - a.d);
  const keep = new Set();
  const days = new Set();
  const weeks = new Set();
  for (const { k, d } of parsed) {
    if (d > now) { keep.add(k); continue; }
    const dayKey = d.toISOString().slice(0, 10);
    if (!days.has(dayKey) && days.size < daily) { days.add(dayKey); keep.add(k); }
    const wk = isoWeekKey(d);
    if (!weeks.has(wk) && weeks.size < weekly) { weeks.add(wk); keep.add(k); }
  }
  return parsed.filter(x => !keep.has(x.k)).map(x => x.k);
}

module.exports = { parseKey, isoWeekKey, selectBackupsToDelete };

if (require.main === module) {
  const argv = process.argv.slice(2);
  const opt = n => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : undefined; };
  let input = '';
  process.stdin.on('data', c => { input += c; });
  process.stdin.on('end', () => {
    const keys = input.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const del = selectBackupsToDelete(keys, {
      now: opt('now') ? new Date(opt('now')) : new Date(),
      daily: opt('daily') ? Number(opt('daily')) : 7,
      weekly: opt('weekly') ? Number(opt('weekly')) : 4,
    });
    process.stdout.write(del.join('\n') + (del.length ? '\n' : ''));
  });
}
