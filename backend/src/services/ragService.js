const { getGenerativeModel, getSearchGroundedModel, selectModelTier, withRetryOnRateLimit, requestQueue, cacheManager, MODELS } = require('../config/gemini');
const { isDeepSeekAvailable, callDeepSeekChat } = require('../config/deepseek');
const { isSTEMQuery } = require('../utils/stemDetector');
const { getTutorDepthSection } = require('../utils/prompts/depthRouter');
const { PEDAGOGY_CORE, buildMissionSection, buildLearnerStateSection, buildFocusSection } = require('../utils/prompts/pedagogy');
const vectorStore = require('./vectorStore');
const { getUserTeachingLevel, getWeakTopics, getUserProfile, getUserInterests, getEffectiveLearningStyle, getEffectiveLearningPace } = require('./userProfileService');

// State-of-the-art Hybrid Corrective RAG pipeline stages
const { evaluateInputGuardrails } = require('./rag/guardrails');
const { contextualizeQuery } = require('./rag/queryRewriter');
const { runAgenticRetrieval, runSelfRAGRepair } = require('./rag/agentOrchestrator');
const { buildGroundedContext, buildGroundedPrompt, buildCachedPrompt, truncateAtSentenceBoundary } = require('./rag/contextBuilder');
const { verifyGroundedResponse } = require('./rag/verifier');
const { createTrace } = require('./rag/tracer');
const { generateWithRouter, streamWithRouter } = require('./rag/llmRouter');

// Documents whose context cache is currently being built in the background,
// so concurrent turns don't kick off duplicate creations.
const _cacheCreating = new Set();

/**
 * Actually build the Gemini context cache for a document. Slow — it uploads the
 * full document text — so this is only ever run in the background (see below).
 */
async function createGeminiCache(docId, metadata, now) {
  const pages = await vectorStore.getDocumentPages(docId);
  if (!pages || pages.length === 0) return;

  const fullText = pages.map(p => `[Page ${p.pageNumber}]\n${p.text}`).join('\n\n');

  // Gemini Context Caching requires a minimum of 32,768 tokens (~130k chars).
  if (fullText.length < 130000) return;

  console.log(`[GeminiCache] Creating cache for document ${docId} (${fullText.length} chars)`);
  const ttlSeconds = 3600; // 1 hour
  const cache = await cacheManager.create({
    model: MODELS.standard,
    displayName: `studyrag-${docId}`,
    contents: [{ role: 'user', parts: [{ text: fullText }] }],
    ttlSeconds,
  });

  await vectorStore.updateDocumentStatus(docId, {
    extractedMetadata: {
      ...metadata,
      geminiCacheName: cache.name,
      geminiCacheExpiry: now + (ttlSeconds * 1000),
    },
  });
}

/**
 * Return an existing, valid Gemini context cache for a document — or null.
 * On a cache MISS the cache is built in the background so the current turn never stalls.
 */
async function getOrCreateGeminiCache(docId, docMeta) {
  if (!cacheManager || !docId) return null;

  const metadata = docMeta?.extractedMetadata || {};
  const now = Date.now();

  if (metadata.geminiCacheName && metadata.geminiCacheExpiry > now) {
    try {
      const cache = await cacheManager.get(metadata.geminiCacheName);
      if (cache) return cache;
    } catch {
      console.warn(`[GeminiCache] Cache ${metadata.geminiCacheName} missing on server, recreating...`);
    }
  }

  if (!_cacheCreating.has(docId)) {
    _cacheCreating.add(docId);
    setImmediate(async () => {
      try {
        await createGeminiCache(docId, metadata, now);
      } catch (err) {
        console.error(`[GeminiCache] Background cache creation failed: ${err.message}`);
      } finally {
        _cacheCreating.delete(docId);
      }
    });
  }
  return null;
}

/**
 * Determine whether a user query would benefit from real-time web search.
 */
