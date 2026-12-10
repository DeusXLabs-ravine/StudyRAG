/** Latency statistics and pass/fail thresholds for the load test. Pure functions. */

function percentile(sorted, p) {
  if (sorted.length === 0) return null;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

function summarize(samples) {
  const ok = samples.filter(s => s.ok).map(s => s.ms).sort((a, b) => a - b);
  const total = samples.length;
  const failed = total - ok.length;
  return {
    total,
    failed,
    errorRate: total ? failed / total : 0,
    p50: percentile(ok, 50),
    p95: percentile(ok, 95),
    p99: percentile(ok, 99),
    max: ok.length ? ok[ok.length - 1] : null,
  };
}

/**
 * steps: { stepName: samples[] }. Returns { steps, failures[] }.
 * Fails a step when its p95 exceeds p95Ms or its error rate exceeds maxErrorRate.
 */
function evaluate(steps, { p95Ms = 1500, maxErrorRate = 0.01 } = {}) {
  const out = {};
  const failures = [];
  for (const [name, samples] of Object.entries(steps)) {
    const s = summarize(samples);
    out[name] = s;
    if (s.total === 0) failures.push(`${name}: no samples`);
    if (s.errorRate > maxErrorRate) failures.push(`${name}: error rate ${(s.errorRate * 100).toFixed(1)}% > ${(maxErrorRate * 100).toFixed(1)}%`);
    if (s.p95 !== null && s.p95 > p95Ms) failures.push(`${name}: p95 ${s.p95}ms > ${p95Ms}ms`);
  }
  return { steps: out, failures, pass: failures.length === 0 };
}

module.exports = { percentile, summarize, evaluate };
