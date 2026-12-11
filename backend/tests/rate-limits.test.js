/**
 * A whole school shares one IP. Limits must be per signed-in user with a high per-IP
 * backstop, otherwise a 300-student lesson locks itself out.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const nodeRequire = createRequire(import.meta.url);
const express = nodeRequire('express');

const jwt = sub => `h.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.s`;

function makeApp() {
  // Fresh module instance per app so each test starts with empty counters.
  const path = nodeRequire.resolve('../src/middleware/rateLimits.js');
  delete nodeRequire.cache[path];
  const mod = nodeRequire('../src/middleware/rateLimits.js');
  const app = express();
  app.use('/api', mod.ipBackstop, mod.principalLimiter);
  app.get('/api/ping', (_req, res) => res.json({ ok: true }));
  return { app, mod };
}

async function withServer(app, fn) {
  const server = await new Promise(r => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  try { return await fn(`http://127.0.0.1:${server.address().port}`); } finally { server.close(); }
}

describe('rate limit keys', () => {
  const { mod } = makeApp();

  it('reads the subject from a bearer token without verifying it', () => {
    expect(mod.tokenSubject({ headers: { authorization: `Bearer ${jwt('user-1')}` } })).toBe('user-1');
  });

  it('ignores missing, malformed and oversized tokens', () => {
    expect(mod.tokenSubject({ headers: {} })).toBeNull();
    expect(mod.tokenSubject({ headers: { authorization: 'Bearer abc' } })).toBeNull();
    expect(mod.tokenSubject({ headers: { authorization: 'Bearer a.%%%.c' } })).toBeNull();
    expect(mod.tokenSubject({ headers: { authorization: `Bearer ${jwt('x'.repeat(100))}` } })).toBeNull();
    expect(mod.tokenSubject({ headers: { authorization: 'Basic abc' } })).toBeNull();
  });

  it('falls back to the IP for anonymous callers', () => {
    expect(mod.principalKey({ headers: {}, ip: '10.0.0.5' })).toMatch(/^ip:/);
    expect(mod.principalKey({ headers: { authorization: `Bearer ${jwt('u9')}` }, ip: '10.0.0.5' })).toBe('u:u9');
  });
});

describe('school behind one IP', () => {
  it('lets 400 different students each make several requests from one address', async () => {
    const { app } = makeApp();
    await withServer(app, async base => {
      const student = async i => {
        let ok = 0;
        for (let n = 0; n < 5; n++) {
          const r = await fetch(`${base}/api/ping`, { headers: { authorization: `Bearer ${jwt(`student-${i}`)}` } });
          if (r.status === 200) ok++;
        }
        return ok;
      };
      const results = [];
      for (let start = 0; start < 400; start += 40) { // 40 at a time: avoids the OS accept backlog, not the limiter
        results.push(...await Promise.all(Array.from({ length: 40 }, (_, k) => student(start + k))));
      }
      expect(results.every(n => n === 5)).toBe(true); // 2000 requests, one IP, none throttled
    });
  }, 30000);

  it('still throttles one user who floods past the per-user limit', async () => {
    const { app, mod } = makeApp();
    await withServer(app, async base => {
      const headers = { authorization: `Bearer ${jwt('flooder')}` };
      let first429 = null;
      for (let n = 1; n <= mod.LIMITS.perUserPerMin + 5; n++) {
        const r = await fetch(`${base}/api/ping`, { headers });
        if (r.status === 429 && first429 === null) first429 = n;
      }
      expect(first429).toBe(mod.LIMITS.perUserPerMin + 1);
      // another student on the same IP is unaffected
      const other = await fetch(`${base}/api/ping`, { headers: { authorization: `Bearer ${jwt('someone-else')}` } });
      expect(other.status).toBe(200);
    });
  }, 30000);
});
