/**
 * Teacher / school-admin API. Every handler takes its school from the verified
 * session (req.user.schoolId), never from the request body or URL, so a teacher
 * cannot address another school's data. Ids from the URL are always re-checked
 * against that school inside the service.
 */
const express = require('express');
const { getSchoolService } = require('../services/school/schoolService');
const { parseRoster } = require('../services/school/pin');
const { requireSchoolRole } = require('../middleware/schoolAuth');

const router = express.Router();
router.use(requireSchoolRole('teacher', 'school_admin'));

const svc = () => getSchoolService();
const school = req => req.user.schoolId;

const h = fn => async (req, res, next) => {
  try {
    res.json(await fn(req, res));
  } catch (err) {
    if (err && err.status) return res.status(err.status).json({ error: { message: err.message, code: err.code } });
    next(err);
  }
};

// ── departments ──
router.get('/departments', h(req => svc().listDepartments({ schoolId: school(req) })));
router.post('/departments', requireSchoolRole('school_admin'), h(req =>
  svc().createDepartment({ schoolId: school(req), name: req.body?.name, subject: req.body?.subject })));

// ── roster ──
router.get('/students', h(req => svc().listStudents({ schoolId: school(req), departmentId: req.query.departmentId || null })));
router.post('/students', h(req => svc().createStudent({
  schoolId: school(req), departmentId: req.body?.departmentId || null, displayName: req.body?.name, createdBy: req.user.id,
})));
router.post('/students/import', h(async req => {
  const { entries, errors } = parseRoster(req.body?.csv);
  if (errors.length) {
    const e = new Error(errors.join('; '));
    e.status = 400; e.code = 'BAD_ROSTER';
    throw e;
  }
  const dryRun = req.query.dryRun !== '0' && req.body?.dryRun !== false;
  return svc().importRoster({ schoolId: school(req), createdBy: req.user.id, entries, departmentId: req.body?.departmentId || null, dryRun });
}));
router.post('/students/:id/reset-pin', h(req => svc().resetPin({ schoolId: school(req), userId: req.params.id })));
router.patch('/students/:id', h(req => svc().setStudentActive({ schoolId: school(req), userId: req.params.id, active: req.body?.active !== false })));

// ── question banks ──
router.get('/banks', h(req => svc().listBanks({ schoolId: school(req), status: req.query.status || null })));
router.post('/banks', h(req => svc().createBank({
  schoolId: school(req), departmentId: req.body?.departmentId || null, title: req.body?.title, subject: req.body?.subject,
  provenance: req.body?.provenance, createdBy: req.user.id,
})));
router.get('/banks/:id', h(req => svc().getBankWithItems(school(req), req.params.id)));
router.patch('/banks/:id', h(req => svc().updateBank({ schoolId: school(req), bankId: req.params.id, timeLimitMinutes: req.body?.timeLimitMinutes })));
router.get('/attempts/:id/events', h(req => svc().attemptEvents({ schoolId: school(req), attemptId: req.params.id })));
router.post('/banks/:id/items', h(req => svc().addItems({ schoolId: school(req), bankId: req.params.id, items: req.body?.items })));
router.patch('/items/:id/flag', h(req => svc().flagItem({ schoolId: school(req), itemId: req.params.id, flagged: req.body?.flagged !== false })));
router.delete('/items/:id', h(req => svc().deleteItem({ schoolId: school(req), itemId: req.params.id })));
router.post('/banks/:id/submit-review', h(req => svc().submitForReview({ schoolId: school(req), bankId: req.params.id })));
router.post('/banks/:id/approve', h(req => svc().approveBank({
  schoolId: school(req), bankId: req.params.id, approverId: req.user.id, attestOriginal: req.body?.attestOriginal === true,
})));
router.post('/banks/:id/retire', h(req => svc().retireBank({ schoolId: school(req), bankId: req.params.id })));
router.post('/banks/:id/assign', h(req => svc().assignBank({ schoolId: school(req), bankId: req.params.id, departmentId: req.body?.departmentId })));

// ── results ──
router.get('/departments/:id/results', h(req => svc().departmentResults({ schoolId: school(req), departmentId: req.params.id, bankId: req.query.bankId || null })));

// ── consent / DPA log ──
router.get('/consent', h(req => svc().listConsent({ schoolId: school(req) })));
router.post('/consent', requireSchoolRole('school_admin'), h(req => svc().recordConsent({
  schoolId: school(req), kind: req.body?.kind, textVersion: req.body?.textVersion, acceptedBy: req.user.id,
})));

module.exports = router;
