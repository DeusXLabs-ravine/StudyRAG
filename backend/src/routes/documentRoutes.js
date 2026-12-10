const express = require('express');
const router = express.Router();
const upload = require('../middleware/fileUpload');
const { cacheResponse } = require('../middleware/responseCache');
const {
  uploadDocument,
  signUpload,
  registerDocument,
  listDocuments,
  getDocument,
  deleteDocument,
  reprocessDocument,
  getDocumentResources,
  getDocumentViewUrl,
  registerUrl,
  registerNote,
  togglePrimarySource,
  registerTopic,
} = require('../controllers/documentController');

const { enforceUsageCap } = require('../middleware/tierAuth');
const docCap = enforceUsageCap('document');

// Direct-to-Supabase-Storage upload flow (preferred)
router.post('/sign-upload', signUpload);
router.post('/register', docCap, registerDocument);

// Multi-source document registration
router.post('/register-url', docCap, registerUrl);
router.post('/register-note', docCap, registerNote);
router.post('/register-topic', docCap, registerTopic);
router.patch('/:id/primary', togglePrimarySource);

// Legacy upload flow (fallback)
router.post('/upload', docCap, upload.single('file'), uploadDocument);
router.get('/', cacheResponse(30_000), listDocuments);          // 30 s cache
router.get('/:id', cacheResponse(60_000), getDocument);         // 1 min cache
router.delete('/:id', deleteDocument);
router.get('/:id/resources', cacheResponse(5 * 60_000), getDocumentResources);  // 5 min cache
router.get('/:id/view-url', getDocumentViewUrl);                                 // short-lived signed URL for co-reading
router.post('/:id/reprocess', docCap, reprocessDocument);

module.exports = router;
