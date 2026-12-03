/**
 * Agentic RAG Orchestrator (Bounded Plan -> Parallel Retrieve -> CRAG Retry -> Self-RAG Repair).
 *
 * Keeps a rules-first fast path for simple single-intent queries (0ms planning overhead),
 * and activates bounded agentic loops only when query complexity or low retrieval/grounding
 * confidence warrants it:
 *   1. Complexity Classifier (`classifyQueryComplexity`) — deterministic rules-first gate
 *   2. Query Decomposition (`decomposeQuery`) — max 3 atomic sub-queries run in parallel + RRF
 *   3. CRAG Bounded Retry (`reformulateQueryForRetry`) — max 1 broadened retry on none/low confidence
 *   4. Self-RAG Critique & Repair (`runSelfRAGRepair`) — max 1 grounded revision if verifier flags issues
 */

const { generateWithRouter } = require('./llmRouter');
const { tokenize } = require('./bm25');
const {
  reciprocalRankFusion,
  getSourcePriorityMultiplier,
  assessRetrievalConfidence,
  retrieveHybridContext,
} = require('./retriever');
const { verifyGroundedResponse } = require('./verifier');

const COMPARATIVE_PATTERN =
  /\b(?:compare|contrast|difference(?:s)?\s+between|similarities\s+between|vs\.?|versus)\b/i;
const MULTI_PART_PATTERN =
  /\b(?:and\s+also|as\s+well\s+as|in\s+addition\s+to|first\b.*\bthen\b)\b/i;
const CAUSAL_MULTI_HOP_PATTERN =
  /\b(?:how\s+does\b.*\blead\s+to|relationship\s+between|connection\s+between|step[\s-]by[\s-]step\b.*\band\b)\b/i;

/**
 * Deterministic rules-first complexity classifier.
 * Simple queries take the 'fast' path with 0ms LLM planning overhead.
 *
 * @param {string} query
 * @returns {{ mode: 'fast'|'agentic', reason: string, signals: string[] }}
 */
function classifyQueryComplexity(query) {
  if (!query || typeof query !== 'string') {
    return { mode: 'fast', reason: 'empty_query', signals: [] };
  }

  const trimmed = query.trim();
  const signals = [];

  if (COMPARATIVE_PATTERN.test(trimmed)) signals.push('comparative');
  if (MULTI_PART_PATTERN.test(trimmed)) signals.push('multi_part');
  if (CAUSAL_MULTI_HOP_PATTERN.test(trimmed)) signals.push('causal_multi_hop');

  const questionMarks = (trimmed.match(/\?/g) || []).length;
  if (questionMarks >= 2) signals.push('multiple_questions');

  if (signals.length > 0) {
    return {
      mode: 'agentic',
      reason: `Detected multi-hop/comparative intent (${signals.join(', ')})`,
      signals,
    };
  }

  return {
    mode: 'fast',
    reason: 'single_intent_query',
    signals: [],
  };
}

/**
 * Deterministically split obvious comparative or multi-question queries,
 * falling back to fast_lite LLM decomposition when needed (max 3 sub-queries).
 *
 * @param {string} query
 * @param {object} [opts]
 * @param {Function} [opts.decomposeFn] - Optional custom async (query) => string[] for testing
 * @returns {Promise<string[]>}
 */
