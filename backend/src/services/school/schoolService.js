/**
 * School service: membership, teacher-created students (username + PIN),
 * approved question banks, student attempts, and department results.
 *
 * Every query is filtered by school_id. The Supabase service-role client
 * bypasses row-level security, so this scoping (plus tests/school-tenancy
 * cross-tenant cases) is the tenant boundary.
 *
 * Dependencies are injected so tests run against a fake database.
 */
const { randomUUID } = require('node:crypto');
const pinLib = require('./pin');

const MAX_FAILED = 5;
const LOCK_MS = 15 * 60 * 1000;
const STUDENT_EMAIL_DOMAIN = 'students.invalid';
const IMPORT_CONCURRENCY = 8;

class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function createSchoolService({ getDb, getAuthClient, getSecret, now = () => new Date() } = {}) {
  const db = () => getDb();

  async function must(promise, status = 500) {
    const { data, error } = await promise;
    if (error) throw new HttpError(status, error.message || 'Database error');
    return data;
  }

  // ── membership ────────────────────────────────────────────
  async function getMembership(userId) {
    const { data, error } = await db()
      .from('school_members')
      .select('school_id, role, department_id, display_name')
      .eq('user_id', userId)
      .eq('active', true)
      .limit(1);
    if (error || !data || data.length === 0) return null;
    const m = data[0];
    return { schoolId: m.school_id, role: m.role, departmentId: m.department_id || null, displayName: m.display_name || null };
  }

  // ── student sign-in ───────────────────────────────────────
  async function studentLogin({ schoolCode, username, pin }) {
    const generic = new HttpError(401, 'Invalid school code, username or PIN', 'BAD_CREDENTIALS');
    if (!schoolCode || !username || !pin) throw generic;
    const school = (await must(db().from('schools').select('id').eq('code', String(schoolCode).trim().toLowerCase()).limit(1)))[0];
    if (!school) throw generic;
    const cred = (await must(
      db().from('student_credentials').select('*').eq('school_id', school.id).eq('username', String(username).trim().toLowerCase()).limit(1),
    ))[0];
    if (!cred) throw generic;

    const t = now();
    if (cred.locked_until && new Date(cred.locked_until) > t) {
      throw new HttpError(429, 'Too many wrong PINs. Ask your teacher to reset it, or try again later.', 'LOCKED');
    }
    const member = (await must(
      db().from('school_members').select('active').eq('school_id', school.id).eq('user_id', cred.user_id).limit(1),
    ))[0];
    if (!member || member.active === false) throw generic;

    if (!(await pinLib.verifyPinAsync(pin, cred.pin_hash))) {
      const failed = (cred.failed_attempts || 0) + 1;
      const patch = { failed_attempts: failed };
      if (failed >= MAX_FAILED) {
        patch.locked_until = new Date(t.getTime() + LOCK_MS).toISOString();
        patch.failed_attempts = 0;
      }
      await db().from('student_credentials').update(patch).eq('user_id', cred.user_id);
      throw generic;
    }
    if (cred.failed_attempts || cred.locked_until) {
      await db().from('student_credentials').update({ failed_attempts: 0, locked_until: null }).eq('user_id', cred.user_id);
    }

    const client = getAuthClient();
    const { data, error } = await client.auth.signInWithPassword({
      email: `${cred.user_id}@${STUDENT_EMAIL_DOMAIN}`,
      password: pinLib.derivedPassword(cred.user_id, getSecret()),
    });
    if (error || !data?.session) console.warn(`[school] student sign-in failed: ${error?.status || ''} ${error?.code || error?.message || 'no session'}`);
    if (error || !data?.session) throw new HttpError(502, 'Could not start a session. Try again.', 'SESSION_FAILED');
    return {
      session: { access_token: data.session.access_token, refresh_token: data.session.refresh_token },
      mustChangePin: !!cred.pin_must_change,
    };
  }

