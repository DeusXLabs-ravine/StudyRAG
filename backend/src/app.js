const express = require('express');
const cors = require('cors');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const path = require('path');
const { allowedOrigins } = require('./config/env');
const errorHandler = require('./middleware/errorHandler');
const { requireAuth } = require('./middleware/auth');
const { useUsageFeature } = require('./middleware/tierAuth');
const { denyRoles, enforceSchoolBudget } = require('./middleware/schoolAuth');
const { getAllCacheStats } = require('./config/cache');

const authRoutes = require('./routes/authRoutes');
const documentRoutes = require('./routes/documentRoutes');
const moduleRoutes = require('./routes/moduleRoutes');
const chatRoutes = require('./routes/chatRoutes');
const quizRoutes = require('./routes/quizRoutes');
const flashcardRoutes = require('./routes/flashcardRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');
const examRoutes = require('./routes/examRoutes');
const courseRoutes = require('./routes/courseRoutes');
const ocrRoutes = require('./routes/ocrRoutes');
const teacherRoutes = require('./routes/teacherRoutes');
const { loginRouter: studentLoginRoutes, studentRouter: schoolStudentRoutes } = require('./routes/schoolRoutes');

const app = express();

// ─── Performance Middleware ───────────────────────────────────

app.use(compression({
  level: 6,
  threshold: 1024,
  filter: (req, res) => {
    if (req.headers['x-no-compression']) return false;
    // Never compress SSE streams — compression buffers output, breaking streaming
    if (
      req.path === '/api/chat/stream' ||
      req.path === '/chat/stream' ||
      req.path.endsWith('/tutor/stream')
    ) return false;
    return compression.filter(req, res);
  },
}));

app.use((req, res, next) => {
  if (req.path.startsWith('/api/documents') && (req.method === 'POST' || req.method === 'PUT')) {
    res.setTimeout(600000);
  } else {
    res.setTimeout(120000);
  }
  next();
});

// ─── CORS ─────────────────────────────────────────────────────

app.use(cors({
  origin: allowedOrigins,
  credentials: true,
}));

// Keep TCP connections alive to eliminate per-request TLS/TCP setup overhead
app.use((_req, res, next) => {
  res.set('Connection', 'keep-alive');
  res.set('Keep-Alive', 'timeout=60');
  next();
});

app.set('trust proxy', 1);

app.use(express.json({
  limit: '200mb',
  verify: (req, _res, buf) => { req.rawBody = buf.toString('utf8'); },
}));
app.use(express.urlencoded({ extended: true }));

// ─── Rate Limiting ────────────────────────────────────────────

// Global limits live in middleware/rateLimits.js: per signed-in user plus a high
// per-IP backstop, because a whole school shares one address.
const { ipBackstop, principalLimiter } = require('./middleware/rateLimits');

const generationLimiter = rateLimit({
  windowMs: 60_000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { message: "Lots of people are studying right now! Please wait a moment and try again." } },
});

app.use('/api', ipBackstop, principalLimiter);

// ─── Health & Monitoring ──────────────────────────────────────

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: Math.floor(process.uptime()),
    memory: Math.round(process.memoryUsage().heapUsed / 1024 / 1024) + 'MB',
  });
});

// Ultra-lightweight ping for latency measurement — no auth, no processing
app.get('/api/ping', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ pong: true, t: Date.now() });
});

app.get('/api/cache-stats', (req, res) => {
  const { requestQueue } = require('./config/gemini');
  res.json({
    caches: getAllCacheStats(),
    geminiQueue: requestQueue ? requestQueue.getStats() : null,
  });
});

// ─── Auth routes (requireAuth applied per-route inside authRoutes) ──

// Teacher-created students sign in with school code + username + PIN (public).
app.use('/api/auth/student-login', studentLoginRoutes);
app.use('/api/auth', authRoutes);

// Protect all other /api routes with auth middleware
app.use('/api', requireAuth);

// ─── Application Routes ───────────────────────────────────────
// Generation-heavy endpoints get their own rate limiter BEFORE the route handler.

// useUsageFeature attributes every AI call under a router to the signed-in user
// and a feature name; the expensive routes also enforce budget caps themselves
// (see enforceUsageCap in each routes file).
// School students only work from teacher-approved banks (/api/school), so the
// free-generation routes are closed to them. enforceSchoolBudget caps a whole
// school's AI spend; both are no-ops for non-school accounts.
const noStudents = denyRoles('student');
app.use('/api/documents', noStudents, enforceSchoolBudget, useUsageFeature('document'), documentRoutes);
app.use('/api/modules', enforceSchoolBudget, useUsageFeature('module'), moduleRoutes);
app.use('/api/chat', enforceSchoolBudget, useUsageFeature('chat'), chatRoutes);
app.use('/api/quiz', noStudents, enforceSchoolBudget, useUsageFeature('quiz'), quizRoutes);
app.use('/api/flashcards', noStudents, enforceSchoolBudget, useUsageFeature('flashcards'), flashcardRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/exam', noStudents, enforceSchoolBudget, useUsageFeature('exam'), examRoutes);
app.use('/api/courses', noStudents, enforceSchoolBudget, useUsageFeature('course'), courseRoutes);
app.use('/api/teacher', enforceSchoolBudget, useUsageFeature('teacher'), teacherRoutes);
app.use('/api/school', schoolStudentRoutes);
// OCR scan — bounded by the generation limiter since each call invokes a
// vision provider. Requires auth (applied above via requireAuth).
app.use('/api/documents/ocr', generationLimiter);
app.use('/api/documents/ocr', ocrRoutes);

// ─── Static & SPA Fallback ───────────────────────────────────

if (process.env.NODE_ENV === 'production') {
  const distPath = path.join(__dirname, '../../frontend/dist');

  // Vite hashes asset filenames — serve with long-lived immutable cache.
  // Anything under /assets/ is safe to cache for 1 year.
  app.use('/assets', express.static(path.join(distPath, 'assets'), {
    maxAge: '1y',
    immutable: true,
    etag: false,       // not needed with immutable
    lastModified: false,
  }));

  // All other static files (index.html, robots.txt, etc.) — short cache.
  app.use(express.static(distPath, {
    maxAge: '5m',
    etag: true,
    dotfiles: 'allow',
  }));

  app.get('/{*path}', (req, res, next) => {
    if (req.path.startsWith('/api')) {
      return next();
    }
    // index.html must not be cached aggressively (contains no hash)
    res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

app.use(errorHandler);

module.exports = app;
