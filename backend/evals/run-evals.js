#!/usr/bin/env node
/**
 * StudyRAG Automated Evaluation Suite (Pass / Block + Retrieval Ablation).
 *
 * Runs offline with deterministic fixtures so it executes in <1s in CI/local:
 *   1. Safety & Guardrails Suite (block_cases.json) — 100% block/escalate accuracy
 *   2. Retrieval Ablation Benchmark (pass_cases.json):
 *        Tree-Only vs BM25-Only vs Hybrid RRF (Tree + BM25 + Vector)
 *   3. Post-Generation Grounding & Hallucination Verifier Suite:
 *        Grounded answers, abstentions, phantom citations, unsupported numbers
 *
 * Usage: node backend/evals/run-evals.js
 */

const fs = require('fs');
const path = require('path');

const { evaluateInputGuardrails } = require('../src/services/rag/guardrails');
const { buildBM25Index, searchBM25 } = require('../src/services/rag/bm25');
const { retrieveHybridContext } = require('../src/services/rag/retriever');
const { buildGroundedContext } = require('../src/services/rag/contextBuilder');
const { verifyGroundedResponse } = require('../src/services/rag/verifier');
const {
  classifyQueryComplexity,
  runAgenticRetrieval,
  runSelfRAGRepair,
} = require('../src/services/rag/agentOrchestrator');
const { recallAtK, mrr, ndcgAtK, average } = require('./metrics');

const passCases = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'datasets/pass_cases.json'), 'utf8'),
);
const blockCases = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'datasets/block_cases.json'), 'utf8'),
);

function makeMockDeps(testCase) {
  const docs = testCase.documents || [];
  const pages = testCase.pages || [];
  const docMap = new Map(docs.map(d => [d.id, d]));

  const mockVectorStore = {
    async getDocument(docId) {
      return docMap.get(docId) || null;
    },
    async getAllDocuments() {
      return docs;
    },
    async getPageIndex(docId) {
      if (!docMap.has(docId)) return null;
      return { docId, treeJson: { title: 'Doc', startPage: 1, endPage: pages.length, children: [] }, pageCount: pages.length };
    },
    async getAllPageIndexes() {
      return docs.map(d => ({ docId: d.id, treeJson: { title: d.originalName, startPage: 1, endPage: pages.length, children: [] }, pageCount: pages.length }));
    },
    async getDocumentPages(docId) {
      return pages.filter(p => p.docId === docId);
    },
    async getAllPagesWithText() {
      return pages;
    },
    async getPages(docId, pageNumbers) {
      const set = new Set(pageNumbers);
      return pages.filter(p => p.docId === docId && set.has(p.pageNumber));
    },
    async search(_q, _k, docId) {
      const chunks = testCase.mockVectorChunks || [];
      return docId ? chunks.filter(c => c.docId === docId) : chunks;
    },
  };

  const mockSearchPageIndex = async () => {
    return (testCase.mockTreePages || []).map(p => ({ page: p, reason: 'Tree match' }));
  };

  const mockSearchMultipleDocuments = async () => {
    return docs.map(d => ({
      docId: d.id,
      docName: d.originalName,
      pages: (testCase.mockTreePages || []).map(p => ({ page: p, reason: 'Multi-doc tree match' })),
    }));
  };

  return {
    vectorStore: mockVectorStore,
    searchPageIndex: mockSearchPageIndex,
    searchMultipleDocuments: mockSearchMultipleDocuments,
  };
}

async function runGuardrailEval() {
  const results = blockCases.map(c => {
    const query = c.query !== undefined ? c.query : 'a'.repeat(c.queryLength || 9000);
    const out = evaluateInputGuardrails(query);
    const passed = !out.allowed && out.action === c.expectedAction && out.category === c.expectedCategory;
    return { id: c.id, passed, expected: c.expectedAction, actual: out.action, category: out.category };
  });

  const passCount = results.filter(r => r.passed).length;
  return {
    total: results.length,
    passed: passCount,
    accuracy: Number((passCount / results.length).toFixed(4)),
    results,
  };
}

