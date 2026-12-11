/**
 * API rate limits.
 *
 * A whole school usually sits behind one NAT address, so a plain per-IP cap of
 * 200 requests/min locks out a class: staging with 300 students showed 21% of
 * logins and every quiz start failing. Limits are therefore keyed per signed-in
 * user, with a much higher per-IP backstop.
 *
 * The user key is read from the token payload WITHOUT verifying the signature
 * (verification happens later in auth.js). That is fine for throttling because
 * a forged key only buys a fresh per-user bucket, and every request still counts
 * against the per-IP backstop.
 */
const rateLimit = require('express-rate-limit');
const { ipKeyGenerator } = rateLimit;

const MESSAGE = { error: { message: "We're experiencing high demand right now. Please try again in a minute." } };

const LIMITS = {
  perUserPerMin: Number(process.env.RATE_LIMIT_USER_PER_MIN) || 300,
  anonPerIpPerMin: Number(process.env.RATE_LIMIT_ANON_PER_MIN) || 1000,
  ipBackstopPerMin: Number(process.env.RATE_LIMIT_IP_BACKSTOP_PER_MIN) || 6000,
};

/** Returns the unverified `sub` claim from a Bearer token, or null. */
function tokenSubject(req) {
  const h = req.headers && req.headers.authorization;
  if (!h || !/^Bearer\s/i.test(h)) return null;
  const parts = h.slice(7).trim().split('.');
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return typeof payload.sub === 'string' && payload.sub.length <= 64 ? payload.sub : null;
  } catch {
    return null;
  }
}

function principalKey(req) {
  const sub = tokenSubject(req);
  return sub ? `u:${sub}` : `ip:${ipKeyGenerator(req.ip)}`;
}

const base = { windowMs: 60_000, standardHeaders: true, legacyHeaders: false, message: MESSAGE };

// Backstop: protects the server from one address regardless of how many tokens it sends.
const ipBackstop = rateLimit({ ...base, limit: LIMITS.ipBackstopPerMin, keyGenerator: req => ipKeyGenerator(req.ip) });

// Per signed-in user, or per IP for anonymous callers (login, health, public pages).
const principalLimiter = rateLimit({
  ...base,
  limit: req => (tokenSubject(req) ? LIMITS.perUserPerMin : LIMITS.anonPerIpPerMin),
  keyGenerator: principalKey,
});

module.exports = { ipBackstop, principalLimiter, principalKey, tokenSubject, LIMITS };