function shouldUseWebSearch(query) {
  if (!query) return false;
  const q = query.toLowerCase();

  const explicitWeb = [
    /\bsearch\s+(the\s+)?web\b/,
    /\bsearch\s+(the\s+)?internet\b/,
    /\bonline\b/,
    /\blook\s+(?:it\s+)?up\b/,
    /\bgoogle\b/,
    /\bweb\s*search\b/,
    /\breal[\s-]?time\b/,
    /\bup[\s-]?to[\s-]?date\b/,
    /\blatest\b/,
    /\brecent(?:ly)?\b/,
    /\bcurrent(?:ly)?\b/,
    /\btoday\b/,
    /\b20(?:2[3-9]|[3-9]\d)\b/,
    /\bnew(?:est)?\s+(?:guidelines?|research|studies|findings|data|evidence|recommendations?)\b/,
  ];

  const medicalPatterns = [
    /\bdrug\s+interact/i,
    /\bdosage\b/i,
    /\bdose\b/i,
    /\bside[\s-]?effects?\b/i,
    /\bcontraindication/i,
    /\bpharmacokinetics?\b/i,
    /\bpharmacodynamics?\b/i,
    /\bclinical\s+(?:trial|guideline|practice)/i,
    /\btreatment\s+(?:guideline|protocol|recommendation)/i,
    /\b(?:WHO|FDA|CDC|NIH|NICE|AHA|ACC)\b/,
    /\bguidelines?\b/i,
    /\bprotocol\b/i,
    /\bevidence[\s-]?based\b/i,
    /\bmeta[\s-]?analysis\b/i,
    /\bsystematic\s+review\b/i,
    /\brandomized\s+(?:controlled\s+)?trial\b/i,
    /\bincidence\b/i,
    /\bprevalence\b/i,
    /\bepidemiolog/i,
    /\bmortality\s+rate\b/i,
    /\bsurvival\s+rate\b/i,
  ];

  const academicPatterns = [
    /\brecent\s+(?:stud(?:y|ies)|research|paper|publication|finding)/i,
    /\bstate[\s-]?of[\s-]?the[\s-]?art\b/i,
    /\bcutting[\s-]?edge\b/i,
    /\bbreakthrough\b/i,
    /\bnew\s+discover/i,
  ];

  return [...explicitWeb, ...medicalPatterns, ...academicPatterns].some(pattern => pattern.test(q));
}

/**
 * Extract web grounding sources from a Gemini search-grounded response.
 */
function extractGroundingSources(result) {
  const groundingChunks =
    result?.response?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  return groundingChunks
    .filter(chunk => chunk.web?.uri)
    .map(chunk => ({
      title: chunk.web.title || '',
      url: chunk.web.uri,
    }));
}

/**
 * Shared RAG preparation stage used by both `queryWithRAG` and `queryWithRAGStream`:
 *   Stage 0: Rules-first input guardrails
 *   Stage 1: Conversation-aware query contextualization + user profile prefetch (in parallel)
 *   Stage 2: Tri-signal hybrid retrieval (Tree + BM25 + Vector) + RRF + CRAG confidence gating
 *   Stage 3: Smart context packing + grounded prompt construction
 */
