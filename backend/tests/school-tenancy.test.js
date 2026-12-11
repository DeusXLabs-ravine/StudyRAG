/**
 * Phase 1A: PIN accounts, tenant isolation, bank approval workflow, server-side
 * grading, department results and school budget cap. Runs on an in-memory fake
 * database; the real client exits the process without Supabase env vars.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const nodeRequire = createRequire(import.meta.url);
const pin = nodeRequire('../src/services/school/pin.js');
const { createSchoolService } = nodeRequire('../src/services/school/schoolService.js');
const { requireSchoolRole, denyRoles, createEnforceSchoolBudget } = nodeRequire('../src/middleware/schoolAuth.js');
const { createFakeDb } = nodeRequire('./helpers/fakeDb.js');

const SECRET = 'test-secret';
const quiet = { warn: () => {}, log: () => {} };

function setup() {
  const db = createFakeDb({
    schools: [
      { id: 'A', name: 'Alpha', code: 'alpha' },
      { id: 'B', name: 'Beta', code: 'beta' },
    ],
    departments: [
      { id: 'dA', school_id: 'A', name: 'Physics' },
      { id: 'dB', school_id: 'B', name: 'Physics' },
    ],
  });
  const loginCalls = [];
  const svc = createSchoolService({
    getDb: () => db,
    getAuthClient: () => ({
      auth: {
        async signInWithPassword(creds) {
          loginCalls.push(creds);
          return { data: { session: { access_token: 'at', refresh_token: 'rt' } }, error: null };
        },
      },
    }),
    getSecret: () => SECRET,
  });
  return { db, svc, loginCalls };
}

const mcq = { question: 'What is 2+2?', type: 'mcq', options: ['3', '4', '5'], correct: '4', topic: 'Arithmetic' };

describe('pin helpers', () => {
  it('hashes and verifies, rejecting wrong or malformed hashes', () => {
    const h = pin.hashPin('123456');
    expect(h.startsWith('scrypt$')).toBe(true);
    expect(pin.verifyPin('123456', h)).toBe(true);
    expect(pin.verifyPin('654321', h)).toBe(false);
    expect(pin.verifyPin('123456', 'garbage')).toBe(false);
    expect(pin.hashPin('123456')).not.toBe(h); // salted
  });

  it('generates numeric PINs and unique usernames', () => {
    expect(pin.generatePin()).toMatch(/^\d{6}$/);
    const taken = new Set();
    const names = Array.from({ length: 30 }, () => pin.makeUsername('Ada Okafor', taken));
    expect(new Set(names).size).toBe(30);
    expect(names[0]).toMatch(/^ada\.o\d{2}$/);
  });

  it('async hashing is interchangeable with the sync form and rejects wrong or malformed input', async () => {
    const h = await pin.hashPinAsync('123456');
    expect(await pin.verifyPinAsync('123456', h)).toBe(true);
    expect(pin.verifyPin('123456', h)).toBe(true);
    expect(await pin.verifyPinAsync('654321', h)).toBe(false);
    expect(await pin.verifyPinAsync('123456', pin.hashPin('123456'))).toBe(true);
    expect(await pin.verifyPinAsync('123456', 'garbage')).toBe(false);
    expect(await pin.verifyPinAsync('123456', null)).toBe(false);
  });

  it('keeps producing unique usernames past the 90 two-digit suffixes (large class, same name)', () => {
    const taken = new Set();
    const names = Array.from({ length: 400 }, () => pin.makeUsername('Ada Okafor', taken));
    expect(new Set(names).size).toBe(400);
    expect(names.every(n => /^ada\.o\d{2,4}$/.test(n))).toBe(true);
  });

  it('derives a stable password per user and refuses without a secret', () => {
    expect(pin.derivedPassword('u1', 's')).toBe(pin.derivedPassword('u1', 's'));
    expect(pin.derivedPassword('u1', 's')).not.toBe(pin.derivedPassword('u2', 's'));
    expect(() => pin.derivedPassword('u1', '')).toThrow();
  });

  it('parses a roster CSV and rejects extra personal columns', () => {
    const ok = pin.parseRoster('name,class\n"Okafor, Ada",Physics\nTunde Bello,\n');
    expect(ok.errors).toEqual([]);
    expect(ok.entries).toEqual([{ name: 'Okafor, Ada', group: 'Physics' }, { name: 'Tunde Bello', group: null }]);
    const bad = pin.parseRoster('name,phone,dob\nAda,0801,2010-01-01\n');
    expect(bad.errors.join()).toMatch(/phone, dob/);
    expect(pin.parseRoster('class\nPhysics').errors.join()).toMatch(/name/);
  });
});

describe('student accounts and login', () => {
  it('creates a student with a hashed PIN and a synthetic account, and logs in', async () => {
    const { db, svc, loginCalls } = setup();
    const s = await svc.createStudent({ schoolId: 'A', departmentId: 'dA', displayName: 'Ada Okafor', createdBy: 't1' });
    expect(s.pin).toMatch(/^\d{6}$/);
    const cred = db.tables.student_credentials[0];
    expect(cred.pin_hash).not.toContain(s.pin);
    expect(db.authLog.created[0].email).toMatch(/@students\.invalid$/);

    const res = await svc.studentLogin({ schoolCode: 'ALPHA', username: s.username.toUpperCase(), pin: s.pin });
    expect(res.session.access_token).toBe('at');
    expect(res.mustChangePin).toBe(true);
    expect(loginCalls[0].email).toBe(db.authLog.created[0].email);
  });

  it('gives one generic error for wrong school, username or PIN', async () => {
    const { svc } = setup();
    const s = await svc.createStudent({ schoolId: 'A', displayName: 'Ada Okafor' });
    for (const args of [
      { schoolCode: 'nope', username: s.username, pin: s.pin },
      { schoolCode: 'alpha', username: 'nobody', pin: s.pin },
      { schoolCode: 'alpha', username: s.username, pin: '000000' },
    ]) {
      await expect(svc.studentLogin(args)).rejects.toMatchObject({ status: 401, code: 'BAD_CREDENTIALS' });
    }
  });

  it('does not accept a student of another school under this school code', async () => {
    const { svc } = setup();
    const s = await svc.createStudent({ schoolId: 'B', displayName: 'Bola Ade' });
    await expect(svc.studentLogin({ schoolCode: 'alpha', username: s.username, pin: s.pin })).rejects.toMatchObject({ status: 401 });
  });

  it('locks after 5 wrong PINs, even for the right PIN, until reset', async () => {
    const { svc } = setup();
    const s = await svc.createStudent({ schoolId: 'A', displayName: 'Ada Okafor' });
    for (let i = 0; i < 5; i++) await svc.studentLogin({ schoolCode: 'alpha', username: s.username, pin: '000000' }).catch(() => {});
    await expect(svc.studentLogin({ schoolCode: 'alpha', username: s.username, pin: s.pin })).rejects.toMatchObject({ status: 429, code: 'LOCKED' });
    const { pin: fresh } = await svc.resetPin({ schoolId: 'A', userId: s.userId });
    await expect(svc.studentLogin({ schoolCode: 'alpha', username: s.username, pin: fresh })).resolves.toBeTruthy();
  });

  it('blocks a deactivated student', async () => {
    const { svc } = setup();
    const s = await svc.createStudent({ schoolId: 'A', displayName: 'Ada Okafor' });
    await svc.setStudentActive({ schoolId: 'A', userId: s.userId, active: false });
    await expect(svc.studentLogin({ schoolCode: 'alpha', username: s.username, pin: s.pin })).rejects.toMatchObject({ status: 401 });
  });

  it('rolls back the auth user if the database insert fails', async () => {
    const { db, svc } = setup();
    const real = db.from;
    db.from = name => (name === 'school_members' ? { insert: () => ({ then: r => r({ data: null, error: { message: 'boom' } }) }) } : real(name));
    await expect(svc.createStudent({ schoolId: 'A', displayName: 'Ada Okafor' })).rejects.toThrow();
    expect(db.authLog.deleted).toHaveLength(1);
  });

  it('dry-run import creates nothing; real import creates every student with unique usernames', async () => {
    const { db, svc } = setup();
    const entries = [{ name: 'Ada Okafor', group: 'Physics' }, { name: 'Ada Okafor', group: 'Chemistry' }];
    const dry = await svc.importRoster({ schoolId: 'A', entries, dryRun: true });
    expect(dry.count).toBe(2);
    expect(dry.unknownGroups).toEqual(['Chemistry']);
    expect(db.tables.student_credentials ?? []).toHaveLength(0);
    const real = await svc.importRoster({ schoolId: 'A', entries, dryRun: false });
    expect(real.students).toHaveLength(2);
    expect(new Set(real.students.map(s => s.username)).size).toBe(2);
  });

  it('concurrent import keeps input order, unique usernames and every student, even with duplicate names', async () => {
    const { db, svc } = setup();
    const entries = Array.from({ length: 30 }, (_, i) => ({ name: i % 3 === 0 ? 'Ada Okafor' : `Student Number${i}` }));
    const real = await svc.importRoster({ schoolId: 'A', entries, dryRun: false });
    expect(real.students).toHaveLength(30);
    expect(real.students.map(s => s.displayName)).toEqual(entries.map(e => e.name));
    expect(new Set(real.students.map(s => s.username)).size).toBe(30);
    expect(db.tables.student_credentials).toHaveLength(30);
  });

  it('an import failure rejects instead of returning a partial list', async () => {
    const { svc } = setup();
    const entries = [{ name: 'Good One' }, { name: '   ' }, { name: 'Another One' }];
    await expect(svc.importRoster({ schoolId: 'A', entries, dryRun: false })).rejects.toMatchObject({ status: 400 });
  });
});

describe('tenant isolation', () => {
  async function twoSchools() {
    const ctx = setup();
    const a = await ctx.svc.createStudent({ schoolId: 'A', departmentId: 'dA', displayName: 'Ada Okafor' });
    const bankA = await ctx.svc.createBank({ schoolId: 'A', departmentId: 'dA', title: 'Alpha bank', provenance: 'Written by Mr X' });
    await ctx.svc.addItems({ schoolId: 'A', bankId: bankA.id, items: [{ question: mcq }] });
    return { ...ctx, a, bankA };
  }

  it("school B cannot see, edit, approve or assign school A's bank", async () => {
    const { svc, bankA } = await twoSchools();
    await expect(svc.getBankWithItems('B', bankA.id)).rejects.toMatchObject({ status: 404 });
    await expect(svc.addItems({ schoolId: 'B', bankId: bankA.id, items: [{ question: mcq }] })).rejects.toMatchObject({ status: 404 });
    await expect(svc.submitForReview({ schoolId: 'B', bankId: bankA.id })).rejects.toMatchObject({ status: 404 });
    await expect(svc.approveBank({ schoolId: 'B', bankId: bankA.id, approverId: 'x', attestOriginal: true })).rejects.toMatchObject({ status: 404 });
    await expect(svc.assignBank({ schoolId: 'B', bankId: bankA.id, departmentId: 'dB' })).rejects.toMatchObject({ status: 404 });
    expect(await svc.listBanks({ schoolId: 'B' })).toEqual([]);
  });

  it("school B cannot reset, list, deactivate or read results for school A's students/department", async () => {
    const { svc, a } = await twoSchools();
    await expect(svc.resetPin({ schoolId: 'B', userId: a.userId })).rejects.toMatchObject({ status: 404 });
    await expect(svc.setStudentActive({ schoolId: 'B', userId: a.userId, active: false })).rejects.toMatchObject({ status: 404 });
    expect(await svc.listStudents({ schoolId: 'B' })).toEqual([]);
    await expect(svc.departmentResults({ schoolId: 'B', departmentId: 'dA' })).rejects.toMatchObject({ status: 404 });
  });

  it('a department of another school cannot be used when creating students or banks', async () => {
    const { svc } = setup();
    await expect(svc.createStudent({ schoolId: 'A', departmentId: 'dB', displayName: 'Ada' })).rejects.toMatchObject({ status: 404 });
    await expect(svc.createBank({ schoolId: 'A', departmentId: 'dB', title: 'x' })).rejects.toMatchObject({ status: 404 });
  });

  it('a student cannot start an attempt on a bank assigned to another school', async () => {
    const { svc, a, bankA } = await twoSchools();
    await expect(svc.startAttempt({ schoolId: 'B', departmentId: 'dB', userId: a.userId, bankId: bankA.id })).rejects.toMatchObject({ status: 403 });
  });
});

describe('approval workflow and student gating', () => {
  async function bankReady() {
    const ctx = setup();
    const student = await ctx.svc.createStudent({ schoolId: 'A', departmentId: 'dA', displayName: 'Ada Okafor' });
    const bank = await ctx.svc.createBank({ schoolId: 'A', departmentId: 'dA', title: 'Mock 1', provenance: 'Original, written by Mrs Y' });
    await ctx.svc.addItems({ schoolId: 'A', bankId: bank.id, items: [{ question: mcq }, { question: { ...mcq, question: 'Capital of Nigeria?', options: ['Lagos', 'Abuja'], correct: 'Abuja', topic: 'Geography' } }] });
    return { ...ctx, student, bank };
  }

  it('walks draft -> in_review -> approved only with attestation, provenance and no verbatim flags', async () => {
    const { svc, bank } = await bankReady();
    await expect(svc.approveBank({ schoolId: 'A', bankId: bank.id, approverId: 't', attestOriginal: true })).rejects.toMatchObject({ code: 'NOT_IN_REVIEW' });
    await svc.submitForReview({ schoolId: 'A', bankId: bank.id });
    await expect(svc.approveBank({ schoolId: 'A', bankId: bank.id, approverId: 't', attestOriginal: false })).rejects.toMatchObject({ code: 'ATTESTATION_REQUIRED' });

    const { items } = await svc.getBankWithItems('A', bank.id);
    await svc.flagItem({ schoolId: 'A', itemId: items[0].id, flagged: true });
    await expect(svc.approveBank({ schoolId: 'A', bankId: bank.id, approverId: 't', attestOriginal: true })).rejects.toMatchObject({ code: 'VERBATIM_FLAGGED' });
    await svc.flagItem({ schoolId: 'A', itemId: items[0].id, flagged: false });

    const ok = await svc.approveBank({ schoolId: 'A', bankId: bank.id, approverId: 't', attestOriginal: true });
    expect(ok.status).toBe('approved');
    const b = (await svc.getBankWithItems('A', bank.id)).bank;
    expect(b.approved_by).toBe('t');
    expect(b.original_content_attested).toBe(true);
  });

  it('requires provenance and locks approved banks', async () => {
    const { svc } = await bankReady();
    const bare = await svc.createBank({ schoolId: 'A', title: 'No source' });
    await svc.addItems({ schoolId: 'A', bankId: bare.id, items: [{ question: mcq }] });
    await svc.submitForReview({ schoolId: 'A', bankId: bare.id });
    await expect(svc.approveBank({ schoolId: 'A', bankId: bare.id, approverId: 't', attestOriginal: true })).rejects.toMatchObject({ code: 'PROVENANCE_REQUIRED' });
  });

  it('editing a bank in review sends it back to draft; approved banks are read-only', async () => {
    const { svc, bank } = await bankReady();
    await svc.submitForReview({ schoolId: 'A', bankId: bank.id });
    await svc.addItems({ schoolId: 'A', bankId: bank.id, items: [{ question: mcq }] });
    expect((await svc.getBankWithItems('A', bank.id)).bank.status).toBe('draft');
    await svc.submitForReview({ schoolId: 'A', bankId: bank.id });
    await svc.approveBank({ schoolId: 'A', bankId: bank.id, approverId: 't', attestOriginal: true });
    await expect(svc.addItems({ schoolId: 'A', bankId: bank.id, items: [{ question: mcq }] })).rejects.toMatchObject({ code: 'BANK_LOCKED' });
  });

  it('rejects malformed questions', async () => {
    const { svc, bank } = await bankReady();
    await expect(svc.addItems({ schoolId: 'A', bankId: bank.id, items: [{ question: { question: '', correct: 'x' } }] })).rejects.toMatchObject({ status: 400 });
    await expect(svc.addItems({ schoolId: 'A', bankId: bank.id, items: [{ question: { question: 'Q', options: ['a', 'b'], correct: 'z' } }] })).rejects.toMatchObject({ status: 400 });
  });

  it('students see only approved, assigned banks and never receive answers', async () => {
    const { svc, student, bank } = await bankReady();
    await expect(svc.assignBank({ schoolId: 'A', bankId: bank.id, departmentId: 'dA' })).rejects.toMatchObject({ code: 'NOT_APPROVED' });
    await svc.submitForReview({ schoolId: 'A', bankId: bank.id });
    await svc.approveBank({ schoolId: 'A', bankId: bank.id, approverId: 't', attestOriginal: true });
    expect(await svc.listAssignments({ schoolId: 'A', departmentId: 'dA' })).toEqual([]);
    await expect(svc.startAttempt({ schoolId: 'A', departmentId: 'dA', userId: student.userId, bankId: bank.id })).rejects.toMatchObject({ code: 'NOT_ASSIGNED' });

    await svc.assignBank({ schoolId: 'A', bankId: bank.id, departmentId: 'dA' });
    expect(await svc.listAssignments({ schoolId: 'A', departmentId: 'dA' })).toHaveLength(1);
    const started = await svc.startAttempt({ schoolId: 'A', departmentId: 'dA', userId: student.userId, bankId: bank.id });
    expect(started.questions).toHaveLength(2);
    expect(JSON.stringify(started)).not.toMatch(/correct|explanation/i);
  });

  it('retiring a bank removes it from students', async () => {
    const { svc, bank } = await bankReady();
    await svc.submitForReview({ schoolId: 'A', bankId: bank.id });
    await svc.approveBank({ schoolId: 'A', bankId: bank.id, approverId: 't', attestOriginal: true });
    await svc.assignBank({ schoolId: 'A', bankId: bank.id, departmentId: 'dA' });
    await svc.retireBank({ schoolId: 'A', bankId: bank.id });
    expect(await svc.listAssignments({ schoolId: 'A', departmentId: 'dA' })).toEqual([]);
  });

  async function liveAttempt() {
    const ctx = await bankReady();
    await ctx.svc.submitForReview({ schoolId: 'A', bankId: ctx.bank.id });
    await ctx.svc.approveBank({ schoolId: 'A', bankId: ctx.bank.id, approverId: 't', attestOriginal: true });
    await ctx.svc.assignBank({ schoolId: 'A', bankId: ctx.bank.id, departmentId: 'dA' });
    const started = await ctx.svc.startAttempt({ schoolId: 'A', departmentId: 'dA', userId: ctx.student.userId, bankId: ctx.bank.id });
    return { ...ctx, started };
  }

  it('resumes the same open attempt, grades on the server and refuses a second submission', async () => {
    const { svc, student, bank, started, db } = await liveAttempt();
    const again = await svc.startAttempt({ schoolId: 'A', departmentId: 'dA', userId: student.userId, bankId: bank.id });
    expect(again.attemptId).toBe(started.attemptId);
    expect(again.resumed).toBe(true);

    const stored = db.tables.quiz_sessions[0].questions_json;
    const answers = {};
    for (const q of stored) answers[q.id] = q.correct;
    const res = await svc.submitAttempt({ schoolId: 'A', userId: student.userId, attemptId: started.attemptId, answers });
    expect(res.score).toBe(100);
    await expect(svc.submitAttempt({ schoolId: 'A', userId: student.userId, attemptId: started.attemptId, answers })).rejects.toMatchObject({ code: 'ALREADY_SUBMITTED' });
  });

  it("another student cannot submit someone else's attempt", async () => {
    const { svc, started } = await liveAttempt();
    await expect(svc.submitAttempt({ schoolId: 'A', userId: 'someone-else', attemptId: started.attemptId, answers: {} })).rejects.toMatchObject({ status: 404 });
  });

  it('builds department results with topic mastery and an intervention list', async () => {
    const ctx = await liveAttempt();
    const { svc, student, started, db } = ctx;
    const second = await svc.createStudent({ schoolId: 'A', departmentId: 'dA', displayName: 'Tunde Bello' });
    const stored = db.tables.quiz_sessions[0].questions_json;
    const wrong = {};
    stored.forEach(q => { wrong[q.id] = q.topic === 'Arithmetic' ? q.correct : 'wrong'; });
    await svc.submitAttempt({ schoolId: 'A', userId: student.userId, attemptId: started.attemptId, answers: wrong });

    const r = await svc.departmentResults({ schoolId: 'A', departmentId: 'dA' });
    expect(r.summary).toMatchObject({ students: 2, attempted: 1, average: 50 });
    expect(r.topics[0]).toMatchObject({ topic: 'Geography', mastery: 0 });
    expect(r.interventions.map(i => i.userId)).toContain(second.userId);       // no attempt
    expect(r.interventions.find(i => i.userId === student.userId)).toBeUndefined(); // 50% is not below 50%
    expect(r.interventions.find(i => i.userId === second.userId).reason).toMatch(/no attempt/i);
  });
});

describe('guards', () => {
  const call = (mw, user) => new Promise(resolve => {
    const res = { status(c) { this.c = c; return this; }, json(b) { resolve({ status: this.c, body: b }); } };
    mw({ user }, res, () => resolve({ next: true }));
  });

  it('requireSchoolRole allows listed roles and refuses non-school users and other roles', async () => {
    const mw = requireSchoolRole('teacher', 'school_admin');
    expect(await call(mw, { id: 'u', schoolId: 'A', role: 'teacher' })).toEqual({ next: true });
    expect((await call(mw, { id: 'u', schoolId: 'A', role: 'student' })).status).toBe(403);
    expect((await call(mw, { id: 'u' })).body.error.code).toBe('NOT_SCHOOL_USER');
    expect((await call(mw, undefined)).status).toBe(403);
  });

  it('denyRoles blocks students but lets legacy and teacher users through', async () => {
    const mw = denyRoles('student');
    expect((await call(mw, { id: 'u', schoolId: 'A', role: 'student' })).status).toBe(403);
    expect(await call(mw, { id: 'u' })).toEqual({ next: true });
    expect(await call(mw, { id: 'u', schoolId: 'A', role: 'teacher' })).toEqual({ next: true });
  });

  it('enforceSchoolBudget blocks at the cap, ignores uncapped schools and non-school users, fails open', async () => {
    const make = (budget, spend) => createEnforceSchoolBudget({ getBudget: async () => budget, getSpend: async () => spend, log: quiet });
    const user = { schoolId: 'A', role: 'teacher' };
    expect((await call(make(5, 5), user)).body.error.code).toBe('SCHOOL_BUDGET_EXHAUSTED');
    expect(await call(make(5, 1), user)).toEqual({ next: true });
    expect(await call(make(null, 999), user)).toEqual({ next: true });
    expect(await call(make(0, 0), user)).toMatchObject({ status: 429 });
    expect(await call(make(5, 99), {})).toEqual({ next: true });
    const broken = createEnforceSchoolBudget({ getBudget: async () => { throw new Error('db'); }, getSpend: async () => 0, log: quiet });
    expect(await call(broken, user)).toEqual({ next: true });
  });
});
