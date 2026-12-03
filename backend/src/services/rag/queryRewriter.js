/**
 * Stage 1: Conversation-Aware Query Contextualizer.
 *
 * Uses a fast deterministic heuristic first so self-contained queries pay 0ms
 * overhead. Only invokes the fast_lite LLM when conversation history exists AND
 * the query contains anaphora / follow-up markers.
 */

const { generateWithRouter } = require('./llmRouter');

const FOLLOW_UP_PATTERN =
  /\b(?:it|its|that|this|they|them|their|those|these|he|she|his|her|former|latter|second|third|above|previous|same|one|ones)\b/i;

const CONTINUATION_PHRASE_PATTERN =
  /^(?:and\b|but\b|so\b|what\s+about\b|how\s+about\b|why\s+(?:does|did|is|are)\b|explain\s+(?:more|further|that|it|this)\b|elaborate\b|tell\s+me\s+more\b|give\s+(?:an\s+)?example\b|compare\s+them\b|can\s+you\s+simplify\b)/i;

/**
 * Determine whether a query needs conversation-aware rewriting before retrieval.
 * @param {string} query
 * @param {Array<{query?: string, answer?: string}>} conversationHistory
 * @returns {boolean}
 */
function needsContextualization(query, conversationHistory = []) {
  if (!query || typeof query !== 'string') return false;
  if (!Array.isArray(conversationHistory) || conversationHistory.length === 0) return false;

  const trimmed = query.trim();
  const wordCount = trimmed.split(/\s+/).filter(Boolean).length;

  if (CONTINUATION_PHRASE_PATTERN.test(trimmed)) return true;
  if (FOLLOW_UP_PATTERN.test(trimmed)) return true;
  if (wordCount <= 3) return true;

  return false;
}

/**
 * Rewrite a follow-up query into a standalone, search-optimized query.
 * Falls back safely to the original query on any error or empty response.
 *
 * @param {string} query
 * @param {Array<{query?: string, answer?: string}>} conversationHistory
 * @param {object} [opts]
 * @param {Function} [opts.llmCall] - Optional custom async (prompt) => string for testing
 * @returns {Promise<{ originalQuery: string, rewrittenQuery: string, wasRewritten: boolean, reason: string }>}
 */
async function contextualizeQuery(query, conversationHistory = [], opts = {}) {
  const originalQuery = (query || '').trim();

  if (!needsContextualization(originalQuery, conversationHistory)) {
    return {
      originalQuery,
      rewrittenQuery: originalQuery,
      wasRewritten: false,
      reason: 'self_contained',
    };
  }

  const recentTurns = conversationHistory
    .slice(-3)
    .map((turn, idx) => {
      const q = (turn.query || '').trim();
      const a = (turn.answer || '').trim().slice(0, 250);
      return `Turn ${idx + 1}:\nStudent: ${q}\nTutor: ${a}`;
    })
    .join('\n\n');

  const prompt =
    `Rewrite the student's latest follow-up question into a concise, standalone search query using the conversation history below.\n` +
    `Rules:\n` +
    `- Resolve pronouns ("it", "that", "they", "the second one") using the exact subject/topic from history.\n` +
    `- Preserve technical terms, numbers, and specific constraints.\n` +
    `- Do NOT answer the question. Output ONLY the rewritten standalone question (1 sentence, no quotes, no preamble).\n\n` +
    `Conversation history:\n${recentTurns}\n\n` +
    `Latest follow-up question: ${originalQuery}\n\n` +
    `Standalone question:`;

  try {
    let rewritten;
    if (typeof opts.llmCall === 'function') {
      rewritten = await opts.llmCall(prompt);
    } else {
      const res = await generateWithRouter({ role: 'fast', prompt });
      rewritten = res.text;
    }

    const cleaned = (rewritten || '')
      .replace(/^["'`]+|["'`]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleaned || cleaned.length < 3 || cleaned.length > 500) {
      return {
        originalQuery,
        rewrittenQuery: originalQuery,
        wasRewritten: false,
        reason: 'empty_or_invalid_rewrite',
      };
    }

    return {
      originalQuery,
      rewrittenQuery: cleaned,
      wasRewritten: cleaned.toLowerCase() !== originalQuery.toLowerCase(),
      reason: 'contextualized',
    };
  } catch (err) {
    return {
      originalQuery,
      rewrittenQuery: originalQuery,
      wasRewritten: false,
      reason: `fallback_on_error: ${err.message}`,
    };
  }
}

module.exports = {
  needsContextualization,
  contextualizeQuery,
};