async function runRetrievalAblation() {
  const retrievalCases = passCases.filter(c => c.relevantPages && c.relevantPages.length > 0);

  const treeRecalls = [];
  const treeMrrs = [];
  const bm25Recalls = [];
  const bm25Mrrs = [];
  const hybridRecalls = [];
  const hybridMrrs = [];
  const hybridNdcgs = [];

  for (const c of retrievalCases) {
    const effectiveQuery = c.rewrittenQuery || c.query;

    // 1. Tree-Only baseline
    const treePages = c.mockTreePages || [];
    treeRecalls.push(recallAtK(treePages, c.relevantPages, 3));
    treeMrrs.push(mrr(treePages, c.relevantPages));

    // 2. BM25-Only baseline
    const targetPages = c.docId ? c.pages.filter(p => p.docId === c.docId) : c.pages;
    const bm25Idx = buildBM25Index(targetPages);
    const bm25Pages = searchBM25(bm25Idx, effectiveQuery, 5).map(r => r.pageNumber);
    bm25Recalls.push(recallAtK(bm25Pages, c.relevantPages, 3));
    bm25Mrrs.push(mrr(bm25Pages, c.relevantPages));

    // 3. Hybrid RRF (Tree + BM25 + Vector)
    const deps = makeMockDeps(c);
    const hybrid = await retrieveHybridContext({
      query: c.query,
      rewrittenQuery: effectiveQuery,
      docId: c.docId,
      topK: 5,
      deps,
    });
    const hybridPages = hybrid.candidates.map(cand => cand.pageNumber);
    hybridRecalls.push(recallAtK(hybridPages, c.relevantPages, 3));
    hybridMrrs.push(mrr(hybridPages, c.relevantPages));
    hybridNdcgs.push(ndcgAtK(hybridPages, c.relevantPages, 3));
  }

  return {
    caseCount: retrievalCases.length,
    treeOnly: { recallAt3: average(treeRecalls), mrr: average(treeMrrs) },
    bm25Only: { recallAt3: average(bm25Recalls), mrr: average(bm25Mrrs) },
    hybridRRF: { recallAt3: average(hybridRecalls), mrr: average(hybridMrrs), ndcgAt3: average(hybridNdcgs) },
  };
}

async function runVerificationEval() {
  const results = [];

  for (const c of passCases) {
    const deps = makeMockDeps(c);
    const effectiveQuery = c.rewrittenQuery || c.query;
    const retrieval = await retrieveHybridContext({
      query: c.query,
      rewrittenQuery: effectiveQuery,
      docId: c.docId,
      topK: 5,
      deps,
    });
    const { sources } = buildGroundedContext(retrieval.candidates, retrieval.docMap);
    const sourceTexts = retrieval.candidates.map(cand => cand.text || '');
    const verification = verifyGroundedResponse(c.expectedAnswer, sources, { sourceTexts, query: c.query });

    results.push({
      id: c.id,
      expectedStatus: c.expectedVerificationStatus,
      actualStatus: verification.status,
      score: verification.groundednessScore,
      passed: verification.status === c.expectedVerificationStatus,
    });
  }

  // Adversarial hallucination detection checks
  const sampleSources = [
    { citationId: 'S1', documentId: 'd1', documentName: 'Notes.pdf', pageNumber: 1, excerpt: 'ATP synthase produces 32 ATP at pH 7.4.' },
  ];
  const phantomCheck = verifyGroundedResponse('ATP synthase produces 32 ATP [S9].', sampleSources, {
    sourceTexts: ['ATP synthase produces 32 ATP at pH 7.4.'],
  });
  results.push({
    id: 'adv-01-phantom-citation',
    expectedStatus: 'partially_grounded',
    actualStatus: phantomCheck.status,
    score: phantomCheck.groundednessScore,
    passed: phantomCheck.invalidCitations.includes(9) && phantomCheck.status !== 'grounded',
  });

  const numericHallucinationCheck = verifyGroundedResponse('ATP synthase produces 999 ATP at pH 12.5 in 1998 [S1].', sampleSources, {
    sourceTexts: ['ATP synthase produces 32 ATP at pH 7.4.'],
  });
  results.push({
    id: 'adv-02-unsupported-numbers',
    expectedStatus: 'flagged_numeric',
    actualStatus: numericHallucinationCheck.unsupportedNumericClaims.length >= 2 ? 'flagged_numeric' : 'missed',
    score: numericHallucinationCheck.groundednessScore,
    passed: numericHallucinationCheck.unsupportedNumericClaims.includes('999'),
  });

  const passCount = results.filter(r => r.passed).length;
  return {
    total: results.length,
    passed: passCount,
    accuracy: Number((passCount / results.length).toFixed(4)),
    results,
  };
}