async function decomposeQuery(query, opts = {}) {
  const trimmed = (query || '').trim();
  if (!trimmed) return [];

  if (typeof opts.decomposeFn === 'function') {
    try {
      const custom = await opts.decomposeFn(trimmed);
      if (Array.isArray(custom) && custom.length > 0) {
        return custom.map(s => String(s).trim()).filter(Boolean).slice(0, 3);
      }
    } catch {
      return [trimmed];
    }
  }

  // Deterministic split 1: multiple explicit questions separated by '?'
  const multiQ = trimmed
    .split(/\?+/)
    .map(s => s.trim())
    .filter(s => s.length >= 6);
  if (multiQ.length >= 2) {
    return multiQ.slice(0, 3).map(q => (q.endsWith('?') ? q : `${q}?`));
  }

  // Deterministic split 2: "compare X and Y" / "difference between X and Y [in/on Z]"
  const compMatch = trimmed.match(
    /(?:compare|contrast|difference(?:s)?\s+between|relationship\s+between)\s+(.+?)\s+(?:and|vs\.?|versus)\s+(.+?)(?:\s+(?:in|for|regarding|on|during)\s+(.+))?[?.!]*$/i,
  );
  if (compMatch) {
    const left = compMatch[1].trim();
    const right = compMatch[2].trim();
    const scope = compMatch[3] ? ` in ${compMatch[3].trim()}` : '';
    if (left.length >= 2 && right.length >= 2) {
      return [
        `${left}${scope}`,
        `${right}${scope}`,
      ];
    }
  }

  // LLM decomposition via fast role (Nebius Nano/Kimi -> Gemini -> DeepSeek)
  try {
    const prompt =
      `Break this complex student question into 2 or 3 concise, independent search sub-queries.\n` +
      `Return ONLY a JSON array of strings (no markdown fencing). Example: ["sub-query 1", "sub-query 2"]\n\n` +
      `Question: ${trimmed}`;

    const res = await generateWithRouter({ role: 'fast', prompt });
    const raw = (res.text || '').replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      const cleaned = parsed.map(s => String(s).trim()).filter(Boolean).slice(0, 3);
      if (cleaned.length > 0) return cleaned;
    }
  } catch {
    // Fall back safely to original query
  }

  return [trimmed];
}

/**
 * Broaden a query for a bounded CRAG retry when initial retrieval returned
 * 'none' or 'low' confidence.
 *
 * @param {string} query
 * @param {object} [opts]
 * @param {Function} [opts.reformulateFn] - Optional custom async (query) => string for testing
 * @returns {Promise<string>}
 */
async function reformulateQueryForRetry(query, opts = {}) {
  const trimmed = (query || '').trim();
  if (!trimmed) return trimmed;

  if (typeof opts.reformulateFn === 'function') {
    try {
      const custom = await opts.reformulateFn(trimmed);
      if (custom && typeof custom === 'string' && custom.trim().length >= 3) {
        return custom.trim();
      }
    } catch {
      // Fall through to deterministic broadening
    }
  }

  // Deterministic keyword extraction (strips filler phrases and keeps core terms)
  const coreTokens = tokenize(trimmed);
  if (coreTokens.length >= 2) {
    return coreTokens.slice(0, 6).join(' ');
  }

  return trimmed;
}

/**
 * Merge and deduplicate candidate lists from multiple sub-queries using RRF.
 */
