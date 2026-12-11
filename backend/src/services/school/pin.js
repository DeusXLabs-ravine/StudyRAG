/**
 * PIN, username and roster helpers for teacher-created student accounts.
 * Pure functions (node:crypto only) so they test without a database.
 */
const crypto = require('node:crypto');

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 32 };

function generatePin(length = 6) {
  let pin = '';
  for (let i = 0; i < length; i++) pin += String(crypto.randomInt(0, 10));
  return pin;
}

function hashPin(pin) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(pin), salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${salt.toString('hex')}$${hash.toString('hex')}`;
}

function verifyPin(pin, stored) {
  try {
    const [scheme, n, saltHex, hashHex] = String(stored || '').split('$');
    if (scheme !== 'scrypt') return false;
    const expected = Buffer.from(hashHex, 'hex');
    const actual = crypto.scryptSync(String(pin), Buffer.from(saltHex, 'hex'), expected.length, {
      N: Number(n), r: SCRYPT.r, p: SCRYPT.p,
    });
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

// Async variants run scrypt on the libuv thread pool. The sync ones above block the
// event loop for tens of ms each, which serialised a 300-student login burst on staging
// (p95 about 6 s). The login and roster paths use these.
const scryptAsync = (pin, salt, keylen, opts) => new Promise((resolve, reject) => {
  crypto.scrypt(pin, salt, keylen, opts, (err, key) => (err ? reject(err) : resolve(key)));
});

async function hashPinAsync(pin) {
  const salt = crypto.randomBytes(16);
  const hash = await scryptAsync(String(pin), salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${salt.toString('hex')}$${hash.toString('hex')}`;
}

async function verifyPinAsync(pin, stored) {
  try {
    const [scheme, n, saltHex, hashHex] = String(stored || '').split('$');
    if (scheme !== 'scrypt') return false;
    const expected = Buffer.from(hashHex, 'hex');
    const actual = await scryptAsync(String(pin), Buffer.from(saltHex, 'hex'), expected.length, {
      N: Number(n), r: SCRYPT.r, p: SCRYPT.p,
    });
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

/** Server-held password for the Supabase account behind a PIN login. */
function derivedPassword(userId, secret) {
  if (!secret) throw new Error('STUDENT_AUTH_SECRET is not set');
  return crypto.createHmac('sha256', secret).update(String(userId)).digest('hex');
}

/** "Ada Okafor" -> "ada.o" + 2 digits, unique within `taken` (a Set, mutated). */
function makeUsername(displayName, taken = new Set()) {
  const parts = String(displayName || 'student')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z\s]/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const first = parts[0] || 'student';
  const initial = parts.length > 1 ? parts[parts.length - 1][0] : '';
  const base = initial ? `${first}.${initial}` : first;
  for (let i = 0; i < 200; i++) {
    // Two digits first (easy to read aloud); widen once a common first-name/initial
    // pair has used up most of the 90 two-digit suffixes (a class of 100 "Ada O." would).
    const suffix = i < 30 ? crypto.randomInt(10, 100) : crypto.randomInt(100, 10000);
    const candidate = `${base}${suffix}`;
    if (!taken.has(candidate)) {
      taken.add(candidate);
      return candidate;
    }
  }
  throw new Error('Could not generate a unique username');
}

/** Minimal CSV parser (quotes, commas, CRLF). Returns array of string arrays. */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const src = String(text || '').replace(/^﻿/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some(v => v.trim() !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some(v => v.trim() !== '')) rows.push(row);
  return rows;
}

const MAX_ROSTER = 500;

/**
 * Roster CSV -> validated entries. Pseudonymised: only a display name and an
 * optional class/department label are read; any other column is rejected, so
 * phone numbers, addresses or dates of birth are never ingested.
 */
function parseRoster(text) {
  const rows = parseCsv(text);
  const errors = [];
  if (rows.length === 0) return { entries: [], errors: ['File is empty'] };
  const header = rows[0].map(h => h.trim().toLowerCase());
  const nameIdx = header.findIndex(h => h === 'name' || h === 'display_name' || h === 'student');
  const classIdx = header.findIndex(h => h === 'class' || h === 'department' || h === 'group');
  const extra = header.filter((_, i) => i !== nameIdx && i !== classIdx && header[i] !== '');
  if (nameIdx === -1) errors.push('Missing a "name" column');
  if (extra.length) errors.push(`Unsupported columns (remove them): ${extra.join(', ')}`);
  if (errors.length) return { entries: [], errors };

  const entries = [];
  rows.slice(1).forEach((r, i) => {
    const name = (r[nameIdx] || '').trim();
    if (!name) { errors.push(`Row ${i + 2}: empty name`); return; }
    if (name.length > 80) { errors.push(`Row ${i + 2}: name too long`); return; }
    entries.push({ name, group: classIdx >= 0 ? (r[classIdx] || '').trim() || null : null });
  });
  if (entries.length > MAX_ROSTER) errors.push(`Too many students (max ${MAX_ROSTER} per import)`);
  return { entries: entries.slice(0, MAX_ROSTER), errors };
}

module.exports = { generatePin, hashPin, verifyPin, hashPinAsync, verifyPinAsync, derivedPassword, makeUsername, parseCsv, parseRoster, MAX_ROSTER };
