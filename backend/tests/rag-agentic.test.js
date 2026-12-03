const test = require('node:test');
const assert = require('node:assert/strict');

const {
  classifyQueryComplexity,
  decomposeQuery,
  reformulateQueryForRetry,
  runAgenticRetrieval,
  runSelfRAGRepair,
} = require('../src/services/rag/agentOrchestrator');
const { verifyGroundedResponse } = require('../src/services/rag/verifier');
const ragService = require('../src/services/ragService');

test('Complexity classifier routes simple queries to fast path and multi-hop/comparative to agentic', () => {
  const simple = classifyQueryComplexity('What is ATP synthase?');
  assert.equal(simple.mode, 'fast');

  const comp = classifyQueryComplexity('Compare mitosis and meiosis in eukaryotic cells');
  assert.equal(comp.mode, 'agentic');
  assert.ok(comp.signals.includes('comparative'));

  const multiQ = classifyQueryComplexity('What is glycolysis? Where does it occur?');
  assert.equal(multiQ.mode, 'agentic');
  assert.ok(multiQ.signals.includes('multiple_questions'));

  const causal = classifyQueryComplexity('How does insulin resistance lead to hyperglycemia?');
  assert.equal(causal.mode, 'agentic');
  assert.ok(causal.signals.includes('causal_multi_hop'));
});

test('decomposeQuery splits comparative and multi-question queries deterministically', async () => {
  const compSubs = await decomposeQuery('Compare glycolysis and oxidative phosphorylation in metabolism');
  assert.equal(compSubs.length, 2);
  assert.ok(compSubs[0].toLowerCase().includes('glycolysis'));
  assert.ok(compSubs[1].toLowerCase().includes('oxidative phosphorylation'));

  const multiSubs = await decomposeQuery('What is osmosis? How does it differ from diffusion?');
  assert.equal(multiSubs.length, 2);

  const customSubs = await decomposeQuery('Complex topic', {
    decomposeFn: async () => ['sub A', 'sub B', 'sub C', 'sub D'],
  });
  assert.equal(customSubs.length, 3); // bounded to max 3
});

test('runAgenticRetrieval runs parallel sub-queries + RRF and bounded CRAG retry (max 1)', async () => {
  const pages = [
    { id: 'p1', docId: 'd1', pageNumber: 1, heading: 'Mitosis', text: 'Mitosis produces two identical diploid daughter cells.' },
    { id: 'p2', docId: 'd1', pageNumber: 2, heading: 'Meiosis', text: 'Meiosis produces four haploid gametes with genetic variation.' },
  ];

  const deps = {
    vectorStore: {
      async getDocument() { return { id: 'd1', originalName: 'Genetics.pdf', sourceType: 'file', isPrimarySource: true }; },
      async getPageIndex() { return { docId: 'd1', treeJson: { title: 'Genetics', startPage: 1, endPage: 2, children: [] }, pageCount: 2 }; },
      async getDocumentPages() { return pages; },
      async getPages(_d, nums) { return pages.filter(p => nums.includes(p.pageNumber)); },
      async search() { return []; },
    },
    searchPageIndex: async () => [{ page: 1, reason: 'tree' }],
    searchMultipleDocuments: async () => [],
  };

  const agenticRes = await runAgenticRetrieval({
    query: 'Compare mitosis and meiosis',
    docId: 'd1',
    topK: 5,
    deps,
  });

  assert.equal(agenticRes.agentMode, 'agentic');
  assert.equal(agenticRes.subQueries.length, 2);
  assert.equal(agenticRes.candidates.length, 2);
  assert.equal(agenticRes.retried, false);

  // CRAG bounded retry test: first pass returns 0 docs, retry recovers p1
  let calls = 0;
  const retryDeps = {
    ...deps,
    vectorStore: {
      ...deps.vectorStore,
      async getDocumentPages() {
        calls++;
        return calls === 1 ? [] : [pages[0]];
      },
    },
    searchPageIndex: async () => [],
  };

  const retried = await runAgenticRetrieval({
    query: 'What is the exact obscure mechanism of diploid cell division?',
    docId: 'd1',
    topK: 5,
    deps: retryDeps,
  });
  assert.equal(retried.retried, true);
  assert.equal(retried.candidates.length, 1);
  assert.equal(calls, 2); // strictly 1 initial + 1 retry

  const broadened = await reformulateQueryForRetry('Please explain the exact role of ATP');
  assert.ok(broadened.includes('atp'));
});

