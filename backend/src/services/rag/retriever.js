/**
 * Stage 2b: Tri-Signal Hybrid Retriever + Reciprocal Rank Fusion (RRF) + CRAG Gating.
 *
 * Combines three orthogonal retrieval signals in parallel:
 *   1. Tree Navigation (LLM reasoning over hierarchical PageIndex)
 *   2. BM25 Lexical Search (exact keyword/acronym/formula matching)
 *   3. Dense Vector Search (pgvector semantic similarity)
 *
 * Fuses them via Reciprocal Rank Fusion (RRF), boosts by document source priority
 * (Primary Source ★ > Uploaded File > Student Notes > Web URL), and computes a
 * Corrective RAG (CRAG) confidence grade ('high' | 'medium' | 'low' | 'none').
 */

const defaultVectorStore = require('../vectorStore');
const {
  searchPageIndex: defaultSearchPageIndex,
  searchMultipleDocuments: defaultSearchMultipleDocuments,
} = require('../pageIndexService');
const { buildBM25Index, searchBM25 } = require('./bm25');

// Short-lived in-memory BM25 index cache (keyed by docId or user scope)
const BM25_CACHE_TTL_MS = 5 * 60_000;
const BM25_CACHE_MAX = 50;
const _bm25Cache = new Map();

function getCachedBM25Index(key, pages) {
  const entry = _bm25Cache.get(key);
  if (entry && Date.now() - entry.timestamp < BM25_CACHE_TTL_MS && entry.count === pages.length) {
    return entry.index;
  }
  const index = buildBM25Index(pages);
  if (_bm25Cache.size >= BM25_CACHE_MAX) {
    const oldest = _bm25Cache.keys().next().value;
    _bm25Cache.delete(oldest);
  }
  _bm25Cache.set(key, { index, count: pages.length, timestamp: Date.now() });
  return index;
}

/**
 * Source priority multiplier for RRF fusion.
 * Starred primary sources receive a 25% boost; web URLs are slightly discounted.
 */
function getSourcePriorityMultiplier(doc) {
  if (!doc) return 1.0;
  if (doc.isPrimarySource) return 1.25;
  const sourceType = doc.sourceType || 'file';
  if (sourceType === 'file') return 1.05;
  if (sourceType === 'note') return 1.0;
  if (sourceType === 'url') return 0.9;
  return 1.0;
}

/**
 * Reciprocal Rank Fusion across named ranked lists.
 *
 * @param {Array<{ signal: string, weight?: number, items: Array<object> }>} rankedLists
 * @param {{ k?: number }} [opts]
 * @returns {Array<object>}
 */
function reciprocalRankFusion(rankedLists, { k = 60 } = {}) {
  const merged = new Map();

  for (const list of rankedLists) {
    const signal = list.signal;
    const weight = list.weight ?? 1.0;
    const items = list.items || [];

    items.forEach((item, idx) => {
      const rank = idx + 1;
      const key = item.pageNumber != null
        ? `${item.docId}::p${item.pageNumber}`
        : `${item.docId}::c${item.id || item.text?.slice(0, 60) || rank}`;

      const rrfDelta = weight * (1 / (k + rank));
      const existing = merged.get(key);

      if (existing) {
        existing.rrfScore += rrfDelta;
        if (!existing.signals.includes(signal)) {
          existing.signals.push(signal);
        }
        existing.signalRanks[signal] = rank;
        if (!existing.text && item.text) existing.text = item.text;
        if (!existing.heading && item.heading) existing.heading = item.heading;
        if (!existing.relevanceReason && (item.reason || item.relevanceReason)) {
          existing.relevanceReason = item.reason || item.relevanceReason;
        }
        if (item.bm25Score != null) existing.bm25Score = item.bm25Score;
        if (item.score != null && existing.vectorScore == null) existing.vectorScore = item.score;
      } else {
        merged.set(key, {
          id: item.id || key,
          docId: item.docId,
          docName: item.docName || null,
          pageNumber: item.pageNumber ?? null,
          heading: item.heading || null,
          text: item.text || '',
          relevanceReason: item.reason || item.relevanceReason || '',
          bm25Score: item.bm25Score ?? null,
          vectorScore: item.score ?? null,
          rrfScore: rrfDelta,
          signals: [signal],
          signalRanks: { [signal]: rank },
        });
      }
    });
  }

  return Array.from(merged.values()).sort((a, b) => b.rrfScore - a.rrfScore);
}

/**
 * Evaluate CRAG retrieval confidence from fused candidates.
 * @param {Array<object>} candidates
 * @returns {'high'|'medium'|'low'|'none'}
 */