  // ── roster ────────────────────────────────────────────────
  async function createStudent({ schoolId, departmentId = null, displayName, createdBy, takenUsernames }) {
    if (!displayName || !String(displayName).trim()) throw new HttpError(400, 'Name is required');
    if (departmentId) await assertDepartment(schoolId, departmentId);
    const taken = takenUsernames || new Set(await listUsernames(schoolId));
    const username = pinLib.makeUsername(displayName, taken);
    const pin = pinLib.generatePin();
    const userId = randomUUID();

    const created = await db().auth.admin.createUser({
      id: userId,
      email: `${userId}@${STUDENT_EMAIL_DOMAIN}`,
      password: pinLib.derivedPassword(userId, getSecret()),
      email_confirm: true,
      user_metadata: { school_student: true },
    });
    if (created.error) throw new HttpError(502, `Could not create account: ${created.error.message}`);
    const uid = created.data?.user?.id || userId;

    try {
      await must(db().from('student_credentials').insert({
        user_id: uid, school_id: schoolId, username, pin_hash: await pinLib.hashPinAsync(pin), pin_must_change: true, created_by: createdBy || null,
      }));
      await must(db().from('school_members').insert({
        school_id: schoolId, user_id: uid, role: 'student', department_id: departmentId, display_name: String(displayName).trim(), active: true,
      }));
    } catch (err) {
      await db().auth.admin.deleteUser(uid).catch(() => {});
      throw err;
    }
    return { userId: uid, username, pin, displayName: String(displayName).trim(), departmentId };
  }

  async function importRoster({ schoolId, createdBy, entries, departmentId = null, dryRun = true }) {
    const departments = await must(db().from('departments').select('id, name').eq('school_id', schoolId));
    const byName = new Map(departments.map(d => [String(d.name).toLowerCase(), d.id]));
    const taken = new Set(await listUsernames(schoolId));
    const plan = entries.map(e => {
      const deptId = e.group ? byName.get(String(e.group).toLowerCase()) || null : departmentId;
      return { name: e.name, group: e.group, departmentId: deptId, unknownGroup: !!e.group && !deptId };
    });
    if (dryRun) {
      return { dryRun: true, count: plan.length, preview: plan.slice(0, 50), unknownGroups: [...new Set(plan.filter(p => p.unknownGroup).map(p => p.group))] };
    }
    // Serial creation took over a minute for 100 students on staging (auth hashing dominates),
    // so run a few at a time. Username allocation is synchronous inside createStudent, so the
    // shared `taken` set stays consistent. Stop handing out work after the first failure.
    const results = new Array(plan.length);
    let next = 0;
    let failure = null;
    const worker = async () => {
      while (!failure && next < plan.length) {
        const i = next++;
        const p = plan[i];
        try {
          results[i] = await createStudent({ schoolId, departmentId: p.departmentId || departmentId, displayName: p.name, createdBy, takenUsernames: taken });
        } catch (err) { failure = failure || err; }
      }
    };
    await Promise.all(Array.from({ length: Math.min(IMPORT_CONCURRENCY, plan.length) }, worker));
    if (failure) throw failure;
    return { dryRun: false, count: results.length, students: results };
  }

  async function resetPin({ schoolId, userId }) {
    const cred = (await must(db().from('student_credentials').select('user_id').eq('school_id', schoolId).eq('user_id', userId).limit(1)))[0];
    if (!cred) throw new HttpError(404, 'Student not found');
    const pin = pinLib.generatePin();
    await must(db().from('student_credentials').update({
      pin_hash: await pinLib.hashPinAsync(pin), pin_must_change: true, failed_attempts: 0, locked_until: null,
    }).eq('school_id', schoolId).eq('user_id', userId));
    return { pin };
  }

  async function listStudents({ schoolId, departmentId = null }) {
    let q = db().from('school_members').select('user_id, display_name, department_id, active').eq('school_id', schoolId).eq('role', 'student');
    if (departmentId) q = q.eq('department_id', departmentId);
    const members = await must(q);
    const creds = await must(db().from('student_credentials').select('user_id, username, locked_until').eq('school_id', schoolId));
    const byUser = new Map(creds.map(c => [c.user_id, c]));
    return members.map(m => ({
      userId: m.user_id, name: m.display_name, departmentId: m.department_id, active: m.active,
      username: byUser.get(m.user_id)?.username || null,
      locked: !!(byUser.get(m.user_id)?.locked_until && new Date(byUser.get(m.user_id).locked_until) > now()),
    }));
  }