test('runSelfRAGRepair fixes phantom citations and unsupported numbers, skips grounded drafts', async () => {
  const sources = [
    { citationId: 'S1', documentId: 'd1', documentName: 'Bio.pdf', pageNumber: 1, excerpt: 'Mitosis produces 2 identical diploid cells.' },
  ];
  const sourceTexts = ['Mitosis produces 2 identical diploid cells during somatic cell division.'];
  const context = '[S1] (Bio.pdf — Page 1)\nMitosis produces 2 identical diploid cells during somatic cell division.';

  // Already grounded -> no-op
  const cleanDraft = 'Mitosis produces 2 identical diploid cells during somatic cell division [S1].';
  const cleanVer = verifyGroundedResponse(cleanDraft, sources, { sourceTexts });
  const noop = await runSelfRAGRepair({
    query: 'What does mitosis produce?',
    draftAnswer: cleanDraft,
    verification: cleanVer,
    context,
    sources,
    sourceTexts,
  });
  assert.equal(noop.selfCorrected, false);

  // Hallucinated draft -> repaired
  const badDraft = 'Mitosis produces 999 identical cells [S7].';
  const badVer = verifyGroundedResponse(badDraft, sources, { sourceTexts });
  const repaired = await runSelfRAGRepair({
    query: 'What does mitosis produce?',
    draftAnswer: badDraft,
    verification: badVer,
    context,
    sources,
    sourceTexts,
    opts: {
      repairFn: async () => cleanDraft,
    },
  });
  assert.equal(repaired.selfCorrected, true);
  assert.equal(repaired.verification.status, 'grounded');
  assert.ok(repaired.finalScore > repaired.initialScore);
});

test('End-to-end queryWithRAG & queryWithRAGStream emit agentTrace and correction event', async () => {
  const pages = [
    { id: 'p1', docId: 'd1', pageNumber: 1, heading: 'Kinematics', text: 'Velocity is displacement divided by time, measured in m/s.' },
    { id: 'p2', docId: 'd1', pageNumber: 2, heading: 'Acceleration', text: 'Acceleration is the rate of change of velocity, measured in m/s^2.' },
  ];
  const mockDeps = {
    vectorStore: {
      async getDocument() { return { id: 'd1', originalName: 'Physics.pdf', sourceType: 'file', isPrimarySource: true }; },
      async getPageIndex() { return { docId: 'd1', treeJson: { title: 'Physics', startPage: 1, endPage: 2, children: [] }, pageCount: 2 }; },
      async getDocumentPages() { return pages; },
      async getPages(_d, nums) { return pages.filter(p => nums.includes(p.pageNumber)); },
      async search() { return []; },
    },
    searchPageIndex: async () => [{ page: 1, reason: 'Kinematics' }],
    searchMultipleDocuments: async () => [],
  };
  const mockPromptParts = async () => ({
    teachingHint: '', conversationContext: '', weakTopicHint: '',
    resourceContext: '', learningStyleHint: '', paceHint: '',
  });

  const nonStream = await ragService.queryWithRAG('Compare velocity and acceleration', 'd1', [], 'u1', {
    retrievalDeps: mockDeps,
    buildPromptParts: mockPromptParts,
    generateFn: async () => 'Velocity is 999 m/s [S8].',
    agentOpts: {
      repairFn: async () => 'Velocity is displacement divided by time [S1], whereas acceleration is the rate of change of velocity [S2].',
    },
  });

  assert.equal(nonStream.agentTrace.mode, 'agentic');
  assert.equal(nonStream.agentTrace.selfCorrected, true);
  assert.equal(nonStream.verification.status, 'grounded');

  const events = [];
  for await (const ev of ragService.queryWithRAGStream('Compare velocity and acceleration', 'd1', [], 'u1', {
    retrievalDeps: mockDeps,
    buildPromptParts: mockPromptParts,
    streamFn: async function* () { yield 'Velocity is 999 m/s [S8].'; },
    agentOpts: {
      repairFn: async () => 'Velocity is displacement divided by time [S1], whereas acceleration is the rate of change of velocity [S2].',
    },
  })) {
    events.push(ev);
  }

  const correction = events.find(e => e.type === 'correction');
  const done = events.find(e => e.type === 'done');
  assert.ok(correction);
  assert.equal(correction.verification.status, 'grounded');
  assert.ok(done);
  assert.equal(done.agentTrace.mode, 'agentic');
  assert.equal(done.agentTrace.selfCorrected, true);
});