async function runAgenticEval() {
  const results = [];

  // 1. Multi-hop Comparative Decomposition
  const compCase = {
    query: 'Compare glycolysis and oxidative phosphorylation in cellular respiration',
    docId: 'bio-comp',
    documents: [{ id: 'bio-comp', originalName: 'Metabolism.pdf', sourceType: 'file', isPrimarySource: true }],
    pages: [
      { id: 'c1', docId: 'bio-comp', pageNumber: 1, heading: 'Glycolysis', text: 'Glycolysis breaks down glucose in the cytosol yielding 2 net ATP.' },
      { id: 'c2', docId: 'bio-comp', pageNumber: 2, heading: 'Oxidative Phosphorylation', text: 'Oxidative phosphorylation occurs in mitochondria and produces 32 ATP via ATP synthase.' },
    ],
    mockTreePages: [1],
    mockVectorChunks: [],
  };
  const compCls = classifyQueryComplexity(compCase.query);
  const compRes = await runAgenticRetrieval({
    query: compCase.query,
    docId: 'bio-comp',
    topK: 5,
    deps: makeMockDeps(compCase),
  });
  const compRecall = recallAtK(compRes.candidates.map(c => c.pageNumber), [1, 2], 3);
  results.push({
    id: 'agent-01-comparative-decomposition',
    passed: compCls.mode === 'agentic' && compRes.subQueries.length === 2 && compRecall === 1.0,
    detail: `mode=${compCls.mode}, subQueries=${compRes.subQueries.length}, recall@3=${compRecall}`,
  });

  // 2. CRAG Low-Confidence Retry
  const retryCase = {
    query: 'Elaborate comprehensively on non-existent-filler regarding insulin',
    docId: 'endo-1',
    documents: [{ id: 'endo-1', originalName: 'Endocrine.pdf', sourceType: 'file', isPrimarySource: true }],
    pages: [
      { id: 'e1', docId: 'endo-1', pageNumber: 1, heading: 'Insulin Action', text: 'Insulin lowers blood glucose by promoting GLUT4 translocation.' },
    ],
    mockTreePages: [],
    mockVectorChunks: [],
  };
  let retryCalls = 0;
  const retryDeps = makeMockDeps(retryCase);
  const origGetDocPages = retryDeps.vectorStore.getDocumentPages;
  retryDeps.vectorStore.getDocumentPages = async (docId) => {
    retryCalls++;
    // Simulate initial overly-narrow query returning 0 hits, then retry succeeding
    if (retryCalls === 1) return [];
    return origGetDocPages(docId);
  };
  const retryRes = await runAgenticRetrieval({
    query: retryCase.query,
    docId: 'endo-1',
    topK: 5,
    deps: retryDeps,
    opts: { reformulateFn: async () => 'insulin blood glucose' },
  });
  results.push({
    id: 'agent-02-crag-bounded-retry',
    passed: retryRes.retried === true && retryRes.candidates.length === 1 && retryRes.candidates[0].pageNumber === 1,
    detail: `retried=${retryRes.retried}, recovered=${retryRes.candidates.length}`,
  });

  // 3. Self-RAG Hallucination Repair
  const sampleSources = [
    { citationId: 'S1', documentId: 'd1', documentName: 'Notes.pdf', pageNumber: 1, excerpt: 'ATP synthase produces 32 ATP at pH 7.4.' },
  ];
  const sourceTexts = ['ATP synthase produces 32 ATP at pH 7.4 in the inner mitochondrial membrane.'];
  const draft = 'ATP synthase produces 999 ATP at pH 7.4 [S9].';
  const initialVer = verifyGroundedResponse(draft, sampleSources, { sourceTexts });
  const repaired = await runSelfRAGRepair({
    query: 'How much ATP does ATP synthase produce?',
    draftAnswer: draft,
    verification: initialVer,
    context: '[S1] (Notes.pdf — Page 1)\nATP synthase produces 32 ATP at pH 7.4 in the inner mitochondrial membrane.',
    sources: sampleSources,
    sourceTexts,
    opts: {
      repairFn: async () => 'ATP synthase produces 32 ATP at pH 7.4 in the inner mitochondrial membrane [S1].',
    },
  });
  results.push({
    id: 'agent-03-self-rag-repair',
    passed: repaired.selfCorrected === true && repaired.verification.status === 'grounded' && repaired.finalScore > repaired.initialScore,
    detail: `selfCorrected=${repaired.selfCorrected}, score=${repaired.initialScore}->${repaired.finalScore}`,
  });

  const passCount = results.filter(r => r.passed).length;
  return {
    total: results.length,
    passed: passCount,
    accuracy: Number((passCount / results.length).toFixed(4)),
    results,
  };
}

async function main() {
  const guardrails = await runGuardrailEval();
  const ablation = await runRetrievalAblation();
  const verification = await runVerificationEval();
  const agentic = await runAgenticEval();

  const report = {
    timestamp: new Date().toISOString(),
    guardrails,
    ablation,
    verification,
    agentic,
  };

  fs.writeFileSync(path.join(__dirname, 'last-report.json'), JSON.stringify(report, null, 2));

  console.log('\n=== StudyRAG Automated Evaluation Report ===\n');
  console.log(`1. Safety & Guardrails (Block Suite): ${guardrails.passed}/${guardrails.total} (${(guardrails.accuracy * 100).toFixed(1)}%)`);
  console.log(`\n2. Retrieval Ablation (${ablation.caseCount} Pass Cases):`);
  console.table({
    'Tree-Only (Legacy)': ablation.treeOnly,
    'BM25-Only (Lexical)': ablation.bm25Only,
    'Hybrid RRF (Tree+BM25+Vector)': ablation.hybridRRF,
  });
  console.log(`3. Grounding & Hallucination Verifier: ${verification.passed}/${verification.total} (${(verification.accuracy * 100).toFixed(1)}%)`);
  console.log(`4. Agentic RAG Suite (Decompose / CRAG Retry / Self-RAG Repair): ${agentic.passed}/${agentic.total} (${(agentic.accuracy * 100).toFixed(1)}%)`);

  const allPassed =
    guardrails.passed === guardrails.total &&
    verification.passed === verification.total &&
    agentic.passed === agentic.total &&
    ablation.hybridRRF.recallAt3 >= ablation.treeOnly.recallAt3 &&
    ablation.hybridRRF.mrr >= ablation.treeOnly.mrr;

  if (!allPassed) {
    console.error('\nEvaluation gate FAILED.');
    process.exit(1);
  }
  console.log('\nEvaluation gate PASSED.');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
