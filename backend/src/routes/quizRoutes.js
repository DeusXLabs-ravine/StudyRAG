const express = require('express');
const router = express.Router();
const { createQuiz, submitQuizAnswers, listQuizHistory } = require('../controllers/quizController');
const { enforceUsageCap } = require('../middleware/tierAuth');

router.post('/generate', enforceUsageCap('quiz'), createQuiz);
router.post('/submit', submitQuizAnswers);
router.get('/history', listQuizHistory);

module.exports = router;
