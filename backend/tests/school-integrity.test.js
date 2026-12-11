/**
 * Phase 2A: server clock and deadline, server-side autosave, late submissions,
 * attempt log, one-open-attempt, and targeted remediation from approved items.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const nodeRequire = createRequire(import.meta.url);
const { createSchoolService } = nodeRequire('../src/services/school/schoolService.js');
const { createFakeDb } = nodeRequire('./helpers/fakeDb.js');

const q = (n, topic = 'T') => ({ question: `Q${n}?`, type: 'mcq', options: ['right', 'wrong'], correct: 'right', topic });

async function world({ timeLimit = null, nQuestions = 3 } = {}) {
  const db = createFakeDb({
    schools: [{ id: 'A', code: 'alpha' }, { id: 'B', code: 'beta' }],
    departments: [{ id: 'dA', school_id: 'A', name: 'Physics' }, { id: 'dB', school_id: 'B', name: 'Physics' }],
  });
  const clock = { t: new Date('2027-03-01T09:00:00Z') };
  const svc = createSchoolService({ getDb: () => db, getAuthClient: () => ({}), getSecret: () => 's', now: () => clock.t });
  const student = await svc.createStudent({ schoolId: 'A', departmentId: 'dA', displayName: 'Ada Okafor' });
  const other = await svc.createStudent({ schoolId: 'A', departmentId: 'dA', displayName: 'Tunde Bello' });
  const bank = await svc.createBank({ schoolId: 'A', departmentId: 'dA', title: 'Mock', provenance: 'Mrs Y' });
  await svc.addItems({ schoolId: 'A', bankId: bank.id, items: Array.from({ length: nQuestions }, (_, i) => ({ question: q(i + 1, i === 0 ? 'Forces' : 'Waves') })) });
  if (timeLimit) await svc.updateBank({ schoolId: 'A', bankId: bank.id, timeLimitMinutes: timeLimit });
  await svc.submitForReview({ schoolId: 'A', bankId: bank.id });
  await svc.approveBank({ schoolId: 'A', bankId: bank.id, approverId: 't', attestOriginal: true });
  await svc.assignBank({ schoolId: 'A', bankId: bank.id, departmentId: 'dA' });
  const ctx = { schoolId: 'A', departmentId: 'dA', userId: student.userId, bankId: bank.id };
  return { db, svc, clock, student, other, bank, ctx };
}

const answersFor = (db, sessionIdx, pick) => {
  const out = {};
  db.tables.quiz_sessions[sessionIdx].questions_json.forEach((qq, i) => { out[qq.id] = pick(qq, i); });
  return out;
};

describe('server clock and deadline', () => {
  it('sets a deadline from the bank time limit and reports remaining time from the server clock', async () => {
    const { svc, clock, ctx } = await world({ timeLimit: 30 });
    const a = await svc.startAttempt(ctx);
    expect(a.remainingSeconds).toBe(1800);
    expect(a.deadlineAt).toBe('2027-03-01T09:30:00.000Z');
    clock.t = new Date('2027-03-01T09:10:00Z');
    const again = await svc.startAttempt(ctx);
    expect(again.resumed).toBe(true);
    expect(again.remainingSeconds).toBe(1200);
    expect(again.serverNow).toBe('2027-03-01T09:10:00.000Z');
  });

  it('untimed banks have no deadline', async () => {
    const { svc, ctx } = await world();
    const a = await svc.startAttempt(ctx);
    expect(a.deadlineAt).toBeNull();
    expect(a.remainingSeconds).toBeNull();
  });

  it('validates the time limit and locks it after approval', async () => {
    const { svc, bank } = await world();
    await expect(svc.updateBank({ schoolId: 'A', bankId: bank.id, timeLimitMinutes: 5 })).rejects.toMatchObject({ code: 'BANK_LOCKED' });
    const d = await svc.createBank({ schoolId: 'A', title: 'Draft' });
    await expect(svc.updateBank({ schoolId: 'A', bankId: d.id, timeLimitMinutes: 0 })).rejects.toMatchObject({ status: 400 });
    await expect(svc.updateBank({ schoolId: 'A', bankId: d.id, timeLimitMinutes: 'abc' })).rejects.toMatchObject({ status: 400 });
    await expect(svc.updateBank({ schoolId: 'A', bankId: d.id, timeLimitMinutes: 45 })).resolves.toMatchObject({ timeLimitMinutes: 45 });
    await expect(svc.updateBank({ schoolId: 'B', bankId: d.id, timeLimitMinutes: 10 })).rejects.toMatchObject({ status: 404 });
  });
});

describe('server autosave', () => {
  it('merges saved answers, ignores unknown question ids and returns them on resume', async () => {
    const { svc, db, ctx } = await world();
    const a = await svc.startAttempt(ctx);
    const [first, second] = a.questions;
    const r1 = await svc.saveProgress({ ...ctx, attemptId: a.attemptId, answers: { [first.id]: 'right', bogus: 'x' } });
    expect(r1).toMatchObject({ saved: 1, answered: 1 });
    await svc.saveProgress({ ...ctx, attemptId: a.attemptId, answers: { [second.id]: 'wrong' } });
    const resumed = await svc.startAttempt(ctx);
    expect(resumed.answers).toEqual({ [first.id]: 'right', [second.id]: 'wrong' });
    expect(db.tables.quiz_sessions[0].draft_answers.bogus).toBeUndefined();
  });

  it('truncates oversized answers', async () => {
    const { svc, db, ctx } = await world();
    const a = await svc.startAttempt(ctx);
    await svc.saveProgress({ ...ctx, attemptId: a.attemptId, answers: { [a.questions[0].id]: 'x'.repeat(5000) } });
    expect(db.tables.quiz_sessions[0].draft_answers[a.questions[0].id].length).toBe(2000);
  });

  it("another student cannot save into someone else's attempt", async () => {
    const { svc, ctx, other } = await world();
    const a = await svc.startAttempt(ctx);
    await expect(svc.saveProgress({ schoolId: 'A', userId: other.userId, attemptId: a.attemptId, answers: {} })).rejects.toMatchObject({ status: 404 });
    await expect(svc.saveProgress({ schoolId: 'B', userId: ctx.userId, attemptId: a.attemptId, answers: {} })).rejects.toMatchObject({ status: 404 });
  });

  it('rejects saves after the deadline plus grace, but allows them inside the grace window', async () => {
    const { svc, clock, ctx } = await world({ timeLimit: 10 });
    const a = await svc.startAttempt(ctx);
    clock.t = new Date('2027-03-01T09:10:20Z'); // 20 s late, inside the 30 s grace
    await expect(svc.saveProgress({ ...ctx, attemptId: a.attemptId, answers: { [a.questions[0].id]: 'right' } })).resolves.toMatchObject({ saved: 1 });
    clock.t = new Date('2027-03-01T09:11:00Z');
    await expect(svc.saveProgress({ ...ctx, attemptId: a.attemptId, answers: {} })).rejects.toMatchObject({ code: 'EXPIRED' });
  });

  it('refuses to save after submission', async () => {
    const { svc, ctx } = await world();
    const a = await svc.startAttempt(ctx);
    await svc.submitAttempt({ ...ctx, attemptId: a.attemptId, answers: {} });
    await expect(svc.saveProgress({ ...ctx, attemptId: a.attemptId, answers: {} })).rejects.toMatchObject({ code: 'ALREADY_SUBMITTED' });
  });
});

describe('submission', () => {
  it('grades saved answers even when the final submit carries none (dropped connection)', async () => {
    const { svc, db, ctx } = await world();
    const a = await svc.startAttempt(ctx);
    await svc.saveProgress({ ...ctx, attemptId: a.attemptId, answers: answersFor(db, 0, () => 'right') });
    const res = await svc.submitAttempt({ ...ctx, attemptId: a.attemptId, answers: {} });
    expect(res).toMatchObject({ score: 100, late: false });
  });

  it('lets submitted answers override saved ones', async () => {
    const { svc, db, ctx } = await world();
    const a = await svc.startAttempt(ctx);
    await svc.saveProgress({ ...ctx, attemptId: a.attemptId, answers: answersFor(db, 0, () => 'wrong') });
    const res = await svc.submitAttempt({ ...ctx, attemptId: a.attemptId, answers: answersFor(db, 0, () => 'right') });
    expect(res.score).toBe(100);
  });

  it('still grades a late submission, flags it as late, and never discards the work', async () => {
    const { svc, db, clock, ctx } = await world({ timeLimit: 10 });
    const a = await svc.startAttempt(ctx);
    await svc.saveProgress({ ...ctx, attemptId: a.attemptId, answers: answersFor(db, 0, () => 'right') });
    clock.t = new Date('2027-03-01T10:00:00Z');
    const res = await svc.submitAttempt({ ...ctx, attemptId: a.attemptId, answers: {} });
    expect(res).toMatchObject({ score: 100, late: true });
    expect(db.tables.quiz_sessions[0].late).toBe(true);
  });

  it('records a start, saves and a submit in the attempt log, readable only inside the school', async () => {
    const { svc, ctx } = await world();
    const a = await svc.startAttempt(ctx);
    await svc.saveProgress({ ...ctx, attemptId: a.attemptId, answers: { [a.questions[0].id]: 'right' } });
    await svc.startAttempt(ctx); // resume
    await svc.submitAttempt({ ...ctx, attemptId: a.attemptId, answers: {} });
    const log = await svc.attemptEvents({ schoolId: 'A', attemptId: a.attemptId });
    expect(log.events.map(e => e.event)).toEqual(['start', 'save', 'resume', 'submit']);
    await expect(svc.attemptEvents({ schoolId: 'B', attemptId: a.attemptId })).rejects.toMatchObject({ status: 404 });
  });

  it('does not allow a second open attempt, and starts a new one after submission', async () => {
    const { svc, ctx } = await world();
    const a = await svc.startAttempt(ctx);
    expect((await svc.startAttempt(ctx)).attemptId).toBe(a.attemptId);
    await svc.submitAttempt({ ...ctx, attemptId: a.attemptId, answers: {} });
    const b = await svc.startAttempt(ctx);
    expect(b.attemptId).not.toBe(a.attemptId);
    expect(b.resumed).toBe(false);
  });
});

describe('targeted remediation', () => {
  async function finishedWithMistakes() {
    const w = await world({ nQuestions: 4 });
    const a = await w.svc.startAttempt(w.ctx);
    // right on the first two questions in the student's order, wrong on the rest
    const answers = answersFor(w.db, 0, (_, i) => (i < 2 ? 'right' : 'wrong'));
    await w.svc.submitAttempt({ ...w.ctx, attemptId: a.attemptId, answers });
    return { ...w, a, wrongIds: w.db.tables.quiz_sessions[0].questions_json.slice(2).map(x => x.id) };
  }

  it('builds an untimed set from only the missed approved items', async () => {
    const { svc, ctx, wrongIds } = await finishedWithMistakes();
    const r = await svc.startRemediation(ctx);
    expect(r.kind).toBe('remediation');
    expect(r.deadlineAt).toBeNull();
    expect(r.questions.map(x => x.id).sort()).toEqual([...wrongIds].sort());
    expect(JSON.stringify(r)).not.toMatch(/"correct"/);
  });

  it('resumes an open remediation set instead of creating another', async () => {
    const { svc, ctx } = await finishedWithMistakes();
    const r1 = await svc.startRemediation(ctx);
    const r2 = await svc.startRemediation(ctx);
    expect(r2.attemptId).toBe(r1.attemptId);
    expect(r2.resumed).toBe(true);
  });

  it('refuses when there is nothing to revise, or no attempt yet', async () => {
    const fresh = await world();
    await expect(fresh.svc.startRemediation(fresh.ctx)).rejects.toMatchObject({ code: 'NOTHING_TO_REVISE' });
    const a = await fresh.svc.startAttempt(fresh.ctx);
    await fresh.svc.submitAttempt({ ...fresh.ctx, attemptId: a.attemptId, answers: answersFor(fresh.db, 0, () => 'right') });
    await expect(fresh.svc.startRemediation(fresh.ctx)).rejects.toMatchObject({ code: 'NOTHING_TO_REVISE' });
  });

  it('a mistake fixed in remediation is not offered again, and remediation does not change department results', async () => {
    const { svc, db, ctx, student } = await finishedWithMistakes();
    const before = await svc.departmentResults({ schoolId: 'A', departmentId: 'dA' });
    const r = await svc.startRemediation(ctx);
    const sessIdx = db.tables.quiz_sessions.findIndex(s => s.id === r.attemptId);
    const fixed = await svc.submitAttempt({ ...ctx, attemptId: r.attemptId, answers: answersFor(db, sessIdx, () => 'right') });
    expect(fixed.score).toBe(100);
    expect(fixed.kind).toBe('remediation');
    await expect(svc.startRemediation(ctx)).rejects.toMatchObject({ code: 'NOTHING_TO_REVISE' });

    const after = await svc.departmentResults({ schoolId: 'A', departmentId: 'dA' });
    expect(after.summary).toEqual(before.summary);
    expect(after.students.find(s => s.userId === student.userId).attempts).toBe(1);
  });

  it('is limited to banks assigned to the student and to their own school', async () => {
    const { svc, ctx } = await finishedWithMistakes();
    await expect(svc.startRemediation({ ...ctx, departmentId: 'dB', schoolId: 'B' })).rejects.toMatchObject({ code: 'NOT_ASSIGNED' });
  });
});
