const { defineConfig } = require('vitest/config');

module.exports = defineConfig({
  test: {
    // Scoped to tests/ deliberately: src/services/geminiLiveProxy.test.js is a
    // pre-existing, hand-rolled script (plain node:assert + a manual runner,
    // meant to be run directly via `node`), not a vitest suite. The default
    // **/*.test.js glob would pick it up and fail with "no test suite found".
    include: ['tests/**/*.test.js'],
    // The rag-* suites use node:test (run by `npm run test:node`); vitest finds
    // no suites in them and reports a failure.
    exclude: ['tests/rag-*.test.js', '**/node_modules/**'],
  },
});