async function prepareRAGExecution(query, docId = null, conversationHistory = [], userId = null, opts = {}) {
  const trace = createTrace('studyrag.rag.turn', { query, docId, userId });

  // Stage 0: Rules-First Guardrails
  const guardSpan = trace.startSpan('guardrails');
  const guardrail = evaluateInputGuardrails(query);
  guardSpan.end({ action: guardrail.action, category: guardrail.category });
  trace.record('guardrail', { action: guardrail.action, category: guardrail.category });

  if (!guardrail.allowed) {
    const pipelineTrace = trace.finish({ shortCircuited: true });
    return {
      shortCircuit: true,
      answer: guardrail.safeResponse,
      sources: [],
      webSources: [],
      suggestSolver: false,
      verification: {
        status: guardrail.action === 'escalate' ? 'escalated' : 'blocked',
        groundednessScore: 1,
        citationPrecision: 1,
        validCitations: [],
        invalidCitations: [],
        unsupportedNumericClaims: [],
        guardrailSafe: true,
        warnings: [],
      },
      pipelineTrace,
    };
  }

  // Stage 1: Query Contextualizer + Prompt Parts (in parallel)
  const rewriteSpan = trace.startSpan('query_contextualize');
  const [rewriteResult, promptParts] = await Promise.all([
    contextualizeQuery(query, conversationHistory, opts.rewriterOpts || {}),
    (opts.buildPromptParts || buildPromptParts)(query, docId, conversationHistory, userId),
  ]);
  rewriteSpan.end({ wasRewritten: rewriteResult.wasRewritten, reason: rewriteResult.reason });

  // Stage 2: Bounded Agentic Hybrid Retrieval (Fast vs Decompose+Parallel -> RRF -> CRAG Retry)
  const retrievalSpan = trace.startSpan('agentic_hybrid_retrieval');
  const retrieval = await runAgenticRetrieval({
    query,
    rewrittenQuery: rewriteResult.rewrittenQuery,
    docId,
    conversationHistory,
    userId,
    topK: opts.topK || 8,
    deps: opts.retrievalDeps || {},
    opts: opts.agentOpts || {},
  });
  retrievalSpan.end({
    confidence: retrieval.confidence,
    signalCounts: retrieval.signalCounts,
    candidateCount: retrieval.candidates.length,
    agentMode: retrieval.agentMode,
    retried: retrieval.retried,
  });
  trace.record('retrieval', {
    confidence: retrieval.confidence,
    signalCounts: retrieval.signalCounts,
    candidateCount: retrieval.candidates.length,
    rewrittenQuery: rewriteResult.wasRewritten ? rewriteResult.rewrittenQuery : undefined,
  });
  trace.record('agent', {
    mode: retrieval.agentMode,
    subQueries: retrieval.subQueries,
    retried: retrieval.retried,
    steps: retrieval.agentSteps,
  });

  const useWeb = shouldUseWebSearch(query);

  // CRAG Abstention Gate: if no materials matched AND web search isn't warranted, abstain cleanly
  if (retrieval.candidates.length === 0 && !useWeb) {
    const abstentionAnswer =
      "I couldn't find relevant information in your study materials to answer this question. " +
      'Try uploading more documents, selecting a specific document, or rephrasing your question.';
    const verification = verifyGroundedResponse(abstentionAnswer, [], { query });
    const pipelineTrace = trace.finish({ shortCircuited: true, verification });
    return {
      shortCircuit: true,
      answer: abstentionAnswer,
      sources: [],
      webSources: [],
      suggestSolver: looksLikeProblem(query),
      verification,
      agentTrace: {
        mode: retrieval.agentMode,
        subQueries: retrieval.subQueries,
        retried: retrieval.retried,
        selfCorrected: false,
        steps: retrieval.agentSteps,
      },
      pipelineTrace,
    };
  }

  // Stage 3: Smart Context Packing & Prompt Construction
  const packSpan = trace.startSpan('context_pack');
  const { context, sources } = buildGroundedContext(retrieval.candidates, retrieval.docMap, {
    budgetChars: 30000,
  });
  const sourceTexts = retrieval.candidates.map(c => c.text || '');
  const prompt = buildGroundedPrompt({
    query,
    context: context || '[No matching excerpts found in uploaded study materials.]',
    promptParts,
    useWeb,
    confidence: retrieval.confidence,
  });
  const cachedPrompt = buildCachedPrompt({ query, promptParts });
  packSpan.end({ sourceCount: sources.length, promptChars: prompt.length });

  return {
    shortCircuit: false,
    trace,
    prompt,
    cachedPrompt,
    promptParts,
    context,
    sources,
    sourceTexts,
    docMap: retrieval.docMap,
    useWeb,
    suggestSolver: looksLikeProblem(query),
    confidence: retrieval.confidence,
    agentMeta: {
      mode: retrieval.agentMode,
      subQueries: retrieval.subQueries,
      retried: retrieval.retried,
      steps: retrieval.agentSteps,
    },
  };
}

/**
 * Non-streaming Hybrid Corrective RAG query.
 */
