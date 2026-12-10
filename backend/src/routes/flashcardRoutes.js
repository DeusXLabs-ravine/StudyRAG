const express = require('express');
const router = express.Router();
const {
  createFlashcards,
  createAdaptiveFlashcards,
  listFlashcards,
  getDeck,
  getDeckStudyQueue,
  reviewFlashcard,
  removeDeck,
} = require('../controllers/flashcardController');

const { enforceUsageCap } = require('../middleware/tierAuth');

router.get('/', listFlashcards);
router.post('/generate', enforceUsageCap('flashcards'), createFlashcards);
router.post('/generate-adaptive', enforceUsageCap('flashcards'), createAdaptiveFlashcards);
router.get('/:id', getDeck);
router.get('/:id/study-queue', getDeckStudyQueue);
router.put('/:id/review', reviewFlashcard);
router.delete('/:id', removeDeck);

module.exports = router;
