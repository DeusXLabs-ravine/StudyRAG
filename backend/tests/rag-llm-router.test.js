const test = require('node:test');
const assert = require('node:assert/strict');

const { pickNebiusModel, listNebiusModels } = require('../src/config/nebius');
const { getProviderChain, generateWithRouter, streamWithRouter } = require('../src/services/rag/llmRouter');
const ragService = require('../src/services/ragService');

test('pickNebiusModel dynamically selects Nemotron, Kimi, and DeepSeek models per role', () => {
  const liveModels = [
    'deepseek-ai/DeepSeek-R1-0528',
    'deepseek-ai/DeepSeek-V3-0324',
    'moonshotai/Kimi-K2-Instruct',
    'moonshotai/Kimi-K3',
    'nvidia/NVIDIA-Nemotron-3-Nano-30B-A3B',
    'nvidia/Nemotron-3-Ultra-550b-a55b',
    'nvidia/Nemotron-3.5-Super-VL',
    'nvidia/nemotron-3-super-120b-a12b',
  ];

  assert.equal(pickNebiusModel(liveModels, 'fast'), 'nvidia/NVIDIA-Nemotron-3-Nano-30B-A3B');
  assert.equal(pickNebiusModel(liveModels, 'agent'), 'moonshotai/Kimi-K2-Instruct');
  assert.equal(pickNebiusModel(liveModels, 'reasoning'), 'nvidia/Nemotron-3-Ultra-550b-a55b');
  assert.equal(pickNebiusModel(liveModels, 'vision'), 'nvidia/Nemotron-3.5-Super-VL');

  // If Nemotron Ultra isn't in catalog, reasoning falls back to Kimi K3 / Nemotron Super / DeepSeek
  const withoutUltra = liveModels.filter(m => !m.includes('Ultra'));
  assert.equal(pickNebiusModel(withoutUltra, 'reasoning'), 'moonshotai/Kimi-K3');
});

test('listNebiusModels fetches and caches sorted /v1/models IDs', async () => {
  let fetchCount = 0;
  const mockFetch = async () => {
    fetchCount++;
    return {
      ok: true,
      async json() {
        return {
          data: [
            { id: 'moonshotai/Kimi-K2-Instruct' },
            { id: 'nvidia/NVIDIA-Nemotron-3-Nano-30B-A3B' },
          ],
        };
      },
    };
  };

  const ids = await listNebiusModels({ refresh: true, fetchFn: mockFetch });
  assert.deepEqual(ids, [
    'moonshotai/Kimi-K2-Instruct',
    'nvidia/NVIDIA-Nemotron-3-Nano-30B-A3B',
  ]);
  assert.equal(fetchCount, 1);
});

test('getProviderChain prioritizes Gemini when web search or context cache is active', () => {
  // Teacher-side content may use every provider; student data never reaches DeepSeek (default).
  const teacher = { dataClass: 'teacher_content' };
  const custom = getProviderChain({ customChain: ['nebius', 'gemini', 'deepseek'], ...teacher });
  assert.deepEqual(custom, ['nebius', 'gemini', 'deepseek']);

  const webChain = getProviderChain({ useWeb: true, customChain: ['nebius', 'gemini', 'deepseek'], ...teacher });
  assert.deepEqual(webChain, ['gemini', 'nebius', 'deepseek']);

  const cacheChain = getProviderChain({ hasCache: true, customChain: ['nebius', 'deepseek', 'gemini'], ...teacher });
  assert.deepEqual(cacheChain, ['gemini', 'nebius', 'deepseek']);

  assert.deepEqual(
    getProviderChain({ customChain: ['nebius', 'gemini', 'deepseek'] }),
    ['nebius', 'gemini'],
    'student data (the default) must never include deepseek',
  );
});

