const test = require('node:test');
const assert = require('node:assert/strict');

const { deriveHeadings, claimNextModuleBatch } = require('../src/services/progressiveCourseService');
const ragService = require('../src/services/ragService');

test('deriveHeadings extracts headings from markdown/plain text when pages array is empty', () => {
  const mdText = [
    '# Chapter 1: Cellular Respiration',
    'Cells harvest chemical energy from glucose molecules in a multi-step pathway.',
    '## 1.1 Glycolysis Overview',
    'Glycolysis occurs in the cytosol.',
    '### 1.2 Citric Acid Cycle',
  ].join('\n');

  const headings = deriveHeadings([], mdText);
  assert.deepEqual(headings, [
    'Chapter 1: Cellular Respiration',
    '1.1 Glycolysis Overview',
    '1.2 Citric Acid Cycle',
  ]);
});

test('claimNextModuleBatch(docId, 1) claims only Module 1 for the fast lane', async () => {
  const rows = [
    { id: 'm1', title: 'Module 1', topic: 'T1', content: 'C1', document_id: 'd1', content_status: 'pending', order_index: 1, prioritized_at: null },
    { id: 'm2', title: 'Module 2', topic: 'T2', content: 'C2', document_id: 'd1', content_status: 'pending', order_index: 2, prioritized_at: null },
    { id: 'm3', title: 'Module 3', topic: 'T3', content: 'C3', document_id: 'd1', content_status: 'pending', order_index: 3, prioritized_at: null },
  ];

  // Minimal fake Supabase query builder supporting select/eq/order/limit/update/in
  const fakeClient = {
    from() {
      const state = { mode: 'select', limitN: 10, inIds: null };
      const chain = {
        select() { return chain; },
        eq() { return chain; },
        order() { return chain; },
        in(_col, ids) { state.inIds = ids; return chain; },
        limit(n) {
          state.limitN = n;
          return Promise.resolve({
            data: rows.filter(r => r.content_status === 'pending').slice(0, n),
          });
        },
        update(patch) {
          state.mode = 'update';
          state.patch = patch;
          return {
            in(_col, ids) {
              return {
                eq() {
                  return {
                    select() {
                      const claimed = [];
                      for (const r of rows) {
                        if (ids.includes(r.id) && r.content_status === 'pending') {
                          r.content_status = state.patch.content_status;
                          claimed.push({ id: r.id });
                        }
                      }
                      return Promise.resolve({ data: claimed });
                    },
                  };
                },
              };
            },
          };
        },
      };
      return chain;
    },
  };

  const fastClaim = await claimNextModuleBatch('d1', 1, fakeClient);
  assert.equal(fastClaim.length, 1);
  assert.equal(fastClaim[0].id, 'm1');

  const peerClaim = await claimNextModuleBatch('d1', 3, fakeClient);
  assert.equal(peerClaim.length, 2);
  assert.deepEqual(peerClaim.map(r => r.id), ['m2', 'm3']);
});

test('tutorChatStream streams incremental chunks and trims oversized moduleContent/history', async () => {
  const hugeModuleContent = 'Sentence one about ATP. '.repeat(900); // > 20,000 chars
  const longHistory = Array.from({ length: 12 }, (_, i) => ({
    role: i % 2 === 0 ? 'student' : 'tutor',
    text: `Turn ${i}: ` + 'x'.repeat(600),
  }));

  let capturedPrompt = '';
  const providersOverride = {
    nebius: {
      isAvailable: () => true,
      async *stream({ prompt }) {
        capturedPrompt = prompt;
        yield { type: 'text', text: 'ATP ' };
        yield { type: 'text', text: 'is cellular energy.' };
        yield { type: 'meta', model: 'moonshotai/Kimi-K2-Instruct', webSources: [] };
      },
    },
    gemini: { isAvailable: () => false },
    deepseek: { isAvailable: () => false },
  };

  const events = [];
  for await (const ev of ragService.tutorChatStream(
    hugeModuleContent,
    'Cellular Energy',
    'ATP',
    'What is ATP?',
    longHistory,
    null,
    {
      providersOverride,
      profileParts: {
        profile: { first_name: 'Daniel' },
        interests: [],
        teachingLevel: 'intermediate',
        weakTopicRows: [],
      },
    },
  )) {
    events.push(ev);
  }

  const textChunks = events.filter(e => e.type === 'text').map(e => e.text).join('');
  const done = events.find(e => e.type === 'done');

  assert.equal(textChunks, 'ATP is cellular energy.');
  assert.ok(done);
  assert.equal(done.provider, 'nebius');
  assert.equal(done.model, 'moonshotai/Kimi-K2-Instruct');
  // Module content should be truncated at 12K chars and history capped to last 8 turns
  assert.ok(capturedPrompt.includes('[... truncated'));
  assert.ok(!capturedPrompt.includes('Turn 0:'));
  assert.ok(capturedPrompt.includes('Turn 11:'));
});
