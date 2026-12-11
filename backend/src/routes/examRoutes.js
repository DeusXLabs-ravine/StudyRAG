const express = require('express');
const router = express.Router();
const upload = require('../middleware/fileUpload');
const {
  generateExam,
  submitExam,
  getExamHistory,
  createPrepSession,
  listPrepSessions,
  getPrepSession,
  deletePrepSession,
  addPrepMaterial,
  startPrepGeneration,
  generatePrepPracticeExam,
} = require('../controllers/examController');

const { enforceUsageCap } = require('../middleware/tierAuth');

// Existing exam endpoints
router.post('/generate', enforceUsageCap('exam'), generateExam);
router.post('/submit', submitExam);
router.get('/history', getExamHistory);

// Exam prep endpoints
router.post('/prep', createPrepSession);
router.get('/prep', listPrepSessions);
router.get('/prep/:sessionId', getPrepSession);
router.delete('/prep/:sessionId', deletePrepSession);
router.post('/prep/:sessionId/materials', enforceUsageCap('exam'), upload.single('file'), addPrepMaterial);
router.post('/prep/:sessionId/generate', enforceUsageCap('exam'), startPrepGeneration);
router.post('/prep/:sessionId/practice-exam', enforceUsageCap('exam'), generatePrepPracticeExam);

module.exports = router;
