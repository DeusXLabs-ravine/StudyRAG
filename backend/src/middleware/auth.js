const supabase = require('../config/database');
const { authCache } = require('../config/cache');
const { getSchoolService } = require('../services/school/schoolService');

const MAX_AUTH_RETRIES = 2;
const RETRY_DELAY_MS = 500;

function isNetworkError(err) {
  const msg = err?.message || err?.cause?.message || '';
  return msg.includes('fetch failed') ||
    msg.includes('ECONNRESET') ||
    msg.includes('ECONNREFUSED') ||
    msg.includes('ETIMEDOUT') ||
    msg.includes('socket') ||
    msg.includes('other side closed') ||
    err?.cause?.code === 'UND_ERR_SOCKET';
}

/** A failure of the auth service itself (no HTTP status, retryable fetch error, or 5xx), not a rejected token. */
function isTransientAuthError(error) {
  if (!error) return false;
  if (error.name === 'AuthRetryableFetchError') return true;
  return !error.status || error.status >= 500;
}

async function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: { message: 'Missing or invalid authorization header' } });
  }

  const token = authHeader.slice(7);

  // Check cache first — avoids DB call for every request
  const cached = authCache.get(token);
  if (cached) {
    req.user = cached;
    req.userId = cached.id;
    next();
    return;
  }

  // Retry on transient network errors
  for (let attempt = 0; attempt <= MAX_AUTH_RETRIES; attempt++) {
    try {
      const { data: { user }, error } = await supabase.auth.getUser(token);
      // supabase-js returns transport and server failures as `error`, not as exceptions.
      // Treating those as "bad token" signed students out whenever the auth service hiccuped
      // under load (staging: intermittent 401s on valid tokens). Retry, then 503.
      if (error && isTransientAuthError(error)) {
        if (attempt < MAX_AUTH_RETRIES) {
          console.warn(`[Auth] auth service error (attempt ${attempt + 1}/${MAX_AUTH_RETRIES + 1}): ${error.name} ${error.status || ''} ${error.message}`);
          await new Promise(r => setTimeout(r, RETRY_DELAY_MS * (attempt + 1)));
          continue;
        }
        console.error(`[Auth] auth service unavailable after ${MAX_AUTH_RETRIES + 1} attempts: ${error.name} ${error.status || ''} ${error.message}`);
        return res.status(503).json({ error: { message: 'Service temporarily unavailable. Please retry.' } });
      }
      if (error || !user) {
        return res.status(401).json({ error: { message: 'Invalid or expired token' } });
      }
      const userData = { id: user.id, email: user.email };
      // School membership (role, school, department). Users without one are
      // legacy single-user accounts. A failed lookup must not block sign-in.
      try {
        const m = await getSchoolService().getMembership(user.id);
        if (m) Object.assign(userData, { schoolId: m.schoolId, role: m.role, departmentId: m.departmentId });
      } catch (e) {
        console.warn('[Auth] membership lookup failed:', e?.message || e);
      }
      authCache.set(token, userData);
      req.user = userData;
      req.userId = user.id;
      next();
      return;
    } catch (err) {
      if (isNetworkError(err) && attempt < MAX_AUTH_RETRIES) {
        console.warn(`[Auth] Network error (attempt ${attempt + 1}/${MAX_AUTH_RETRIES + 1}), retrying...`);
        await new Promise(r => setTimeout(r, RETRY_DELAY_MS * (attempt + 1)));
        continue;
      }
      // Network error after all retries — return 503 not 401 (don't log user out)
      if (isNetworkError(err)) {
        console.error(`[Auth] Network error after ${MAX_AUTH_RETRIES + 1} attempts:`, err.message);
        return res.status(503).json({ error: { message: 'Service temporarily unavailable. Please retry.' } });
      }
      return res.status(401).json({ error: { message: 'Authentication failed' } });
    }
  }
}

module.exports = { requireAuth, isTransientAuthError };