function fuseSubQueryResults(subResults, docMap, topK = 8) {
  const rankedLists = [];
  const signalCounts = { tree: 0, bm25: 0, vector: 0 };

  subResults.forEach((res, idx) => {
    if (res.docMap instanceof Map) {
      for (const [k, v] of res.docMap.entries()) {
        if (!docMap.has(k)) docMap.set(k, v);
      }
    }
    signalCounts.tree += res.signalCounts?.tree || 0;
    signalCounts.bm25 += res.signalCounts?.bm25 || 0;
    signalCounts.vector += res.signalCounts?.vector || 0;

    if (res.candidates && res.candidates.length > 0) {
      rankedLists.push({
        signal: `sub_${idx + 1}`,
        weight: 1.0,
        items: res.candidates.map(c => ({
          ...c,
          score: c.vectorScore ?? c.finalScore ?? null,
          reason: c.relevanceReason,
        })),
      });
    }
  });

  if (rankedLists.length === 0) {
    return { candidates: [], signalCounts };
  }

  // Preserve original retrieval signals alongside sub-query fusion
  const originalSignalsByKey = new Map();
  for (const res of subResults) {
    for (const c of res.candidates || []) {
      const key = c.pageNumber != null ? `${c.docId}::p${c.pageNumber}` : `${c.docId}::c${c.id}`;
      const existing = originalSignalsByKey.get(key) || new Set();
      for (const s of c.signals || []) existing.add(s);
      originalSignalsByKey.set(key, existing);
    }
  }

  const fused = reciprocalRankFusion(rankedLists);
  const boosted = fused
    .map(c => {
      const doc = docMap.get(c.docId);
      const multiplier = getSourcePriorityMultiplier(doc);
      const key = c.pageNumber != null ? `${c.docId}::p${c.pageNumber}` : `${c.docId}::c${c.id}`;
      const origSignals = originalSignalsByKey.get(key);
      return {
        ...c,
        signals: origSignals ? Array.from(origSignals) : c.signals,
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

  return { candidates: deduped, signalCounts };
}

/**
 * Bounded Agentic Retrieval Orchestrator:
 *   - Fast path for single-intent queries (1 hybrid retrieval call)
 *   - Agentic path for multi-hop/comparative queries (decompose -> parallel retrieve -> RRF)
 *   - CRAG Retry (max 1 retry) if initial confidence is 'none' or ('low' with <2 candidates)
 */
async function runAgenticRetrieval({
  query,
  rewrittenQuery,
  docId = null,
  conversationHistory = [],
  userId = null,
  topK = 8,
  deps = {},
  opts = {},
}) {
  const effectiveQuery = (rewrittenQuery || query || '').trim();
  const agentSteps = [];
  const docMap = new Map();

  // Step 1: Complexity classification (0ms deterministic)
  const tClassify = Date.now();
  const classification = classifyQueryComplexity(effectiveQuery);
  agentSteps.push({
    step: 1,
    tool: 'classifyQueryComplexity',
    input: effectiveQuery,
    outputSummary: `${classification.mode} (${classification.reason})`,
    durationMs: Date.now() - tClassify,
  });

  let subQueries = [effectiveQuery];
  let candidates = [];
  let signalCounts = { tree: 0, bm25: 0, vector: 0 };
  let confidence = 'none';

  if (classification.mode === 'agentic') {
    // Step 2a: Decompose into 2-3 sub-queries
    const tDecomp = Date.now();
    subQueries = await decomposeQuery(effectiveQuery, opts);
    agentSteps.push({
      step: agentSteps.length + 1,
      tool: 'decomposeQuery',
      input: effectiveQuery,
      outputSummary: `${subQueries.length} sub-queries`,
      durationMs: Date.now() - tDecomp,
    });

    // Step 2b: Parallel hybrid retrieval across sub-queries
    const tParallel = Date.now();
    const subResults = await Promise.all(
      subQueries.map(sq =>
        retrieveHybridContext({
          query: sq,
          rewrittenQuery: sq,
          docId,
          conversationHistory,
          userId,
          topK,
          deps,
        }),
      ),
    );
    const merged = fuseSubQueryResults(subResults, docMap, topK);
    candidates = merged.candidates;
    signalCounts = merged.signalCounts;
    confidence = assessRetrievalConfidence(candidates);

    agentSteps.push({
      step: agentSteps.length + 1,
      tool: 'parallelHybridRetrieve',
      input: subQueries,
      outputSummary: `${candidates.length} fused candidates, confidence=${confidence}`,
      durationMs: Date.now() - tParallel,
    });
  } else {
    // Fast path: single hybrid retrieval call
    const tFast = Date.now();
    const res = await retrieveHybridContext({
      query,
      rewrittenQuery: effectiveQuery,
      docId,
      conversationHistory,
      userId,
      topK,
      deps,
    });
    if (res.docMap instanceof Map) {
      for (const [k, v] of res.docMap.entries()) docMap.set(k, v);
    }
    candidates = res.candidates;
    signalCounts = res.signalCounts;
    confidence = res.confidence;

    agentSteps.push({
      step: agentSteps.length + 1,
      tool: 'hybridRetrieve',
      input: effectiveQuery,
      outputSummary: `${candidates.length} candidates, confidence=${confidence}`,
      durationMs: Date.now() - tFast,
    });
  }

  // Step 3: CRAG Bounded Retry (max 1 retry when confidence is none or weak)
  let retried = false;
  if (confidence === 'none' || (confidence === 'low' && candidates.length < 2)) {
    const tRetry = Date.now();
    const broadenedQuery = await reformulateQueryForRetry(effectiveQuery, opts);
    if (broadenedQuery && broadenedQuery.toLowerCase() !== effectiveQuery.toLowerCase()) {
      retried = true;
      const retryRes = await retrieveHybridContext({
        query: broadenedQuery,
        rewrittenQuery: broadenedQuery,
        docId,
        conversationHistory,
        userId,
        topK,
        deps,
      });

      if (retryRes.candidates && retryRes.candidates.length > 0) {
        const combined = fuseSubQueryResults(
          [
            { candidates, docMap, signalCounts },
            retryRes,
          ],
          docMap,
          topK,
        );
        candidates = combined.candidates;
        signalCounts = combined.signalCounts;
        confidence = assessRetrievalConfidence(candidates);
      }

      agentSteps.push({
        step: agentSteps.length + 1,
        tool: 'cragReformulateRetry',
        input: broadenedQuery,
        outputSummary: `${candidates.length} candidates after retry, confidence=${confidence}`,
        durationMs: Date.now() - tRetry,
      });
    }
  }

  return {
    candidates,
    docMap,
    confidence,
    signalCounts,
    usedHybrid: true,
    agentMode: classification.mode,
    subQueries,
    retried,
    agentSteps,
  };
}

/**
 * Self-RAG Critique & Bounded Repair (max 1 revision pass).
 * Only triggers when the verifier flags ungroundedness, phantom citations,
 * or unsupported numeric claims while sources are available.
 */
async function runSelfRAGRepair({
  query,
  draftAnswer,
  verification,
  context,
  sources = [],
  sourceTexts = [],
  opts = {},
}) {
  const initialScore = verification?.groundednessScore ?? 1;
  const needsRepair =
    sources.length > 0 &&
    verification &&
    verification.status !== 'abstained' &&
    verification.status !== 'flagged' &&
    (
      verification.status === 'ungrounded' ||
      (verification.invalidCitations && verification.invalidCitations.length > 0) ||
      (verification.unsupportedNumericClaims && verification.unsupportedNumericClaims.length > 0)
    );

  if (!needsRepair) {
    return {
      answer: draftAnswer,
      verification,
      selfCorrected: false,
      initialScore,
      finalScore: initialScore,
      step: null,
    };
  }

  const tRepair = Date.now();
  const critiqueIssues = [];
  if (verification.invalidCitations?.length > 0) {
    critiqueIssues.push(
      `Remove or fix invalid citation IDs (${verification.invalidCitations.map(n => `[S${n}]`).join(', ')}); valid IDs are [S1]..[S${sources.length}].`,
    );
  }
  if (verification.unsupportedNumericClaims?.length > 0) {
    critiqueIssues.push(
      `Remove or correct numeric values not found in the study materials: ${verification.unsupportedNumericClaims.join(', ')}.`,
    );
  }
  if (verification.status === 'ungrounded') {
    critiqueIssues.push('Base every claim strictly on the provided excerpts and cite [S1]..[Sn].');
  }

  const repairPrompt =
    `You are a strict Self-RAG fact-checking editor.\n` +
    `Revise the draft answer below so that EVERY claim and number is strictly supported by the STUDY MATERIALS.\n\n` +
    `Issues detected:\n- ${critiqueIssues.join('\n- ')}\n\n` +
    `STUDY MATERIALS:\n${context}\n\n` +
    `Student's question: ${query}\n\n` +
    `Draft answer to repair:\n${draftAnswer}\n\n` +
    `Output ONLY the corrected, strictly grounded markdown answer with valid [S1]..[S${sources.length}] citations:`;

  try {
    let revisedText;
    if (typeof opts.repairFn === 'function') {
      revisedText = await opts.repairFn(repairPrompt);
    } else {
      const res = await generateWithRouter({ role: 'reasoning', prompt: repairPrompt });
      revisedText = res.text;
    }

    if (!revisedText || !revisedText.trim()) {
      return {
        answer: draftAnswer,
        verification,
        selfCorrected: false,
        initialScore,
        finalScore: initialScore,
        step: null,
      };
    }

    const newVerification = verifyGroundedResponse(revisedText, sources, { sourceTexts, query });
    const fixedInvalidCitations =
      (verification.invalidCitations?.length || 0) > (newVerification.invalidCitations?.length || 0);
    const fixedNumeric =
      (verification.unsupportedNumericClaims?.length || 0) > (newVerification.unsupportedNumericClaims?.length || 0);
    const improvedScore = newVerification.groundednessScore > initialScore;

    if (fixedInvalidCitations || fixedNumeric || improvedScore) {
      return {
        answer: revisedText,
        verification: newVerification,
        selfCorrected: true,
        initialScore,
        finalScore: newVerification.groundednessScore,
        step: {
          tool: 'selfRAGRepair',
          outputSummary: `Repaired (${initialScore} -> ${newVerification.groundednessScore})`,
          durationMs: Date.now() - tRepair,
        },
      };
    }
  } catch {
    // Keep original answer on repair failure
  }

  return {
    answer: draftAnswer,
    verification,
    selfCorrected: false,
    initialScore,
    finalScore: initialScore,
    step: null,
  };
}

module.exports = {
  classifyQueryComplexity,
  decomposeQuery,
  reformulateQueryForRetry,
  runAgenticRetrieval,
  runSelfRAGRepair,
};
