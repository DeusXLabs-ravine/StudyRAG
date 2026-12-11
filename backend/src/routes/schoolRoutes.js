/**
 * Student-facing school API: assigned (approved) banks, attempts graded on the
 * server, and the public username + PIN sign-in.
 */
const express = require('express');
const rateLimit = require('express-rate-limit');
const { getSchoolService } = require('../services/school/schoolService');
const { requireSchoolRole } = require('../middleware/schoolAuth');

const h = fn => async (req, res, next) => {
  try {
    res.json(await fn(req, res));
  } catch (err) {
    if (err && err.status) return res.status(err.status).json({ error: { message: err.message, code: err.code } });
    next(err);
  }
};

// Public: mounted before requireAuth. The per-account lockout in the service is
// the real brute-force defence; this only caps raw request volume per IP, set
// high enough for a class signing in together behind one school connection.
const loginRouter = express.Router();
loginRouter.post(
  '/',
  rateLimit({
    windowMs: 15 * 60_000,
    // 120 per IP blocked a 300-student year group signing in together behind one school
    // connection (staging load test: 181 of 300 got 429). The per-account lockout is the
    // brute-force defence, so this stays a coarse volume cap. Override with STUDENT_LOGIN_IP_MAX.
    max: Number(process.env.STUDENT_LOGIN_IP_MAX) || 3000,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: { message: 'Too many sign-in attempts. Try again in a few minutes.', code: 'RATE_LIMITED' } },
  }),
  h(req => getSchoolService().studentLogin({
    schoolCode: req.body?.schoolCode, username: req.body?.username, pin: req.body?.pin,
  })),
);

// Authenticated students.
const studentRouter = express.Router();
studentRouter.use(requireSchoolRole('student'));
studentRouter.get('/assignments', h(req => getSchoolService().listAssignments({ schoolId: req.user.schoolId, departmentId: req.user.departmentId })));
studentRouter.post('/banks/:id/start', h(req => getSchoolService().startAttempt({
  schoolId: req.user.schoolId, departmentId: req.user.departmentId, userId: req.user.id, bankId: req.params.id,
})));
studentRouter.post('/attempts/:id/save', h(req => getSchoolService().saveProgress({
  schoolId: req.user.schoolId, userId: req.user.id, attemptId: req.params.id, answers: req.body?.answers,
})));
studentRouter.post('/banks/:id/remediate', h(req => getSchoolService().startRemediation({
  schoolId: req.user.schoolId, departmentId: req.user.departmentId, userId: req.user.id, bankId: req.params.id,
})));
studentRouter.post('/attempts/:id/submit', h(req => getSchoolService().submitAttempt({
  schoolId: req.user.schoolId, userId: req.user.id, attemptId: req.params.id, answers: req.body?.answers, timeSpentSeconds: req.body?.timeSpentSeconds ?? null,
})));

module.exports = { loginRouter, studentRouter };