  async function setStudentActive({ schoolId, userId, active }) {
    const rows = await must(db().from('school_members').update({ active: !!active }).eq('school_id', schoolId).eq('user_id', userId).eq('role', 'student').select('user_id'));
    if (!rows || rows.length === 0) throw new HttpError(404, 'Student not found');
    return { userId, active: !!active };
  }

  async function listUsernames(schoolId) {
    const rows = await must(db().from('student_credentials').select('username').eq('school_id', schoolId));
    return rows.map(r => r.username);
  }

  async function assertDepartment(schoolId, departmentId) {
    const d = (await must(db().from('departments').select('id').eq('school_id', schoolId).eq('id', departmentId).limit(1)))[0];
    if (!d) throw new HttpError(404, 'Department not found');
  }

  async function createDepartment({ schoolId, name, subject = null }) {
    if (!name || !String(name).trim()) throw new HttpError(400, 'Name is required');
    return (await must(db().from('departments').insert({ school_id: schoolId, name: String(name).trim(), subject }).select('*')))[0];
  }

  async function listDepartments({ schoolId }) {
    return must(db().from('departments').select('*').eq('school_id', schoolId));
  }

  // ── question banks ────────────────────────────────────────
  async function getBank(schoolId, bankId) {
    const bank = (await must(db().from('question_banks').select('*').eq('school_id', schoolId).eq('id', bankId).limit(1)))[0];
    if (!bank) throw new HttpError(404, 'Bank not found');
    return bank;
  }

  async function createBank({ schoolId, departmentId = null, title, subject = null, provenance = null, createdBy }) {
    if (!title || !String(title).trim()) throw new HttpError(400, 'Title is required');
    if (departmentId) await assertDepartment(schoolId, departmentId);
    return (await must(db().from('question_banks').insert({
      school_id: schoolId, department_id: departmentId, title: String(title).trim(), subject,
      source_provenance: provenance, created_by: createdBy || null, status: 'draft', version: 1,
    }).select('*')))[0];
  }

  async function listBanks({ schoolId, status = null }) {
    let q = db().from('question_banks').select('*').eq('school_id', schoolId);
    if (status) q = q.eq('status', status);
    return must(q);
  }

  async function getBankWithItems(schoolId, bankId) {
    const bank = await getBank(schoolId, bankId);
    const items = await must(db().from('question_bank_items').select('*').eq('school_id', schoolId).eq('bank_id', bankId).order('position', { ascending: true }));
    return { bank, items };
  }

  function validateQuestion(q) {
    if (!q || typeof q.question !== 'string' || !q.question.trim()) return 'Question text is required';
    if (q.correct === undefined || q.correct === null || String(q.correct).trim() === '') return 'A correct answer is required';
    if (Array.isArray(q.options) && q.options.length > 0 && !q.options.map(String).includes(String(q.correct)) && !/^[A-D]$/i.test(String(q.correct))) {
      return 'Correct answer must be one of the options';
    }
    return null;
  }

  async function addItems({ schoolId, bankId, items }) {
    const bank = await getBank(schoolId, bankId);
    if (bank.status === 'approved' || bank.status === 'retired') {
      throw new HttpError(409, 'Approved banks are read-only. Create a new version by retiring and copying it.', 'BANK_LOCKED');
    }
    if (!Array.isArray(items) || items.length === 0) throw new HttpError(400, 'No items given');
    items.forEach((it, i) => {
      const msg = validateQuestion(it.question || it);
      if (msg) throw new HttpError(400, `Item ${i + 1}: ${msg}`);
    });
    const existing = await must(db().from('question_bank_items').select('position').eq('school_id', schoolId).eq('bank_id', bankId));
    let pos = existing.reduce((m, r) => Math.max(m, r.position || 0), 0);
    const rows = items.map(it => {
      const q = it.question || it;
      pos += 1;
      return { bank_id: bankId, school_id: schoolId, question: q, ao_tag: it.aoTag || null, topic: q.topic || it.topic || null, position: pos, flagged_verbatim: !!it.flaggedVerbatim };
    });
    await must(db().from('question_bank_items').insert(rows));
    if (bank.status === 'in_review') await must(db().from('question_banks').update({ status: 'draft' }).eq('school_id', schoolId).eq('id', bankId));
    return { added: rows.length };
  }

