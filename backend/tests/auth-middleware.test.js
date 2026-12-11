/**
 * requireAuth must only reject a token when the auth service says the token is bad.
 * A hiccup of the auth service itself must retry and then answer 503, never 401
 * (a 401 signs the student out of the app).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { createRequire } from 'node:module';

const nodeRequire = createRequire(import.meta.url);

const resolve = p => nodeRequire.resolve(p);
const stub = (p, exports) => { nodeRequire.cache[resolve(p)] = { id: resolve(p), filename: resolve(p), loaded: true, exports }; };

let getUserCalls;
let getUserImpl;

function loadAuth() {
  getUserCalls = 0;
  stub('../src/config/database', { auth: { getUser: async () => { getUserCalls++; return getUserImpl(getUserCalls); } } });
  const store = new Map();
  stub('../src/config/cache', { authCache: { get: k => store.get(k), set: (k, v) => store.set(k, v) } });
  stub('../src/services/school/schoolService', { getSchoolService: () => ({ getMembership: async () => null }) });
  delete nodeRequire.cache[resolve('../src/middleware/auth.js')];
  return nodeRequire('../src/middleware/auth.js');
}

function run(requireAuth, token = 'tok-1') {
  return new Promise(resolveRun => {
    const req = { headers: { authorization: `Bearer ${token}` } };
    const res = {
      statusCode: 200,
      status(c) { this.statusCode = c; return this; },
      json(body) { resolveRun({ status: this.statusCode, body, nexted: false }); },
    };
    requireAuth(req, res, () => resolveRun({ status: 200, nexted: true, req }));
  });
}

const ok = { data: { user: { id: 'u1', email: 'a@b.c' } }, error: null };
const fail = error => ({ data: { user: null }, error });

describe('requireAuth', () => {
  beforeEach(() => { getUserImpl = () => ok; });

  it('accepts a valid token', async () => {
    const { requireAuth } = loadAuth();
    const r = await run(requireAuth);
    expect(r.nexted).toBe(true);
    expect(r.req.user.id).toBe('u1');
  });

  it('rejects a token the auth service refuses with 401, without retrying', async () => {
    getUserImpl = () => fail({ name: 'AuthApiError', status: 401, message: 'invalid JWT' });
    const { requireAuth } = loadAuth();
    const r = await run(requireAuth);
    expect(r.status).toBe(401);
    expect(getUserCalls).toBe(1);
  });

  it('treats a 400 bad_jwt the same way (a bad token, not an outage)', async () => {
    getUserImpl = () => fail({ name: 'AuthApiError', status: 400, code: 'bad_jwt', message: 'malformed' });
    const { requireAuth } = loadAuth();
    expect((await run(requireAuth)).status).toBe(401);
  });

  it('retries a transient auth-service error and then succeeds', async () => {
    getUserImpl = n => (n === 1 ? fail({ name: 'AuthRetryableFetchError', status: 0, message: 'fetch failed' }) : ok);
    const { requireAuth } = loadAuth();
    const r = await run(requireAuth);
    expect(r.nexted).toBe(true);
    expect(getUserCalls).toBe(2);
  });

  it('answers 503, not 401, when the auth service keeps failing', async () => {
    getUserImpl = () => fail({ name: 'AuthApiError', status: 500, message: 'Unhandled server error' });
    const { requireAuth } = loadAuth();
    const r = await run(requireAuth);
    expect(r.status).toBe(503);
    expect(getUserCalls).toBe(3);
  }, 15000);

  it('classifies errors', () => {
    const { isTransientAuthError } = loadAuth();
    expect(isTransientAuthError({ name: 'AuthRetryableFetchError' })).toBe(true);
    expect(isTransientAuthError({ status: 502 })).toBe(true);
    expect(isTransientAuthError({ name: 'AuthApiError' })).toBe(true); // no status at all
    expect(isTransientAuthError({ status: 401 })).toBe(false);
    expect(isTransientAuthError({ status: 403 })).toBe(false);
    expect(isTransientAuthError(null)).toBe(false);
  });
});