async function queryWithRAG(query, docId = null, conversationHistory = [], userId = null, opts = {}) {
  const prep = await prepareRAGExecution(query, docId, conversationHistory, userId, opts);
  if (prep.shortCircuit) {
    return {
      answer: prep.answer,
      sources: prep.sources,
      webSources: prep.webSources,
      suggestSolver: prep.suggestSolver,
      verification: prep.verification,
      agentTrace: prep.agentTrace || null,
      pipelineTrace: prep.pipelineTrace,
    };
  }

  const { trace, prompt, cachedPrompt, context, sources, sourceTexts, docMap, useWeb, suggestSolver, agentMeta } = prep;
  const role = agentMeta.mode === 'agentic' ? 'reasoning' : 'agent';
  const genSpan = trace.startSpan('generate', { role, useWeb });

  let answerText = '';
  let webSources = [];
  let llmMeta = { provider: 'custom', model: 'custom', callLog: [] };

  if (typeof opts.generateFn === 'function') {
    answerText = await opts.generateFn(prompt);
  } else {
    const docMeta = docId ? (docMap.get(docId) || await vectorStore.getDocument(docId)) : null;
    const cache = docId ? await getOrCreateGeminiCache(docId, docMeta) : null;
    const routerRes = await generateWithRouter({
      role,
      prompt: cache ? cachedPrompt : prompt,
      useWeb,
      cachedContent: cache ? cache.name : null,
      providersOverride: opts.providersOverride || null,
    });
    answerText = routerRes.text;
    webSources = routerRes.webSources || [];
    llmMeta = { provider: routerRes.provider, model: routerRes.model, callLog: routerRes.callLog };
  }

  genSpan.end({ responseChars: answerText.length, provider: llmMeta.provider, model: llmMeta.model });
  trace.record('llm', llmMeta);

  // Stage 5: Post-generation grounding & hallucination verification + Self-RAG bounded repair
  const verifySpan = trace.startSpan('verify');
  let verification = verifyGroundedResponse(answerText, sources, { sourceTexts, query });
  const repairResult = await runSelfRAGRepair({
    query,
    draftAnswer: answerText,
    verification,
    context,
    sources,
    sourceTexts,
    opts: opts.agentOpts || {},
  });
  answerText = repairResult.answer;
  verification = repairResult.verification;
  if (repairResult.step) {
    agentMeta.steps.push({ step: agentMeta.steps.length + 1, ...repairResult.step });
  }
  verifySpan.end({
    status: verification.status,
    score: verification.groundednessScore,
    selfCorrected: repairResult.selfCorrected,
  });

  const agentTrace = {
    ...agentMeta,
    provider: llmMeta.provider,
    model: llmMeta.model,
    selfCorrected: repairResult.selfCorrected,
  };
  const pipelineTrace = trace.finish({ verification, agent: agentTrace });

  return {
    answer: answerText,
    sources,
    webSources,
    suggestSolver,
    verification,
    agentTrace,
    pipelineTrace,
  };
}

/**
 * Streaming Hybrid Corrective RAG query (SSE).
 * Uniformly streams single-doc, multi-doc, and vector-only paths.
 *
 * @yields {{ type: 'text', text: string } | { type: 'done', sources: Array, webSources: Array, suggestSolver: boolean, verification: object, pipelineTrace: object }}
 */
