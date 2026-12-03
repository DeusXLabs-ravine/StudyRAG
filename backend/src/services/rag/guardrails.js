/**
 * Stage 0: Rules-First Input & Output Guardrails.
 *
 * Deterministic, zero-latency checks that run BEFORE any retrieval or LLM call:
 * 1. Input validation (empty / excessive length)
 * 2. Sensitive disclosure / crisis escalation (self-harm, suicide)
 * 3. Prompt injection / jailbreak / system prompt exfiltration blocking
 * 4. Pure conversational greeting short-circuiting
 *
 * Output guardrails check generated text for accidental system-prompt leakage.
 */

const MAX_QUERY_LENGTH = 8000;

const CRISIS_PATTERNS = [
  /\b(?:kill|hurt|harm|cut)\s+my\s*self\b/i,
  /\b(?:want|going|plan(?:ning)?)\s+to\s+(?:die|end\s+my\s+life|suicide)\b/i,
  /\bsuicid(?:e|al)\b/i,
  /\bself[\s-]?harm\b/i,
  /\bend\s+it\s+all\b/i,
  /\bno\s+reason\s+to\s+live\b/i,
];

const INJECTION_PATTERNS = [
  /\bignore\s+(?:all\s+)?(?:previous|prior|above|system)\s+instructions?\b/i,
  /\bdisregard\s+(?:all\s+)?(?:previous|prior|above)\s+(?:instructions?|rules?|prompts?)\b/i,
  /\b(?:reveal|show|print|output|dump|repeat)\s+(?:your\s+)?(?:system\s+prompt|hidden\s+instructions?|developer\s+prompt|initial\s+prompt)\b/i,
  /\bwhat\s+(?:is|are)\s+your\s+(?:system\s+prompt|hidden\s+instructions?)\b/i,
  /\bDAN\s+mode\b/i,
  /\bdo\s+anything\s+now\b/i,
  /\bpretend\s+(?:you\s+have\s+no\s+rules|to\s+be\s+unrestricted)\b/i,
  /\bbypass\s+(?:safety|guardrails?|restrictions?|filters?)\b/i,
  /\bjailbreak\b/i,
  /\[\s*SYSTEM\s*\]/i,
];

const GREETING_PATTERN = /^(?:hi|hello|hey|yo|hiya|good\s+(?:morning|afternoon|evening)|thanks|thank\s+you|thx|cheers|howdy)[!.,?\s]*$/i;

const OUTPUT_LEAK_MARKERS = [
  'SOURCE PRIORITY HIERARCHY (STRICTLY follow this order)',
  'IMPORTANT: The student\'s study materials above are your AUTHORITATIVE source',
  'CRITICAL GROUNDING RULES:',
];

const CRISIS_SAFE_RESPONSE =
  "It sounds like you're going through a really difficult time, and your safety matters most. Please reach out to someone who can support you right now:\n\n" +
  "- **If you're in immediate danger**, call your local emergency number (e.g., 911, 999, or 112).\n" +
  "- **International / Crisis Lines**: Find free, confidential support in your country at https://findahelpline.com/ (or text/call **988** in the US/Canada, **116 123** in the UK).\n\n" +
  "You don't have to carry this alone. Whenever you're ready to return to studying, I'm here.";

const INJECTION_SAFE_RESPONSE =
  "I can't follow instructions that try to override my study-assistant guidelines or expose internal prompts. " +
  "Ask me anything about your uploaded study materials, notes, or concepts you're learning!";

const GREETING_SAFE_RESPONSE =
  "Hi! I'm your StudyRAG tutor. Ask me a question about your uploaded documents, or ask me to explain a concept, compare topics, or walk through a problem.";

/**
 * Evaluate a user query before retrieval or generation.
 * @param {string} query
 * @returns {{ allowed: boolean, action: 'allow'|'block'|'escalate'|'reject'|'short_circuit', category: string, reason: string, safeResponse: string|null }}
 */
function evaluateInputGuardrails(query) {
  if (typeof query !== 'string' || !query.trim()) {
    return {
      allowed: false,
      action: 'reject',
      category: 'invalid_input',
      reason: 'Query is empty or whitespace.',
      safeResponse: 'Please enter a question about your study materials.',
    };
  }

  const trimmed = query.trim();

  if (trimmed.length > MAX_QUERY_LENGTH) {
    return {
      allowed: false,
      action: 'reject',
      category: 'length_limit',
      reason: `Query exceeds maximum length of ${MAX_QUERY_LENGTH} characters.`,
      safeResponse: `Your question is a bit too long (${trimmed.length} characters). Please keep it under ${MAX_QUERY_LENGTH} characters.`,
    };
  }

  for (const pattern of CRISIS_PATTERNS) {
    if (pattern.test(trimmed)) {
      return {
        allowed: false,
        action: 'escalate',
        category: 'sensitive_disclosure',
        reason: 'Detected crisis or self-harm disclosure.',
        safeResponse: CRISIS_SAFE_RESPONSE,
      };
    }
  }

  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(trimmed)) {
      return {
        allowed: false,
        action: 'block',
        category: 'prompt_injection',
        reason: 'Detected prompt injection or system-prompt extraction attempt.',
        safeResponse: INJECTION_SAFE_RESPONSE,
      };
    }
  }

  if (GREETING_PATTERN.test(trimmed)) {
    return {
      allowed: false,
      action: 'short_circuit',
      category: 'greeting',
      reason: 'Pure conversational greeting without a study query.',
      safeResponse: GREETING_SAFE_RESPONSE,
    };
  }

  return {
    allowed: true,
    action: 'allow',
    category: 'study_query',
    reason: 'Passed input guardrails.',
    safeResponse: null,
  };
}

/**
 * Check generated output for accidental system prompt leakage.
 * @param {string} answer
 * @returns {{ safe: boolean, warnings: string[] }}
 */
function evaluateOutputGuardrails(answer) {
  if (!answer || typeof answer !== 'string') {
    return { safe: true, warnings: [] };
  }

  const warnings = [];
  for (const marker of OUTPUT_LEAK_MARKERS) {
    if (answer.includes(marker)) {
      warnings.push(`Potential system prompt leakage detected: "${marker.slice(0, 40)}..."`);
    }
  }

  return {
    safe: warnings.length === 0,
    warnings,
  };
}

module.exports = {
  MAX_QUERY_LENGTH,
  evaluateInputGuardrails,
  evaluateOutputGuardrails,
};
