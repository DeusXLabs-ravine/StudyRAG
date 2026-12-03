/**
 * Stage 5: Post-Generation Grounding & Hallucination Verifier.
 *
 * Deterministic, fast (<5ms) verification of every generated RAG response:
 * 1. Detects honest abstention (e.g. "not covered in your study materials")
 * 2. Validates inline citations [S1], [S2], ... against retrieved sources
 * 3. Measures lexical claim overlap between answer sentences and source texts
 * 4. Flags unsupported numeric claims (years, dosages, percentages, constants)
 * 5. Runs output guardrails (system-prompt leakage check)
 */

const { tokenize } = require('./bm25');
const { evaluateOutputGuardrails } = require('./guardrails');

const ABSTENTION_PATTERNS = [
  /\b(?:couldn't|could not|cannot|can't)\s+find\s+(?:relevant\s+)?information\b/i,
  /\bnot\s+(?:covered|mentioned|found|included|present)\s+in\s+(?:your|the)\s+(?:study\s+materials?|documents?|notes?|excerpts?|context)\b/i,
  /\b(?:do|does)\s+not\s+contain\s+(?:enough\s+)?information\b/i,
  /\binsufficient\s+information\s+in\s+(?:your|the)\s+(?:study\s+materials?|sources?)\b/i,
];

/**
 * Extract all cited source numbers from [S1], [S2], [S1, S2] patterns.
 * @param {string} answer
 * @returns {number[]}
 */
function extractCitationIndices(answer) {
  if (!answer || typeof answer !== 'string') return [];
  const indices = new Set();
  const groupRegex = /\[([^\]]*S\d+[^\]]*)\]/g;
  let match;
  while ((match = groupRegex.exec(answer)) !== null) {
    const inner = match[1];
    const numRegex = /S(\d+)/g;
    let numMatch;
    while ((numMatch = numRegex.exec(inner)) !== null) {
      indices.add(parseInt(numMatch[1], 10));
    }
  }
  return Array.from(indices).sort((a, b) => a - b);
}

/**
 * Extract significant numeric tokens (>=2 digits or decimals/percentages)
 * that are prone to hallucination if not present in source text.
 */
function extractSignificantNumbers(text) {
  if (!text) return [];
  const matches = text.match(/\b\d+(?:\.\d+)?%?(?!\w)/g) || [];
  return matches.filter(num => {
    const digitsOnly = num.replace(/[^0-9]/g, '');
    return digitsOnly.length >= 2 || num.includes('%') || num.includes('.');
  });
}

/**
 * Verify a generated answer against retrieved sources.
 *
 * @param {string} answer
 * @param {Array<object>} sources - Array of source objects (each may have `text` or `excerpt`)
 * @param {{ sourceTexts?: string[], query?: string }} [opts]
 * @returns {{
 *   status: 'grounded'|'partially_grounded'|'ungrounded'|'abstained'|'flagged',
 *   groundednessScore: number,
 *   citationPrecision: number,
 *   validCitations: number[],
 *   invalidCitations: number[],
 *   unsupportedNumericClaims: string[],
 *   guardrailSafe: boolean,
 *   warnings: string[]
 * }}
 */