  async function flagItem({ schoolId, itemId, flagged }) {
    const rows = await must(db().from('question_bank_items').update({ flagged_verbatim: !!flagged }).eq('school_id', schoolId).eq('id', itemId).select('id'));
    if (!rows || rows.length === 0) throw new HttpError(404, 'Item not found');
    return { itemId, flagged: !!flagged };
  }

  async function deleteItem({ schoolId, itemId }) {
    const item = (await must(db().from('question_bank_items').select('bank_id').eq('school_id', schoolId).eq('id', itemId).limit(1)))[0];
    if (!item) throw new HttpError(404, 'Item not found');
    const bank = await getBank(schoolId, item.bank_id);
    if (bank.status === 'approved' || bank.status === 'retired') throw new HttpError(409, 'Approved banks are read-only', 'BANK_LOCKED');
    await must(db().from('question_bank_items').delete().eq('school_id', schoolId).eq('id', itemId));
    return { deleted: itemId };
  }

  async function submitForReview({ schoolId, bankId }) {
    const { bank, items } = await getBankWithItems(schoolId, bankId);
    if (bank.status !== 'draft') throw new HttpError(409, `Bank is ${bank.status}, not draft`);
    if (items.length === 0) throw new HttpError(409, 'Add at least one question first');
    await must(db().from('question_banks').update({ status: 'in_review' }).eq('school_id', schoolId).eq('id', bankId));
    return { bankId, status: 'in_review' };
  }

  async function approveBank({ schoolId, bankId, approverId, attestOriginal }) {
    const { bank, items } = await getBankWithItems(schoolId, bankId);
    if (bank.status !== 'in_review') throw new HttpError(409, 'Only banks in review can be approved', 'NOT_IN_REVIEW');
    if (attestOriginal !== true) throw new HttpError(400, 'Teacher must attest the questions are original (no verbatim exam-board content)', 'ATTESTATION_REQUIRED');
    if (items.some(i => i.flagged_verbatim)) throw new HttpError(409, 'Remove or rewrite questions flagged as verbatim first', 'VERBATIM_FLAGGED');
    if (!bank.source_provenance || !String(bank.source_provenance).trim()) throw new HttpError(409, 'Add the source/provenance of this bank first', 'PROVENANCE_REQUIRED');
    const patch = { status: 'approved', approved_by: approverId, approved_at: now().toISOString(), original_content_attested: true, version: bank.version || 1 };
    await must(db().from('question_banks').update(patch).eq('school_id', schoolId).eq('id', bankId));
    return { bankId, status: 'approved', version: patch.version, approvedBy: approverId };
  }

  async function retireBank({ schoolId, bankId }) {
    await getBank(schoolId, bankId);
    await must(db().from('question_banks').update({ status: 'retired' }).eq('school_id', schoolId).eq('id', bankId));
    await must(db().from('bank_assignments').delete().eq('school_id', schoolId).eq('bank_id', bankId));
    return { bankId, status: 'retired' };
  }

  async function assignBank({ schoolId, bankId, departmentId }) {
    const bank = await getBank(schoolId, bankId);
    if (bank.status !== 'approved') throw new HttpError(409, 'Only approved banks can be assigned', 'NOT_APPROVED');
    await assertDepartment(schoolId, departmentId);
    await must(db().from('bank_assignments').upsert({ bank_id: bankId, school_id: schoolId, department_id: departmentId }, { onConflict: 'bank_id,department_id' }));
    return { bankId, departmentId };
  }

  // ── student side ──────────────────────────────────────────
  async function listAssignments({ schoolId, departmentId }) {
    if (!departmentId) return [];
    const assigns = await must(db().from('bank_assignments').select('bank_id').eq('school_id', schoolId).eq('department_id', departmentId));
    if (assigns.length === 0) return [];
    const ids = assigns.map(a => a.bank_id);
    const banks = await must(db().from('question_banks').select('id, title, subject, version, status, time_limit_minutes').eq('school_id', schoolId).eq('status', 'approved').in('id', ids));
    return banks.map(b => ({ id: b.id, title: b.title, subject: b.subject, version: b.version, timeLimitMinutes: b.time_limit_minutes || null }));
  }

