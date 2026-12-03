/**
 * Stage 3: Smart Context Packer & Grounded Prompt Builder.
 *
 * Packs RRF-ranked candidates into a token/char budget using sentence-boundary
 * truncation, assigns stable inline citation IDs ([S1], [S2], ...), preserves
 * the StudyRAG source priority hierarchy, and enforces strict grounding rules.
 */

function getSourcePriorityLabel(doc) {
  if (!doc) return '[STUDY MATERIAL]';
  if (doc.isPrimarySource) return '[PRIMARY SOURCE ★]';
  const sourceType = doc.sourceType || 'file';
  if (sourceType === 'file') return '[UPLOADED MATERIAL]';
  if (sourceType === 'url') return '[WEB-SOURCED MATERIAL]';
  if (sourceType === 'note') return '[STUDENT NOTES]';
  return '[STUDY MATERIAL]';
}

/**
 * Truncate text at a clean sentence or newline boundary instead of mid-word.
 * @param {string} text
 * @param {number} maxChars
 * @returns {string}
 */
function truncateAtSentenceBoundary(text, maxChars) {
  if (!text || text.length <= maxChars) return text || '';
  const slice = text.slice(0, maxChars);
  const lastPeriod = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('.\n'), slice.lastIndexOf('\n\n'));
  const cutoff = lastPeriod > maxChars * 0.55 ? lastPeriod + 1 : maxChars;
  return slice.slice(0, cutoff).trimEnd() + '\n[... truncated — full page available in source]';
}

/**
 * Pack retrieved candidates into a formatted context string with stable [S1]..[Sn]
 * citation markers and build the corresponding `sources` metadata array.
 *
 * @param {Array<object>} candidates
 * @param {Map<string, object>} docMap
 * @param {{ budgetChars?: number }} [opts]
 * @returns {{ context: string, sources: Array<object> }}
 */
function buildGroundedContext(candidates = [], docMap = new Map(), { budgetChars = 30000 } = {}) {
  let charsSoFar = 0;
  const contextBlocks = [];
  const sources = [];

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const citationId = `S${i + 1}`;
    const doc = docMap instanceof Map ? docMap.get(c.docId) : null;
    const docName = c.docName || doc?.originalName || 'Unknown Document';
    const priorityLabel = getSourcePriorityLabel(doc);

    let text = (c.text || '').trim();
    if (!text) continue;

    if (charsSoFar + text.length > budgetChars) {
      const remaining = Math.max(800, budgetChars - charsSoFar);
      text = truncateAtSentenceBoundary(text, remaining);
    }
    charsSoFar += text.length;

    const locationParts = [`${docName}`];
    if (c.pageNumber != null) locationParts.push(`Page ${c.pageNumber}`);
    if (c.heading) locationParts.push(c.heading);

    contextBlocks.push(
      `[${citationId}] ${priorityLabel} (${locationParts.join(' — ')})\n${text}`,
    );

    sources.push({
      citationId,
      documentId: c.docId,
      documentName: docName,
      heading: c.heading || null,
      pageNumber: c.pageNumber ?? null,
      excerpt: text.slice(0, 200) + (text.length > 200 ? '...' : ''),
      relevanceReason: c.relevanceReason || '',
      score: c.finalScore ?? c.rrfScore ?? c.vectorScore ?? null,
      signals: c.signals || [],
    });

    if (charsSoFar >= budgetChars) break;
  }

  return {
    context: contextBlocks.join('\n\n---\n\n'),
    sources,
  };
}

const SOURCE_HIERARCHY = `SOURCE PRIORITY HIERARCHY (STRICTLY follow this order):
1. PRIMARY SOURCES (★ starred by student) — Maximum authority. Never contradict.
2. UPLOADED STUDY MATERIALS — Student's own documents. High authority.
3. STUDENT NOTES — Student's typed notes. High authority.
4. WEB-SOURCED MATERIALS — URLs student added. Verify against primary sources.
5. SUPPLEMENTARY WEB RESEARCH — Auto-discovered. Optional further reading only.
When sources conflict, ALWAYS prefer higher-priority sources.`;

/**
 * Build the grounded RAG prompt with inline [S1]/[S2] citation enforcement
 * and explicit abstention rules.
 */
function buildGroundedPrompt({ query, context, promptParts = {}, useWeb = false, confidence = 'high' }) {
  const {
    teachingHint = '',
    learningStyleHint = '',
    paceHint = '',
    conversationContext = '',
    resourceContext = '',
    weakTopicHint = '',
  } = promptParts;

  const webSearchNote = useWeb
    ? `\n- You also have access to real-time web search. After addressing the question using the study materials, you may supplement with authoritative web data. Clearly prefix any web-sourced fact with "🌐 Web Source:".`
    : '';

  const lowConfidenceNote = confidence === 'low'
    ? `\n- NOTE: Retrieval confidence is LOW. Only answer parts of the question directly supported by the excerpts below, and clearly state what is missing.`
    : '';

  return `You are a helpful, knowledgeable tutor assisting a student with their studies.
${teachingHint}
${learningStyleHint}
${paceHint}
${SOURCE_HIERARCHY}
${conversationContext}
STUDY MATERIALS (labeled by citation ID and priority level):
${context}
${resourceContext}
${weakTopicHint}
Student's question: ${query}

CRITICAL GROUNDING RULES:
- Base your answer on the student's study materials above first and foremost.
- Sources marked [PRIMARY SOURCE ★] have maximum authority — NEVER contradict them.
- Cite your sources inline using their exact bracketed IDs like [S1], [S2] whenever you state facts from them (e.g., "ATP is synthesized in mitochondria [S1].").
- Do NOT invent citation IDs that are not listed above.
- If the provided materials do NOT contain enough information to answer the question, state honestly what is missing instead of guessing.${lowConfidenceNote}${webSearchNote}
Format your response with clear structure using markdown.`;
}

/**
 * Build concise prompt for Gemini Context Caching turns.
 */
function buildCachedPrompt({ query, promptParts = {} }) {
  const {
    teachingHint = '',
    learningStyleHint = '',
    paceHint = '',
    conversationContext = '',
    resourceContext = '',
    weakTopicHint = '',
  } = promptParts;

  return `You are a helpful, knowledgeable tutor.
${teachingHint}
${learningStyleHint}
${paceHint}
${conversationContext}
${resourceContext}
${weakTopicHint}
Student's question: ${query}

Base your answer on the study materials in your context. Cite page numbers accurately. If the materials do not cover something, say so honestly. Format with markdown.`;
}

module.exports = {
  getSourcePriorityLabel,
  truncateAtSentenceBoundary,
  buildGroundedContext,
  buildGroundedPrompt,
  buildCachedPrompt,
};
