#!/usr/bin/env node
/**
 * Classroom load test: N students sign in with username + PIN, open their
 * assignment, answer every question and submit, all at once.
 *
 *   BASE_URL=https://staging.example.com TEACHER_TOKEN=<jwt> SCHOOL_CODE=alpha \
 *   node scripts/load-test.js --students 300 --concurrency 100 --p95 1500
 *
 * Needs a teacher or school_admin token for a STAGING school (never production
 * with real students). It creates its own department, bank (10 questions,
 * approved) and N students, so run it against a scratch school.
 *
 * Exit 0 = pass (p95 per step under --p95 ms and error rate under 1%).
 * The 300-student run is the plan's Gate A load test; this run has not been
 * executed from the development machine, only unit-tested for its maths.
 */
const { evaluate } = require('./lib/stats');

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}

const BASE = (process.env.BASE_URL || '').replace(/\/$/, '');
const TEACHER = process.env.TEACHER_TOKEN;
const SCHOOL_CODE = process.env.SCHOOL_CODE;
const N = Number(arg('students', 300));
const CONCURRENCY = Number(arg('concurrency', 100));
const P95 = Number(arg('p95', 1500));
const QUESTIONS = 10;

async function http(token, method, path, body) {
  const started = Date.now();
  let status = 0;
  let data = null;
  let error = null;
  try {
    const res = await fetch(`${BASE}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });
    status = res.status;
    data = await res.json().catch(() => null);
  } catch (e) { error = `${e.name}: ${e.cause?.code || e.message}`; /* status stays 0 */ }
  return { status, data, error, ms: Date.now() - started, ok: status >= 200 && status < 300 };
}

async function pool(items, limit, worker) {
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      await worker(items[i], i);
    }
  });
  await Promise.all(runners);
}

async function setup() {
  const stamp = Date.now();
  const dept = await http(TEACHER, 'POST', '/teacher/departments', { name: `Load ${stamp}` });
  if (!dept.ok) throw new Error(`could not create department (${dept.status}${dept.error ? `, ${dept.error}` : ""}): ${JSON.stringify(dept.data)}; is the token a school_admin?`);
  const departmentId = dept.data.id;

  const bank = await http(TEACHER, 'POST', '/teacher/banks', { title: `Load bank ${stamp}`, subject: 'Load', provenance: 'Synthetic load-test questions', departmentId });
  if (!bank.ok) throw new Error(`could not create bank (${bank.status})`);
  const bankId = bank.data.id;

  const items = Array.from({ length: QUESTIONS }, (_, i) => ({
    question: { question: `Load question ${i + 1}: what is ${i + 1} + ${i + 1}?`, type: 'mcq', options: [String(i), String((i + 1) * 2), String(i + 9)], correct: String((i + 1) * 2), topic: `Topic ${(i % 3) + 1}` },
  }));
  for (const [step, call] of [
    ['add questions', () => http(TEACHER, 'POST', `/teacher/banks/${bankId}/items`, { items })],
    ['submit review', () => http(TEACHER, 'POST', `/teacher/banks/${bankId}/submit-review`)],
    ['approve', () => http(TEACHER, 'POST', `/teacher/banks/${bankId}/approve`, { attestOriginal: true })],
    ['assign', () => http(TEACHER, 'POST', `/teacher/banks/${bankId}/assign`, { departmentId })],
  ]) {
    const r = await call();
    if (!r.ok) throw new Error(`setup step "${step}" failed (${r.status})`);
  }

  const students = [];
  for (let off = 0; off < N; off += 100) {
    const size = Math.min(100, N - off);
    const csv = ['name', ...Array.from({ length: size }, (_, i) => `Load Student ${off + i + 1} ${stamp}`)].join('\n');
    const r = await http(TEACHER, 'POST', '/teacher/students/import?dryRun=0', { csv, departmentId, dryRun: false });
    if (!r.ok) throw new Error(`student import failed (${r.status}${r.error ? `, ${r.error}` : ''}) after ${r.ms} ms: ${JSON.stringify(r.data)}`);
    students.push(...r.data.students);
  }
  return { bankId, students };
}

const failureCauses = new Map();

async function oneStudent(s, bankId, samples) {
  const rec = (step, r) => {
    samples[step].push({ ok: r.ok, ms: r.ms });
    if (!r.ok) {
      const msg = r.error || r.data?.error?.message || r.data?.message || '';
      const key = `${step} -> ${r.status}${msg ? ` ${String(msg).slice(0, 90)}` : ''}`;
      failureCauses.set(key, (failureCauses.get(key) || 0) + 1);
    }
  };
  const login = await http(null, 'POST', '/auth/student-login', { schoolCode: SCHOOL_CODE, username: s.username, pin: s.pin });
  rec('login', login);
  if (!login.ok) return;
  const token = login.data.session.access_token;

  const profile = await http(token, 'GET', '/auth/profile');
  rec('profile', profile);
  const assignments = await http(token, 'GET', '/school/assignments');
  rec('assignments', assignments);
  if (!assignments.ok) return;
  const start = await http(token, 'POST', `/school/banks/${bankId}/start`);
  rec('start', start);
  if (!start.ok) return;

  // Answer with the first option; accuracy does not matter for load.
  const answers = {};
  for (const q of start.data.questions) answers[q.id] = (q.options && q.options[0]) || 'x';
  rec('submit', await http(token, 'POST', `/school/attempts/${start.data.attemptId}/submit`, { answers, timeSpentSeconds: 60 }));
}

async function main() {
  if (!BASE || !TEACHER || !SCHOOL_CODE) {
    console.error('Set BASE_URL, TEACHER_TOKEN and SCHOOL_CODE. See the header of this file.');
    process.exit(2);
  }
  console.log(`Load test: ${N} students, concurrency ${CONCURRENCY}, p95 limit ${P95} ms, target ${BASE}`);
  const setupStart = Date.now();
  const { bankId, students } = await setup();
  console.log(`Setup done in ${((Date.now() - setupStart) / 1000).toFixed(1)}s (${students.length} students)`);

  const samples = { login: [], profile: [], assignments: [], start: [], submit: [] };
  const t0 = Date.now();
  await pool(students, CONCURRENCY, s => oneStudent(s, bankId, samples));
  const secs = (Date.now() - t0) / 1000;

  const result = evaluate(samples, { p95Ms: P95, maxErrorRate: 0.01 });
  console.log(`\nRun finished in ${secs.toFixed(1)}s`);
  console.table(Object.fromEntries(Object.entries(result.steps).map(([k, v]) => [k, {
    total: v.total, failed: v.failed, 'err%': (v.errorRate * 100).toFixed(1), p50: v.p50, p95: v.p95, p99: v.p99, max: v.max,
  }])));
  if (failureCauses.size) {
    console.log('\nFailure causes:');
    [...failureCauses.entries()].sort((a, b) => b[1] - a[1]).forEach(([k, n]) => console.log(`  ${n} x ${k}`));
  }
  if (result.pass) { console.log('RESULT PASS'); process.exit(0); }
  console.log('RESULT FAIL');
  result.failures.forEach(f => console.log(' -', f));
  process.exit(1);
}

main().catch(e => { console.error('load-test failed:', e.message); process.exit(2); });
