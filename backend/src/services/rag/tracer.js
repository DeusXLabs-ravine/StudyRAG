/**
 * Stage 6: Structured Pipeline Tracer (LangSmith-compatible).
 *
 * Records per-stage latency, retrieval signal counts, CRAG confidence,
 * and post-generation verification metrics for every RAG turn.
 * If LANGSMITH_API_KEY is configured, fires a non-blocking run trace to
 * LangSmith's REST ingestion API.
 */

const { v4: uuidv4 } = require('uuid');
const config = require('../../config/env');

/**
 * Create a structured trace for a single RAG pipeline execution.
 * @param {string} name
 * @param {object} [metadata]
 */
function createTrace(name, metadata = {}) {
  const traceId = uuidv4();
  const startTime = Date.now();
  const stages = [];
  const data = { ...metadata };

  function startSpan(stageName, spanMeta = {}) {
    const spanStart = Date.now();
    return {
      end(extra = {}) {
        stages.push({
          stage: stageName,
          durationMs: Date.now() - spanStart,
          ...spanMeta,
          ...extra,
        });
      },
    };
  }

  function record(key, value) {
    data[key] = value;
  }

  function finish(extra = {}) {
    const totalMs = Date.now() - startTime;
    const summary = {
      traceId,
      name,
      totalMs,
      stages,
      ...data,
      ...extra,
    };

    if (config.langsmithApiKey) {
      shipToLangSmith(summary).catch(() => {
        // Non-blocking: tracing must never affect user responses
      });
    }

    return summary;
  }

  return {
    traceId,
    startSpan,
    record,
    finish,
  };
}

async function shipToLangSmith(summary) {
  if (!config.langsmithApiKey || typeof fetch !== 'function') return;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);

  try {
    await fetch('https://api.smith.langchain.com/runs', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': config.langsmithApiKey,
      },
      body: JSON.stringify({
        id: summary.traceId,
        name: summary.name,
        run_type: 'chain',
        project_name: config.langsmithProject || 'studyrag',
        start_time: new Date(Date.now() - summary.totalMs).toISOString(),
        end_time: new Date().toISOString(),
        inputs: { query: summary.query || '', docId: summary.docId || null },
        outputs: {
          guardrail: summary.guardrail || null,
          retrieval: summary.retrieval || null,
          verification: summary.verification || null,
        },
        extra: { metadata: summary },
      }),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  createTrace,
};