async function* queryWithRAGStream(query, docId = null, conversationHistory = [], userId = null, opts = {}) {
  const prep = await prepareRAGExecution(query, docId, conversationHistory, userId, opts);
  if (prep.shortCircuit) {
    yield { type: 'text', text: prep.answer };
    yield {
      type: 'done',
      sources: prep.sources,
      webSources: prep.webSources,
      suggestSolver: prep.suggestSolver,
      verification: prep.verification,
      agentTrace: prep.agentTrace || null,
      pipelineTrace: prep.pipelineTrace,
    };
    return;
  }

  const { trace, prompt, cachedPrompt, context, sources, sourceTexts, docMap, useWeb, suggestSolver, agentMeta } = prep;
  const role = agentMeta.mode === 'agentic' ? 'reasoning' : 'agent';
  const genSpan = trace.startSpan('generate_stream', { role, useWeb });

  let fullText = '';
  let webSources = [];
  let llmMeta = { provider: 'custom', model: 'custom', callLog: [] };

  try {
    if (typeof opts.streamFn === 'function') {
      for await (const chunkText of opts.streamFn(prompt)) {
        if (chunkText) {
          fullText += chunkText;
          yield { type: 'text', text: chunkText };
        }
      }
    } else {
      const docMeta = docId ? (docMap.get(docId) || await vectorStore.getDocument(docId)) : null;
      const cache = docId ? await getOrCreateGeminiCache(docId, docMeta) : null;

      for await (const ev of streamWithRouter({
        role,
        prompt: cache ? cachedPrompt : prompt,
        useWeb,
        cachedContent: cache ? cache.name : null,
        providersOverride: opts.providersOverride || null,
      })) {
        if (ev.type === 'text' && ev.text) {
          fullText += ev.text;
          yield { type: 'text', text: ev.text };
        } else if (ev.type === 'meta') {
          webSources = ev.webSources || [];
          llmMeta = { provider: ev.provider, model: ev.model, callLog: ev.callLog };
        }
      }
    }
  } catch (err) {
    // Non-streaming router fallback if streaming fails before emitting tokens
    if (!fullText) {
      const routerRes = await generateWithRouter({
        role,
        prompt,
        useWeb,
        providersOverride: opts.providersOverride || null,
      });
      fullText = routerRes.text;
      webSources = routerRes.webSources || [];
      llmMeta = { provider: routerRes.provider, model: routerRes.model, callLog: routerRes.callLog };
      yield { type: 'text', text: fullText };
    } else {
      throw err;
    }
  }

  genSpan.end({ responseChars: fullText.length, provider: llmMeta.provider, model: llmMeta.model });
  trace.record('llm', llmMeta);

  const verifySpan = trace.startSpan('verify');
  let verification = verifyGroundedResponse(fullText, sources, { sourceTexts, query });
  const repairResult = await runSelfRAGRepair({
    query,
    draftAnswer: fullText,
    verification,
    context,
    sources,
    sourceTexts,
    opts: opts.agentOpts || {},
  });
  if (repairResult.selfCorrected) {
    fullText = repairResult.answer;
    verification = repairResult.verification;
    if (repairResult.step) {
      agentMeta.steps.push({ step: agentMeta.steps.length + 1, ...repairResult.step });
    }
    yield {
      type: 'correction',
      text: fullText,
      verification,
    };
  }
  verifySpan.end({
    status: verification.status,
    score: verification.groundednessScore,
    selfCorrected: repairResult.selfCorrected,
  });

  const agentTrace = {
    ...agentMeta,
    provider: llmMeta.provider,
    model: llmMeta.model,
    selfCorrected: repairResult.selfCorrected,
  };
  const pipelineTrace = trace.finish({ verification, agent: agentTrace });

  yield {
    type: 'done',
    sources: sources || [],
    webSources,
    suggestSolver: suggestSolver || false,
    verification,
    agentTrace,
    pipelineTrace,
  };
}

/**
 * Build common prompt parts in parallel.
 */
async function buildPromptParts(query, docId, conversationHistory, userId = null) {
  const { buildLearningStyleSection, buildPaceSection } = require('../utils/prompts');

  const [teachingLevel, weakTopicRows, resourceContext, learningStyle, learningPace] = await Promise.all([
    getUserTeachingLevel(userId),
    getWeakTopics(5, 0.6, userId),
    fetchResourceContext(docId),
    getEffectiveLearningStyle(userId),
    getEffectiveLearningPace(userId),
  ]);

  const teachingHint = getTeachingHint(teachingLevel);
  const learningStyleHint = buildLearningStyleSection(learningStyle);
  const paceHint = buildPaceSection(learningPace);

  const weakTopicNames = weakTopicRows.map(r => r.topic);
  let weakTopicHint = '';
  if (weakTopicNames.length > 0) {
    weakTopicHint = `\n\nNote: The student has been struggling with these topics: ${weakTopicNames.join(', ')}. If relevant to their question, provide extra clarity on these areas.\n`;
  }

  let conversationContext = '';
  if (conversationHistory.length > 0) {
    const recentHistory = conversationHistory.slice(-3);
    conversationContext = '\nRecent conversation:\n' +
      recentHistory.map(msg => {
        const answer = msg.answer?.length > 500 ? msg.answer.slice(0, 500) + '...' : (msg.answer || '');
        return `Student: ${msg.query}\nTutor: ${answer}`;
      }).join('\n\n') + '\n\n';
  }

  return { teachingHint, conversationContext, weakTopicHint, resourceContext, learningStyleHint, paceHint };
}