  function publicQuestion(q, id) {
    return { id, question: q.question, type: q.type || (Array.isArray(q.options) && q.options.length ? 'mcq' : 'short'), options: q.options || null, topic: q.topic || null };
  }

  async function logEvent(schoolId, userId, attemptId, event, meta = null) {
    try {
      await db().from('attempt_events').insert({ attempt_id: attemptId, school_id: schoolId, user_id: userId, event, meta });
    } catch { /* the log must never break an attempt */ }
  }

  const GRACE_MS = 30_000;
  const MAX_ANSWER_CHARS = 2000;

  /** Server clock view of an attempt: the browser never decides how much time is left. */
  function timing(sess) {
    const t = now();
    const deadline = sess.deadline_at ? new Date(sess.deadline_at) : null;
    return {
      serverNow: t.toISOString(),
      deadlineAt: deadline ? deadline.toISOString() : null,
      remainingSeconds: deadline ? Math.max(0, Math.round((deadline - t) / 1000)) : null,
    };
  }

  function attemptView(sess, resumed) {
    return {
      attemptId: sess.id,
      resumed,
      kind: sess.kind || 'assignment',
      questions: (sess.questions_json || []).map(q => publicQuestion(q, q.id)),
      answers: sess.draft_answers || {},
      ...timing(sess),
    };
  }