test('generateWithRouter & streamWithRouter fall back automatically across Nebius -> Gemini -> DeepSeek', async () => {
  const providersOverride = {
    nebius: {
      isAvailable: () => true,
      async generate() { throw new Error('Nebius 503'); },
      async *stream() { throw new Error('Nebius stream 503'); },
    },
    gemini: {
      isAvailable: () => true,
      async generate() {
        return { text: 'Answer from Gemini [S1].', model: 'gemini-3.1-flash-lite', webSources: [] };
      },
      async *stream() {
        yield { type: 'text', text: 'Streamed ' };
        yield { type: 'text', text: 'from Gemini [S1].' };
        yield { type: 'meta', model: 'gemini-3.1-flash-lite', webSources: [] };
      },
    },
    deepseek: {
      isAvailable: () => true,
      async generate() { return { text: 'Answer from DeepSeek [S1].', model: 'deepseek-chat', webSources: [] }; },
      async *stream() { yield { type: 'text', text: 'DeepSeek' }; yield { type: 'meta', model: 'deepseek-chat', webSources: [] }; },
    },
  };

  const genRes = await generateWithRouter({
    role: 'agent',
    prompt: 'Explain ATP',
    customChain: ['nebius', 'gemini', 'deepseek'],
    providersOverride,
  });
  assert.equal(genRes.provider, 'gemini');
  assert.equal(genRes.model, 'gemini-3.1-flash-lite');
  assert.equal(genRes.callLog.length, 2);
  assert.equal(genRes.callLog[0].ok, false);
  assert.equal(genRes.callLog[1].ok, true);

  const chunks = [];
  let meta = null;
  for await (const ev of streamWithRouter({
    role: 'agent',
    prompt: 'Explain ATP',
    customChain: ['nebius', 'gemini', 'deepseek'],
    providersOverride,
  })) {
    if (ev.type === 'text') chunks.push(ev.text);
    if (ev.type === 'meta') meta = ev;
  }
  assert.equal(chunks.join(''), 'Streamed from Gemini [S1].');
  assert.equal(meta.provider, 'gemini');
  assert.equal(meta.callLog.length, 2);
});

test('End-to-end queryWithRAG records Nebius Kimi/Nemotron provider & model in agentTrace', async () => {
  const mockDeps = {
    vectorStore: {
      async getDocument() { return { id: 'd1', originalName: 'Bio.pdf', sourceType: 'file', isPrimarySource: true }; },
      async getPageIndex() { return { docId: 'd1', treeJson: { title: 'Bio', startPage: 1, endPage: 1, children: [] }, pageCount: 1 }; },
      async getDocumentPages() { return [{ id: 'p1', docId: 'd1', pageNumber: 1, heading: 'ATP', text: 'ATP is the primary energy currency of the cell.' }]; },
      async getPages() { return [{ id: 'p1', docId: 'd1', pageNumber: 1, heading: 'ATP', text: 'ATP is the primary energy currency of the cell.' }]; },
      async search() { return []; },
    },
    searchPageIndex: async () => [{ page: 1, reason: 'ATP' }],
    searchMultipleDocuments: async () => [],
  };
  const mockPromptParts = async () => ({
    teachingHint: '', conversationContext: '', weakTopicHint: '',
    resourceContext: '', learningStyleHint: '', paceHint: '',
  });

  const providersOverride = {
    nebius: {
      isAvailable: () => true,
      async generate() {
        return {
          text: 'ATP is the primary energy currency of the cell [S1].',
          model: 'moonshotai/Kimi-K2-Instruct',
          webSources: [],
        };
      },
    },
    gemini: { isAvailable: () => false },
    deepseek: { isAvailable: () => false },
  };

  const res = await ragService.queryWithRAG('What is ATP?', 'd1', [], 'u1', {
    retrievalDeps: mockDeps,
    buildPromptParts: mockPromptParts,
    providersOverride,
  });

  assert.equal(res.verification.status, 'grounded');
  assert.equal(res.agentTrace.provider, 'nebius');
  assert.equal(res.agentTrace.model, 'moonshotai/Kimi-K2-Instruct');
});
