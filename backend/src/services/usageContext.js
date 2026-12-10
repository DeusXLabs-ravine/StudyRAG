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

module.exports = { runWithUsageContext, getUsageContext };