  function shuffled(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  async function findOpenAttempt({ schoolId, userId, bankId, kind }) {
    const open = await must(db().from('quiz_sessions').select('*').eq('school_id', schoolId).eq('user_id', userId).eq('bank_id', bankId).eq('kind', kind).is('submitted_at', null));
    for (const s of open) {
      const done = await must(db().from('quiz_results').select('id').eq('quiz_session_id', s.id).limit(1));
      if (done.length === 0) return s;
    }
    return null;
  }

  async function createSession({ schoolId, userId, bankId, kind, items, limitMinutes }) {
    const questions = shuffled(items).map(it => ({ ...it.question, id: it.id, topic: it.topic || it.question.topic || null }));
    const started = now();
    const row = {
      id: randomUUID(), document_id: null, difficulty: 'medium', num_questions: questions.length, questions_json: questions,
      is_exam: kind === 'assignment', time_limit_seconds: limitMinutes ? limitMinutes * 60 : null,
      user_id: userId, school_id: schoolId, bank_id: bankId, kind, started_at: started.toISOString(),
      deadline_at: limitMinutes ? new Date(started.getTime() + limitMinutes * 60_000).toISOString() : null,
      draft_answers: {}, last_saved_at: null, submitted_at: null, late: false,
    };
    const { error } = await db().from('quiz_sessions').insert(row);
    if (error) {
      // A concurrent request already opened one (partial unique index): resume that instead.
      if (error.code === '23505') {
        const existing = await findOpenAttempt({ schoolId, userId, bankId, kind });
        if (existing) return { sess: existing, resumed: true };
      }
      throw new HttpError(500, error.message || 'Database error');
    }
    return { sess: row, resumed: false };
  }

  async function startAttempt({ schoolId, departmentId, userId, bankId }) {
    const assigned = (await listAssignments({ schoolId, departmentId })).find(b => b.id === bankId);
    if (!assigned) throw new HttpError(403, 'This bank is not assigned to you', 'NOT_ASSIGNED');

    // One active attempt: resume the unsubmitted one if there is one.
    const open = await findOpenAttempt({ schoolId, userId, bankId, kind: 'assignment' });
    if (open) {
      await logEvent(schoolId, userId, open.id, 'resume');
      return attemptView(open, true);
    }

    const items = await must(db().from('question_bank_items').select('id, question, topic').eq('school_id', schoolId).eq('bank_id', bankId).order('position', { ascending: true }));
    if (items.length === 0) throw new HttpError(409, 'This bank has no questions');
    const { sess, resumed } = await createSession({ schoolId, userId, bankId, kind: 'assignment', items, limitMinutes: assigned.timeLimitMinutes });
    await logEvent(schoolId, userId, sess.id, resumed ? 'resume' : 'start', { questions: (sess.questions_json || []).length });
    return attemptView(sess, resumed);
  }

  /** Server-side autosave. Merges by question id; unknown ids and oversized values are dropped. */
  async function saveProgress({ schoolId, userId, attemptId, answers }) {
    const sess = (await must(db().from('quiz_sessions').select('*').eq('school_id', schoolId).eq('user_id', userId).eq('id', attemptId).limit(1)))[0];
    if (!sess) throw new HttpError(404, 'Attempt not found');
    const done = await must(db().from('quiz_results').select('id').eq('quiz_session_id', attemptId).limit(1));
    if (done.length > 0 || sess.submitted_at) throw new HttpError(409, 'This attempt was already submitted', 'ALREADY_SUBMITTED');
    if (sess.deadline_at && now() > new Date(new Date(sess.deadline_at).getTime() + GRACE_MS)) {
      throw new HttpError(409, 'Time is up for this attempt. Submit what you have.', 'EXPIRED');
    }
    const valid = new Set((sess.questions_json || []).map(q => q.id));
    const merged = { ...(sess.draft_answers || {}) };
    let accepted = 0;
    for (const [id, v] of Object.entries(answers && typeof answers === 'object' ? answers : {})) {
      if (!valid.has(id) || v === null || v === undefined) continue;
      merged[id] = String(v).slice(0, MAX_ANSWER_CHARS);
      accepted++;
    }
    const saves = (sess.save_count || 0) + 1;
    await must(db().from('quiz_sessions').update({ draft_answers: merged, last_saved_at: now().toISOString(), save_count: saves }).eq('school_id', schoolId).eq('id', attemptId));
    if (saves === 1 || saves % 10 === 0) await logEvent(schoolId, userId, attemptId, 'save', { saves, answered: Object.keys(merged).length });
    return { saved: accepted, answered: Object.keys(merged).length, ...timing(sess) };
  }

  /** Server-side grading. Saved answers are merged with the submitted ones (submitted wins), so a dropped final request never loses work. */
  async function submitAttempt({ schoolId, userId, attemptId, answers, timeSpentSeconds = null }) {
    const sess = (await must(db().from('quiz_sessions').select('*').eq('school_id', schoolId).eq('user_id', userId).eq('id', attemptId).limit(1)))[0];
    if (!sess) throw new HttpError(404, 'Attempt not found');
    const done = await must(db().from('quiz_results').select('id').eq('quiz_session_id', attemptId).limit(1));
    if (done.length > 0 || sess.submitted_at) throw new HttpError(409, 'This attempt was already submitted', 'ALREADY_SUBMITTED');

    const questions = sess.questions_json || [];
    const given = { ...(sess.draft_answers || {}), ...(answers && typeof answers === 'object' ? answers : {}) };
    const late = !!(sess.deadline_at && now() > new Date(new Date(sess.deadline_at).getTime() + GRACE_MS));
    let correct = 0;
    const results = questions.map(q => {
      const ua = given[q.id];
      const ok = ua !== undefined && ua !== null && String(ua).toLowerCase().trim() === String(q.correct).toLowerCase().trim();
      if (ok) correct++;
      return { questionId: q.id, question: q.question, userAnswer: ua ?? null, correctAnswer: q.correct, isCorrect: ok, explanation: q.explanation || null, topic: q.topic || null };
    });
    const total = questions.length;
    const score = total ? Math.round((correct / total) * 100) : 0;
    const resultId = randomUUID();
    await must(db().from('quiz_results').insert({
      id: resultId, quiz_session_id: attemptId, score, correct_count: correct, total_count: total, results_json: results, time_spent_seconds: timeSpentSeconds,
    }));
    await db().from('quiz_sessions').update({ submitted_at: now().toISOString(), late }).eq('school_id', schoolId).eq('id', attemptId);
    await logEvent(schoolId, userId, attemptId, late ? 'late_submit' : 'submit', { score });
    const tp = results.filter(r => r.topic).map(r => ({ topic: r.topic, source_mode: 'quiz', source_id: resultId, score: r.isCorrect ? 1 : 0, user_id: userId }));
    if (tp.length) await db().from('topic_performance').insert(tp);
    return { resultId, attemptId, score, correct, total, results, late, kind: sess.kind || 'assignment' };
  }

  /**
   * Targeted remediation: a fresh, untimed set built only from the approved items
   * this student last got wrong in this bank. No AI generation, so nothing new
   * reaches a student without a teacher's approval.
   */
  async function startRemediation({ schoolId, departmentId, userId, bankId }) {
    const assigned = (await listAssignments({ schoolId, departmentId })).find(b => b.id === bankId);
    if (!assigned) throw new HttpError(403, 'This bank is not assigned to you', 'NOT_ASSIGNED');

    const open = await findOpenAttempt({ schoolId, userId, bankId, kind: 'remediation' });
    if (open) {
      await logEvent(schoolId, userId, open.id, 'resume');
      return attemptView(open, true);
    }

    const sessions = (await must(db().from('quiz_sessions').select('id, started_at').eq('school_id', schoolId).eq('user_id', userId).eq('bank_id', bankId)))
      .sort((a, b) => String(a.started_at).localeCompare(String(b.started_at)));
    if (sessions.length === 0) throw new HttpError(409, 'Finish the assignment first', 'NOTHING_TO_REVISE');
    const results = await must(db().from('quiz_results').select('quiz_session_id, results_json').in('quiz_session_id', sessions.map(s => s.id)));
    const byId = new Map(results.map(r => [r.quiz_session_id, r]));
    const latest = new Map(); // questionId -> isCorrect in the most recent graded attempt
    for (const s of sessions) {
      for (const r of (byId.get(s.id)?.results_json || [])) latest.set(r.questionId, r.isCorrect);
    }
    const missed = [...latest.entries()].filter(([, ok]) => !ok).map(([id]) => id);
    if (missed.length === 0) throw new HttpError(409, 'No mistakes to practise. Well done.', 'NOTHING_TO_REVISE');

    const items = await must(db().from('question_bank_items').select('id, question, topic').eq('school_id', schoolId).eq('bank_id', bankId).in('id', missed));
    if (items.length === 0) throw new HttpError(409, 'No mistakes to practise', 'NOTHING_TO_REVISE');
    const { sess, resumed } = await createSession({ schoolId, userId, bankId, kind: 'remediation', items, limitMinutes: null });
    await logEvent(schoolId, userId, sess.id, resumed ? 'resume' : 'start', { remediation: true, questions: items.length });
    return attemptView(sess, resumed);
  }

  async function attemptEvents({ schoolId, attemptId }) {
    const sess = (await must(db().from('quiz_sessions').select('id, user_id, bank_id, kind, started_at, submitted_at, late').eq('school_id', schoolId).eq('id', attemptId).limit(1)))[0];
    if (!sess) throw new HttpError(404, 'Attempt not found');
    const events = await must(db().from('attempt_events').select('event, at, meta').eq('school_id', schoolId).eq('attempt_id', attemptId).order('at', { ascending: true }));
    return { attempt: sess, events };
  }

  async function updateBank({ schoolId, bankId, timeLimitMinutes }) {
    const bank = await getBank(schoolId, bankId);
    if (bank.status === 'approved' || bank.status === 'retired') throw new HttpError(409, 'Approved banks are read-only', 'BANK_LOCKED');
    let v = null;
    if (timeLimitMinutes !== null && timeLimitMinutes !== undefined && timeLimitMinutes !== '') {
      v = Number(timeLimitMinutes);
      if (!Number.isInteger(v) || v < 1 || v > 300) throw new HttpError(400, 'Time limit must be a whole number of minutes between 1 and 300');
    }
    await must(db().from('question_banks').update({ time_limit_minutes: v }).eq('school_id', schoolId).eq('id', bankId));
    return { bankId, timeLimitMinutes: v };
  }

  // ── department results ────────────────────────────────────
  async function departmentResults({ schoolId, departmentId, bankId = null }) {
    await assertDepartment(schoolId, departmentId);
    const students = await listStudents({ schoolId, departmentId });
    const ids = students.map(s => s.userId);
    if (ids.length === 0) return { students: [], topics: [], interventions: [], summary: { students: 0, attempted: 0, average: null } };

    // Remediation practice is excluded so it cannot inflate or distort the teacher's numbers.
    let sq = db().from('quiz_sessions').select('id, user_id, bank_id').eq('school_id', schoolId).eq('kind', 'assignment').in('user_id', ids);
    if (bankId) sq = sq.eq('bank_id', bankId);
    const sessions = (await must(sq)).filter(s => s.bank_id);
    const sessIds = sessions.map(s => s.id);
    const results = sessIds.length ? await must(db().from('quiz_results').select('quiz_session_id, score, results_json').in('quiz_session_id', sessIds)) : [];
    const sessUser = new Map(sessions.map(s => [s.id, s.user_id]));

    const perStudent = new Map(ids.map(id => [id, { scores: [] }]));
    const topics = new Map();
    for (const r of results) {
      const uid = sessUser.get(r.quiz_session_id);
      if (!perStudent.has(uid)) continue;
      perStudent.get(uid).scores.push(r.score);
      for (const q of r.results_json || []) {
        if (!q.topic) continue;
        const t = topics.get(q.topic) || { topic: q.topic, right: 0, total: 0 };
        t.total += 1;
        if (q.isCorrect) t.right += 1;
        topics.set(q.topic, t);
      }
    }
    const rows = students.map(s => {
      const sc = perStudent.get(s.userId).scores;
      const avg = sc.length ? Math.round(sc.reduce((a, b) => a + b, 0) / sc.length) : null;
      return { userId: s.userId, name: s.name, attempts: sc.length, average: avg, latest: sc.length ? sc[sc.length - 1] : null };
    });
    const topicRows = [...topics.values()].map(t => ({ ...t, mastery: Math.round((t.right / t.total) * 100) })).sort((a, b) => a.mastery - b.mastery);
    const attempted = rows.filter(r => r.attempts > 0);
    const interventions = rows
      .filter(r => r.attempts === 0 || (r.average !== null && r.average < 50))
      .map(r => ({ userId: r.userId, name: r.name, reason: r.attempts === 0 ? 'No attempt yet' : `Average ${r.average}% (below 50%)` }));
    return {
      students: rows,
      topics: topicRows,
      interventions,
      summary: {
        students: rows.length,
        attempted: attempted.length,
        average: attempted.length ? Math.round(attempted.reduce((a, r) => a + r.average, 0) / attempted.length) : null,
      },
    };
  }

  // ── consent ───────────────────────────────────────────────
  async function recordConsent({ schoolId, userId = null, kind, textVersion, acceptedBy }) {
    if (!kind || !textVersion) throw new HttpError(400, 'kind and textVersion are required');
    await must(db().from('consent_log').insert({ school_id: schoolId, user_id: userId, kind, text_version: textVersion, accepted_by: acceptedBy || null }));
    return { recorded: true };
  }

  async function listConsent({ schoolId }) {
    return must(db().from('consent_log').select('*').eq('school_id', schoolId));
  }

  return {
    getMembership, studentLogin,
    createStudent, importRoster, resetPin, listStudents, setStudentActive,
    createDepartment, listDepartments,
    createBank, listBanks, getBankWithItems, addItems, flagItem, deleteItem, submitForReview, approveBank, retireBank, assignBank,
    listAssignments, startAttempt, saveProgress, submitAttempt, startRemediation, attemptEvents, updateBank, departmentResults,
    recordConsent, listConsent,
  };
}

let defaultService = null;
function getSchoolService() {
  if (!defaultService) {
    const { createClient } = require('@supabase/supabase-js');
    const config = require('../../config/env');
    defaultService = createSchoolService({
      getDb: () => require('../../config/database'),
      getAuthClient: () => createClient(config.supabaseUrl, config.supabaseServiceKey, { auth: { autoRefreshToken: false, persistSession: false } }),
      getSecret: () => config.studentAuthSecret,
    });
  }
  return defaultService;
}

module.exports = { createSchoolService, getSchoolService, HttpError };