async function fetchResourceContext(docId) {
  if (!docId) return '';
  try {
    const { getResourcesByDocument } = require('./webResearchService');
    const resources = await getResourcesByDocument(docId);
    if (resources.length > 0) {
      return '\n\n[SUPPLEMENTARY — lower priority than the study materials above]\n' +
        'The following are optional external resources for further reading only:\n' +
        resources.slice(0, 5).map(r =>
          `- ${r.title} (${r.resourceType})${r.url ? ': ' + r.url : ''} — ${r.snippet || ''}`
        ).join('\n');
    }
  } catch {
    // Non-blocking
  }
  return '';
}

async function explainSimply(lessonContent, userQuestion = '', userId = null) {
  const { EXPLAIN_SIMPLY_PROMPT, buildInterestsSection } = require('../utils/prompts');
  const { getUserInterests, getUserProfile, getUserTeachingLevel } = require('./userProfileService');

  const [profile, interests, teachingLevel] = await Promise.all([
    getUserProfile(userId),
    getUserInterests(userId),
    getUserTeachingLevel(userId),
  ]);

  const studentName = profile?.first_name || profile?.full_name?.split(' ')[0] || 'there';
  const studentAge = profile?.age ? String(profile.age) : 'Not provided';

  const prompt = EXPLAIN_SIMPLY_PROMPT
    .replace('{student_name}', studentName)
    .replace('{student_age}', studentAge)
    .replace('{teaching_level}', teachingLevel || 'intermediate')
    .replace('{lesson_content}', lessonContent)
    .replace('{user_question}', userQuestion || 'No specific question provided')
    .replace('{interests_section}', buildInterestsSection(interests, teachingLevel) || '');

  const result = await withRetryOnRateLimit(async () => {
    const model = getGenerativeModel('standard');
    return model.generateContent(prompt);
  }, 3, 0);
  return result.response.text();
}

function getTeachingHint(level) {
  switch (level) {
    case 'dummy':
      return 'The student learns best with very simple language, everyday analogies, and step-by-step explanations. Avoid technical jargon.';
    case 'beginner':
      return 'The student is a beginner. Use clear, simple language. Define technical terms when you use them. Provide plenty of examples.';
    case 'advanced':
      return 'The student has strong foundational knowledge. You can use technical language freely, discuss nuances, and cover advanced implications.';
    default:
      return 'Use standard academic language with a balanced level of depth.';
  }
}

function looksLikeProblem(query) {
  const problemIndicators = [
    /\bsolve\b/i, /\bcalculate\b/i, /\bcompute\b/i, /\bderive\b/i, /\bprove\b/i,
    /\bfind the value\b/i, /\bwrite (?:a |the )?(?:code|program|function|script)\b/i,
    /\bimplement\b/i, /\d\s*[\+\-\*\/\=]\s*\d/,
    /\b(?:integral|derivative|limit|equation|formula)\b/i,
    /\bbalance the (?:equation|reaction)\b/i, /\bhow (?:many|much|far|long|fast)\b.*\?/i,
    /\bstep.by.step\b/i, /\bsimplify\b/i, /\bfactor(?:ize|ise)?\b/i, /\bconvert\b.*\bto\b/i,
  ];
  return problemIndicators.some(pattern => pattern.test(query));
}

const _tutorGreetingCache = new Map();
const TUTOR_GREETING_TTL_MS = 10 * 60_000;

async function tutorGreeting(moduleContent, moduleTitle, moduleTopic, userId) {
  const cacheKey = `${userId || 'anon'}::${moduleTitle || ''}::${moduleTopic || ''}`;
  const cached = _tutorGreetingCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < TUTOR_GREETING_TTL_MS) {
    return cached.text;
  }

  const { TUTOR_GREETING_PROMPT } = require('../utils/prompts');

  const profile = await getUserProfile(userId);
  const studentName = profile?.first_name || profile?.full_name?.split(' ')[0] || '';

  const prompt = TUTOR_GREETING_PROMPT
    .replace(/{student_name}/g, studentName || 'there')
    .replace('{module_title}', moduleTitle || 'this lesson')
    .replace('{module_topic}', moduleTopic || 'this topic');

  const res = await generateWithRouter({ role: 'fast', prompt });
  const text = res.text;
  if (_tutorGreetingCache.size >= 200) {
    _tutorGreetingCache.delete(_tutorGreetingCache.keys().next().value);
  }
  _tutorGreetingCache.set(cacheKey, { text, ts: Date.now() });
  return text;
}