function assessRetrievalConfidence(candidates) {
  if (!candidates || candidates.length === 0) return 'none';

  const top = candidates[0];
  const hasMultiSignalAgreement = top.signals.length >= 2;
  const strongLexical = (top.bm25Score || 0) >= 2.5;
  const strongVector = (top.vectorScore || 0) >= 0.65;

  if (hasMultiSignalAgreement || (strongLexical && strongVector)) {
    return 'high';
  }
  if (top.signals.length >= 1 && (top.bm25Score > 0.5 || top.vectorScore >= 0.4 || top.signals.includes('tree'))) {
    return 'medium';
  }
  return 'low';
}

/**
 * Run the Tri-Signal Hybrid Retriever (Tree + BM25 + Vector) + RRF + CRAG Gating.
 *
 * @param {object} params
 * @param {string} params.query - Original user query
 * @param {string} [params.rewrittenQuery] - Contextualized query (defaults to query)
 * @param {string|null} [params.docId] - Optional target document ID
 * @param {Array} [params.conversationHistory]
 * @param {string|null} [params.userId]
 * @param {number} [params.topK=8]
 * @param {object} [params.deps] - Injectable dependencies for offline testing/evals
 */
async function retrieveHybridContext({
  query,
  rewrittenQuery,
  docId = null,
  conversationHistory = [],
  userId = null,
  topK = 8,
  deps = {},
}) {
  const vectorStore = deps.vectorStore || defaultVectorStore;
  const searchPageIndex = deps.searchPageIndex || defaultSearchPageIndex;
  const searchMultipleDocuments = deps.searchMultipleDocuments || defaultSearchMultipleDocuments;

  const effectiveQuery = (rewrittenQuery || query || '').trim();
  const docMap = new Map();

  let treeItems = [];
  let bm25Items = [];
  let vectorItems = [];

  if (docId) {
    // ── Single-Document Tri-Signal Retrieval ──
    const [docMeta, pageIndex, docPages, vectorRes] = await Promise.all([
      vectorStore.getDocument(docId).catch(() => null),
      vectorStore.getPageIndex(docId).catch(() => null),
      vectorStore.getDocumentPages(docId).catch(() => []),
      vectorStore.search(effectiveQuery, 6, docId).catch(() => []),
    ]);

    if (docMeta) {
      docMap.set(docId, docMeta);
    }
    const docName = docMeta?.originalName || 'Unknown Document';

    // Signal A: Tree navigation (if pageIndex exists)
    const treeResults = pageIndex
      ? await searchPageIndex(effectiveQuery, pageIndex.treeJson, { docId, conversationHistory }).catch(() => [])
      : [];

    const pageByNum = new Map((docPages || []).map(p => [p.pageNumber, p]));

    // Ensure full text for tree-selected pages if getDocumentPages was partial/empty
    const missingTreePages = treeResults
      .map(r => r.page)
      .filter(num => !pageByNum.has(num));
    if (missingTreePages.length > 0) {
      const fetched = await vectorStore.getPages(docId, missingTreePages).catch(() => []);
      for (const p of fetched) pageByNum.set(p.pageNumber, p);
    }

    treeItems = treeResults
      .map(r => {
        const p = pageByNum.get(r.page);
        if (!p) return null;
        return {
          id: p.id,
          docId,
          docName,
          pageNumber: p.pageNumber,
          heading: p.heading,
          text: p.text,
          reason: r.reason || 'Selected via hierarchical index',
        };
      })
      .filter(Boolean);

    // Signal B: BM25 lexical search over all pages of the document
    if (docPages && docPages.length > 0) {
      const index = getCachedBM25Index(`doc:${docId}`, docPages);
      bm25Items = searchBM25(index, effectiveQuery, 8).map(p => ({
        ...p,
        docName,
        reason: `Lexical keyword match (BM25 ${p.bm25Score})`,
      }));
    }

    // Signal C: Dense vector search over chunks
    vectorItems = (vectorRes || []).map(c => ({
      ...c,
      docName,
      reason: `Semantic similarity (${Number(c.score || 0).toFixed(2)})`,
    }));
  } else {
    // ── Multi-Document Tri-Signal Retrieval ──
    const [allIndexes, allDocs, allPages, vectorRes] = await Promise.all([
      vectorStore.getAllPageIndexes(userId).catch(() => []),
      vectorStore.getAllDocuments(userId).catch(() => []),
      vectorStore.getAllPagesWithText(userId, 300).catch(() => []),
      vectorStore.search(effectiveQuery, 8, null).catch(() => []),
    ]);

    for (const d of allDocs || []) {
      docMap.set(d.id, d);
    }

    // Signal A: Multi-document tree navigation
    const documentIndexes = (allIndexes || [])
      .filter(idx => docMap.has(idx.docId))
      .map(idx => ({
        docId: idx.docId,
        docName: docMap.get(idx.docId).originalName,
        treeJson: idx.treeJson,
      }));

    if (documentIndexes.length > 0) {
      const multiTreeResults = await searchMultipleDocuments(effectiveQuery, documentIndexes, {
        conversationHistory,
      }).catch(() => []);

      const pageLookup = new Map(
        (allPages || []).map(p => [`${p.docId}::${p.pageNumber}`, p]),
      );

      // Fetch any missing tree pages in parallel per doc
      const missingByDoc = new Map();
      for (const res of multiTreeResults) {
        for (const p of res.pages || []) {
          const key = `${res.docId}::${p.page}`;
          if (!pageLookup.has(key)) {
            if (!missingByDoc.has(res.docId)) missingByDoc.set(res.docId, []);
            missingByDoc.get(res.docId).push(p.page);
          }
        }
      }
      if (missingByDoc.size > 0) {
        await Promise.all(
          Array.from(missingByDoc.entries()).map(async ([dId, nums]) => {
            const fetched = await vectorStore.getPages(dId, nums).catch(() => []);
            for (const fp of fetched) pageLookup.set(`${dId}::${fp.pageNumber}`, fp);
          }),
        );
      }

      for (const res of multiTreeResults) {
        for (const p of res.pages || []) {
          const full = pageLookup.get(`${res.docId}::${p.page}`);
          if (full) {
            treeItems.push({
              id: full.id,
              docId: res.docId,
              docName: res.docName,
              pageNumber: full.pageNumber,
              heading: full.heading,
              text: full.text,
              reason: p.reason || 'Selected via multi-document index',
            });
          }
        }
      }
    }

    // Signal B: BM25 across user's pages
    if (allPages && allPages.length > 0) {
      const index = getCachedBM25Index(`user:${userId || 'all'}`, allPages);
      bm25Items = searchBM25(index, effectiveQuery, 8).map(p => ({
        ...p,
        docName: docMap.get(p.docId)?.originalName || 'Study Material',
        reason: `Lexical keyword match (BM25 ${p.bm25Score})`,
      }));
    }

    // Signal C: Vector search (filtered to user's docs when userId is set)
    const allowedDocIds = userId && docMap.size > 0 ? new Set(docMap.keys()) : null;
    vectorItems = (vectorRes || [])
      .filter(c => !allowedDocIds || allowedDocIds.has(c.docId))
      .map(c => ({
        ...c,
        docName: docMap.get(c.docId)?.originalName || 'Study Material',
        reason: `Semantic similarity (${Number(c.score || 0).toFixed(2)})`,
      }));
  }

  // Fuse all 3 signals with Reciprocal Rank Fusion
  const fused = reciprocalRankFusion([
    { signal: 'tree', weight: 1.0, items: treeItems },
    { signal: 'bm25', weight: 0.95, items: bm25Items },
    { signal: 'vector', weight: 0.85, items: vectorItems },
  ]);

  // Apply source priority multiplier and deduplicate overlapping chunk/page text
  const boosted = fused
    .map(c => {
      const doc = docMap.get(c.docId);
      const multiplier = getSourcePriorityMultiplier(doc);
      return {
        ...c,
        docName: c.docName || doc?.originalName || 'Unknown Document',
        finalScore: Number((c.rrfScore * multiplier).toFixed(6)),
      };
    })
    .sort((a, b) => b.finalScore - a.finalScore);

  const deduped = [];
  const seenSnippets = new Set();
  for (const c of boosted) {
    const snippet = (c.text || '').trim().slice(0, 120);
    if (!snippet || seenSnippets.has(snippet)) continue;
    seenSnippets.add(snippet);
    deduped.push(c);
    if (deduped.length >= topK) break;
  }

  const confidence = assessRetrievalConfidence(deduped);

  return {
    candidates: deduped,
    docMap,
    confidence,
    signalCounts: {
      tree: treeItems.length,
      bm25: bm25Items.length,
      vector: vectorItems.length,
    },
    usedHybrid: true,
  };
}

module.exports = {
  reciprocalRankFusion,
  getSourcePriorityMultiplier,
  assessRetrievalConfidence,
  retrieveHybridContext,
};