function verifyGroundedResponse(answer, sources = [], opts = {}) {
  const outputCheck = evaluateOutputGuardrails(answer);
  const warnings = [...outputCheck.warnings];

  if (!outputCheck.safe) {
    return {
      status: 'flagged',
      groundednessScore: 0,
      citationPrecision: 0,
      validCitations: [],
      invalidCitations: [],
      unsupportedNumericClaims: [],
      guardrailSafe: false,
      warnings,
    };
  }

  if (!answer || typeof answer !== 'string' || !answer.trim()) {
    return {
      status: 'ungrounded',
      groundednessScore: 0,
      citationPrecision: 0,
      validCitations: [],
      invalidCitations: [],
      unsupportedNumericClaims: [],
      guardrailSafe: true,
      warnings: ['Empty response generated.'],
    };
  }

  // Check for honest abstention
  if (ABSTENTION_PATTERNS.some(p => p.test(answer))) {
    return {
      status: 'abstained',
      groundednessScore: 1,
      citationPrecision: 1,
      validCitations: [],
      invalidCitations: [],
      unsupportedNumericClaims: [],
      guardrailSafe: true,
      warnings: [],
    };
  }

  // 1. Validate citations
  const citedIndices = extractCitationIndices(answer);
  const maxSourceIdx = sources.length;
  const validCitations = citedIndices.filter(n => n >= 1 && n <= maxSourceIdx);
  const invalidCitations = citedIndices.filter(n => n < 1 || n > maxSourceIdx);

  if (invalidCitations.length > 0) {
    warnings.push(`Phantom citation(s) referenced: ${invalidCitations.map(n => `[S${n}]`).join(', ')}`);
  }

  const citationPrecision = citedIndices.length > 0
    ? Number((validCitations.length / citedIndices.length).toFixed(3))
    : (sources.length > 0 ? 0.5 : 1);

  // 2. Build source token set from full texts (preferred) or excerpts
  const rawSourceTexts = opts.sourceTexts && opts.sourceTexts.length > 0
    ? opts.sourceTexts
    : sources.map(s => s.text || s.excerpt || '');
  const combinedSourceText = rawSourceTexts.join('\n');
  const sourceTokenSet = new Set(tokenize(combinedSourceText));

  // If no sources were available at all, cannot ground against materials
  if (sourceTokenSet.size === 0) {
    return {
      status: 'ungrounded',
      groundednessScore: 0,
      citationPrecision,
      validCitations,
      invalidCitations,
      unsupportedNumericClaims: [],
      guardrailSafe: true,
      warnings: [...warnings, 'No source text available to verify claims against.'],
    };
  }

  // 3. Sentence-level claim overlap
  const cleanAnswer = answer
    .replace(/```[\s\S]*?```/g, ' ') // ignore code fences for prose overlap
    .replace(/\[S\d+(?:\s*,\s*S\d+)*\]/g, '');
  const sentences = cleanAnswer
    .split(/(?<=[.!?])\s+|\n+/)
    .map(s => s.replace(/^#+\s*|^\s*[-*]\s*/, '').trim())
    .filter(s => s.length >= 25);

  let sentenceScores = [];
  for (const sentence of sentences) {
    const tokens = tokenize(sentence);
    if (tokens.length < 3) continue;
    const matched = tokens.filter(t => sourceTokenSet.has(t)).length;
    sentenceScores.push(matched / tokens.length);
  }

  const avgOverlap = sentenceScores.length > 0
    ? sentenceScores.reduce((a, b) => a + b, 0) / sentenceScores.length
    : 0.5;

  // 4. Check numeric claims against source text
  const answerNumbers = [...new Set(extractSignificantNumbers(cleanAnswer))];
  const sourceNumbers = new Set(extractSignificantNumbers(combinedSourceText));
  const unsupportedNumericClaims = answerNumbers.filter(n => !sourceNumbers.has(n));

  if (unsupportedNumericClaims.length > 0) {
    warnings.push(`Numeric value(s) not found in retrieved sources: ${unsupportedNumericClaims.join(', ')}`);
  }

  // Compute composite groundedness score in [0, 1]
  let score = avgOverlap * 0.75 + citationPrecision * 0.25;
  if (invalidCitations.length > 0) score -= 0.2 * Math.min(2, invalidCitations.length);
  if (unsupportedNumericClaims.length > 0) score -= 0.1 * Math.min(3, unsupportedNumericClaims.length);
  score = Number(Math.max(0, Math.min(1, score)).toFixed(3));

  let status = 'ungrounded';
  if (score >= 0.52 && invalidCitations.length === 0) {
    status = 'grounded';
  } else if (score >= 0.3) {
    status = 'partially_grounded';
  }

  return {
    status,
    groundednessScore: score,
    citationPrecision,
    validCitations,
    invalidCitations,
    unsupportedNumericClaims,
    guardrailSafe: true,
    warnings,
  };
}

module.exports = {
  extractCitationIndices,
  verifyGroundedResponse,
};