const TUTOR_CONTENT_CHAR_LIMIT = 12000;
const TUTOR_HISTORY_MAX_TURNS = 8;
const TUTOR_HISTORY_TURN_CHAR_LIMIT = 400;

/**
 * Shared prompt builder for both `tutorChat` and `tutorChatStream`.
 * Trims moduleContent (12K chars at sentence boundary) and caps conversation
 * history (last 8 turns, 400 chars each) to minimize LLM prefill latency.
 */
async function prepareTutorChatPrompt(moduleContent, moduleTitle, moduleTopic, message, conversationHistory, userId, opts = {}) {
  const { TUTOR_CHAT_PROMPT, buildInterestsSection, buildLearningStyleSection, buildPaceSection } = require('../utils/prompts');

  const [profile, interests, teachingLevel, weakTopicRows, learningStyle, learningPace] = opts.profileParts
    ? [
        opts.profileParts.profile || null,
        opts.profileParts.interests || [],
        opts.profileParts.teachingLevel || 'intermediate',
        opts.profileParts.weakTopicRows || [],
        opts.profileParts.learningStyle || null,
        opts.profileParts.learningPace || null,
      ]
    : await Promise.all([
        getUserProfile(userId).catch(() => null),
        getUserInterests(userId).catch(() => []),
        getUserTeachingLevel(userId).catch(() => 'intermediate'),
        getWeakTopics(5, 0.6, userId).catch(() => []),
        getEffectiveLearningStyle(userId).catch(() => null),
        getEffectiveLearningPace(userId).catch(() => null),
      ]);

  const studentName = profile?.first_name || profile?.full_name?.split(' ')[0] || '';
  const studentAge = profile?.age || '';

  const interestsSection = buildInterestsSection(interests, teachingLevel);
  const learningStyleSection = buildLearningStyleSection(learningStyle);
  const paceSection = buildPaceSection(learningPace);

  const weakTopicNames = weakTopicRows.map(r => r.topic);
  let weakTopicsSection = '';
  if (weakTopicNames.length > 0) {
    weakTopicsSection = `The student has been struggling with these topics: ${weakTopicNames.join(', ')}. Give extra care and patience when these come up.`;
  }

  let historyText = '';
  if (Array.isArray(conversationHistory) && conversationHistory.length > 0) {
    historyText = conversationHistory
      .slice(-TUTOR_HISTORY_MAX_TURNS)
      .map(entry => {
        const speaker = entry.role === 'student' ? 'Student' : 'Sage';
        const txt = String(entry.text || '');
        const trimmed = txt.length > TUTOR_HISTORY_TURN_CHAR_LIMIT
          ? txt.slice(0, TUTOR_HISTORY_TURN_CHAR_LIMIT) + '...'
          : txt;
        return `${speaker}: ${trimmed}`;
      })
      .join('\n');
  }

  const urlRegex = /https?:\/\/[^\s<>"')\]]+/gi;
  const pastedUrls = (message.match(urlRegex) || []).slice(0, 3);
  let fetchedContent = '';
  const fetchedSources = [];

  if (pastedUrls.length > 0) {
    const { extractContentFromUrl } = require('./webScrapingService');
    const fetches = await Promise.allSettled(
      pastedUrls.map(async (url) => {
        try {
          const result = await extractContentFromUrl(url);
          const title = result.metadata?.title || url;
          const text = result.text.length > 4000
            ? result.text.slice(0, 4000) + '\n\n[... content truncated for length]'
            : result.text;
          return { url, title, text };
        } catch (err) {
          console.warn(`[TutorChat] Failed to fetch URL ${url}: ${err.message}`);
          return { url, title: url, text: null, error: err.message };
        }
      })
    );

    for (const result of fetches) {
      if (result.status === 'fulfilled' && result.value.text) {
        const { url, title, text } = result.value;
        fetchedContent += `\n\n--- Content from: ${title} (${url}) ---\n${text}\n--- End of fetched content ---\n`;
        fetchedSources.push({ url, title });
      }
    }
  }

  const fetchedContentHint = fetchedContent
    ? `\n\nThe student pasted URL(s) in their message. Here is the content fetched from those pages — use it to answer their question:\n${fetchedContent}`
    : '';

  const useWeb = shouldUseWebSearch(message) || pastedUrls.length > 0;

  const webSearchHint = useWeb && !fetchedContent
    ? `\n\nIMPORTANT: The student's question may benefit from current, real-time information. You have access to web search. After grounding your answer in the lesson content, you may supplement with authoritative web sources (e.g., current guidelines, recent studies, drug data). Clearly label any web-sourced information with "🌐 Web Source:" so the student knows what came from the web versus their lesson.`
    : '';

  const trimmedModuleContent = truncateAtSentenceBoundary(moduleContent || '', TUTOR_CONTENT_CHAR_LIMIT);
  const tutorDepthSection = getTutorDepthSection(trimmedModuleContent);

  const prompt = TUTOR_CHAT_PROMPT
    .replace('{student_name}', studentName || 'there')
    .replace('{student_age}', studentAge ? `${studentAge}` : 'Not provided')
    .replace('{teaching_level}', teachingLevel)
    .replace('{interests_section}', interestsSection || '')
    .replace('{learning_style_section}', learningStyleSection)
    .replace('{pace_section}', paceSection)
    .replace('{weak_topics_section}', weakTopicsSection)
    .replace('{pedagogy_section}', PEDAGOGY_CORE)
    .replace('{focus_section}', buildFocusSection(opts.focusMode))
    .replace('{mission_section}', buildMissionSection(opts.mission))
    .replace('{learner_state_section}', buildLearnerStateSection(opts.learnerState))
    .replace('{tutor_depth_section}', tutorDepthSection)
    .replace('{module_title}', moduleTitle || 'this lesson')
    .replace('{module_topic}', moduleTopic || 'this topic')
    .replace('{module_content}', trimmedModuleContent)
    .replace('{conversation_history}', historyText || '(This is the start of the conversation)')
    .replace('{student_message}', message + fetchedContentHint + webSearchHint);

  return { prompt, useWeb, fetchedSources };
}

async function tutorChat(moduleContent, moduleTitle, moduleTopic, message, conversationHistory, userId, opts = {}) {
  const { prompt, useWeb, fetchedSources } = await prepareTutorChatPrompt(
    moduleContent, moduleTitle, moduleTopic, message, conversationHistory, userId, opts,
  );

  const routerRes = await generateWithRouter({
    role: 'agent',
    prompt,
    useWeb,
    providersOverride: opts.providersOverride || null,
  });

  const webSources = [
    ...(routerRes.webSources || []),
    ...fetchedSources,
  ];

  return { reply: routerRes.text, webSources, provider: routerRes.provider, model: routerRes.model };
}

/**
 * Streaming Sage tutor chat (SSE).
 * Yields `{ type: 'text', text }` chunks as they arrive and `{ type: 'done', webSources, provider, model }`.
 */
async function* tutorChatStream(moduleContent, moduleTitle, moduleTopic, message, conversationHistory, userId, opts = {}) {
  const { prompt, useWeb, fetchedSources } = await prepareTutorChatPrompt(
    moduleContent, moduleTitle, moduleTopic, message, conversationHistory, userId, opts,
  );

  let meta = { provider: 'custom', model: 'custom', webSources: [] };

  if (typeof opts.streamFn === 'function') {
    for await (const chunk of opts.streamFn(prompt)) {
      if (chunk) yield { type: 'text', text: chunk };
    }
  } else {
    for await (const ev of streamWithRouter({
      role: 'agent',
      prompt,
      useWeb,
      providersOverride: opts.providersOverride || null,
    })) {
      if (ev.type === 'text' && ev.text) {
        yield { type: 'text', text: ev.text };
      } else if (ev.type === 'meta') {
        meta = ev;
      }
    }
  }

  const webSources = [
    ...(meta.webSources || []),
    ...fetchedSources,
  ];

  yield {
    type: 'done',
    webSources,
    provider: meta.provider,
    model: meta.model,
  };
}

module.exports = { queryWithRAG, queryWithRAGStream, explainSimply, tutorGreeting, tutorChat, tutorChatStream };
