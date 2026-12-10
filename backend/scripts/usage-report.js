#!/usr/bin/env node
/**
 * AI usage report from the ai_usage_ledger.
 *
 *   node scripts/usage-report.js                 # month to date
 *   node scripts/usage-report.js --days 30       # last 30 days
 *   node scripts/usage-report.js --since 2027-03-01 --until 2027-04-17
 *   node scripts/usage-report.js --students 120  # divide by a known student count
 *   node scripts/usage-report.js --school <uuid> # one school
 *
 * Totals by feature, provider and model, plus cost per active user and a
 * projection to a 12-week term in NGN. Use it to check the plan's cost gate
 * (target: at most N300 per student per term). Read-only.
 */
const supabase = require('../src/config/database');
const config = require('../src/config/env');

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    out[a.slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
  }
  return out;
}

async function fetchRows({ since, until, school }) {
  const rows = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    let q = supabase
      .from('ai_usage_ledger')
      .select('user_id, school_id, feature, provider, model, data_class, input_tokens, output_tokens, cached_tokens, estimated, est_cost_usd, est_cost_ngn, created_at')
      .gte('created_at', since.toISOString())
      .lt('created_at', until.toISOString())
      .order('created_at', { ascending: true });
    if (school) q = q.eq('school_id', school);
    const { data, error } = await q.range(from, from + page - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < page) break;
  }
  return rows;
}

function groupBy(rows, keyFn) {
  const m = new Map();
  for (const r of rows) {
    const k = keyFn(r);
    const g = m.get(k) || { calls: 0, input: 0, output: 0, cached: 0, usd: 0, ngn: 0, estimatedCalls: 0 };
    g.calls += 1;
    g.input += r.input_tokens || 0;
    g.output += r.output_tokens || 0;
    g.cached += r.cached_tokens || 0;
    g.usd += Number(r.est_cost_usd) || 0;
    g.ngn += Number(r.est_cost_ngn) || 0;
    if (r.estimated) g.estimatedCalls += 1;
    m.set(k, g);
  }
  return [...m.entries()]
    .map(([key, g]) => ({ key, ...g }))
    .sort((a, b) => b.usd - a.usd);
}

function table(title, groups) {
  console.log(`\n${title}`);
  console.log('key'.padEnd(42), 'calls'.padStart(7), 'in tok'.padStart(11), 'out tok'.padStart(10), 'USD'.padStart(9), 'NGN'.padStart(11));
  for (const g of groups) {
    console.log(
      String(g.key).slice(0, 41).padEnd(42),
      String(g.calls).padStart(7),
      String(g.input).padStart(11),
      String(g.output).padStart(10),
      g.usd.toFixed(4).padStart(9),
      g.ngn.toFixed(0).padStart(11),
    );
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const now = new Date();
  const until = args.until ? new Date(args.until) : new Date(now.getTime() + 1000);
  const since = args.since
    ? new Date(args.since)
    : args.days
      ? new Date(now.getTime() - Number(args.days) * 86_400_000)
      : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

  const rows = await fetchRows({ since, until, school: args.school });
  const spanDays = Math.max(1, (until.getTime() - since.getTime()) / 86_400_000);
  console.log(`AI usage ${since.toISOString().slice(0, 10)} to ${until.toISOString().slice(0, 10)} (${spanDays.toFixed(1)} days), ${rows.length} calls`);
  if (rows.length === 0) return;

  const totalUsd = rows.reduce((s, r) => s + (Number(r.est_cost_usd) || 0), 0);
  const totalNgn = rows.reduce((s, r) => s + (Number(r.est_cost_ngn) || 0), 0);
  const estimated = rows.filter(r => r.estimated).length;
  console.log(`Total: USD ${totalUsd.toFixed(2)}  NGN ${totalNgn.toFixed(0)}  (${estimated} of ${rows.length} calls use estimated tokens; rate N${config.aiUsdNgnRate}/USD at record time)`);

  table('By feature', groupBy(rows, r => r.feature));
  table('By provider / model', groupBy(rows, r => `${r.provider} / ${r.model}`));
  table('By data class', groupBy(rows, r => r.data_class));

  const users = new Set(rows.map(r => r.user_id).filter(Boolean));
  const students = args.students ? Number(args.students) : users.size;
  if (students > 0) {
    const perStudent = totalNgn / students;
    const termDays = 12 * 7;
    const perTerm = perStudent * (termDays / spanDays);
    console.log(`\nStudents: ${students}${args.students ? ' (given)' : ' (distinct users with AI calls)'}`);
    console.log(`Per student in this window: NGN ${perStudent.toFixed(0)}`);
    console.log(`Projected per student per 12-week term: NGN ${perTerm.toFixed(0)}  (target at most 300)`);
    if (spanDays < 14) console.log('Note: window under two weeks; the projection is rough.');
  }

  const top = groupBy(rows.filter(r => r.user_id), r => r.user_id).slice(0, 5);
  if (top.length) table('Top 5 users by cost', top);
}

main()
  .then(() => process.exit(0))
  .catch(err => {
    console.error('usage-report failed:', err?.message || err);
    process.exit(1);
  });
