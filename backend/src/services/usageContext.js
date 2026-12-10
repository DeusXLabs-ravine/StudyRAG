/**
 * Carries who and what an AI call is for, without changing any function
 * signature. The store follows async continuations, so background work started
 * inside a request (module generation, document processing) keeps the context.
 */
const { AsyncLocalStorage } = require('node:async_hooks');

const als = new AsyncLocalStorage();

/** Run `fn` with { userId, schoolId, feature } available to every nested call. */
function runWithUsageContext(ctx, fn) {
  const parent = als.getStore() || {};
  return als.run({ ...parent, ...ctx }, fn);
}

function getUsageContext() {
  return als.getStore() || {};
}

/**
 * Iterate an async generator with `ctx` active for every step. A plain
 * `als.run(ctx, () => gen)` would not work: the generator body runs later, on
 * each next() call, outside that callback.
 */
async function* iterateWithUsageContext(ctx, iterable) {
  const it = iterable[Symbol.asyncIterator]();
  try {
    while (true) {
      const step = await runWithUsageContext(ctx, () => it.next());
      if (step.done) return;
      yield step.value;
    }
  } finally {
    if (typeof it.return === 'function') {
      await runWithUsageContext(ctx, () => it.return());
    }
  }
}

module.exports = { runWithUsageContext, getUsageContext, iterateWithUsageContext };
