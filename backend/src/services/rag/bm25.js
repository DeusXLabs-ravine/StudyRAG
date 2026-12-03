/**
 * Stage 2a: Zero-Dependency BM25 Lexical Index.
 *
 * Complements LLM Tree Navigation and Dense Vector Search by providing exact
 * keyword/formula/acronyms matching (e.g., "ATP", "pH 7.4", "mg/kg", "Page 12",
 * specific function names or drug names) that embeddings or high-level summaries
 * can miss.
 */

const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'been', 'being', 'but', 'by',
  'can', 'could', 'did', 'do', 'does', 'doing', 'done', 'for', 'from', 'had',
  'has', 'have', 'having', 'he', 'her', 'here', 'hers', 'him', 'his', 'how',
  'i', 'if', 'in', 'into', 'is', 'it', 'its', 'just', 'me', 'more', 'most',
  'my', 'no', 'nor', 'not', 'of', 'on', 'or', 'our', 'ours', 'out', 'over',
  'own', 'same', 'she', 'should', 'so', 'some', 'such', 'than', 'that', 'the',
  'their', 'theirs', 'them', 'then', 'there', 'these', 'they', 'this', 'those',
  'through', 'to', 'too', 'under', 'until', 'up', 'very', 'was', 'we', 'were',
  'what', 'when', 'where', 'which', 'while', 'who', 'whom', 'why', 'will',
  'with', 'would', 'you', 'your', 'yours',
]);

/**
 * Lightly normalize a token (lowercase + simple plural/suffix trimming for >4 char words).
 */
function normalizeToken(token) {
  if (token.length <= 3) return token;
  if (token.endsWith('ies') && token.length > 5) return token.slice(0, -3) + 'y';
  if (token.endsWith('es') && token.length > 4 && !token.endsWith('ses')) return token.slice(0, -2);
  if (token.endsWith('s') && token.length > 4 && !token.endsWith('ss')) return token.slice(0, -1);
  return token;
}

/**
 * Tokenize text into normalized content tokens while preserving alphanumeric
 * formulas and identifiers (e.g. "co2", "h2o", "atp", "ph", "vitamins").
 * @param {string} text
 * @returns {string[]}
 */
function tokenize(text) {
  if (!text || typeof text !== 'string') return [];
  const raw = text.toLowerCase().match(/[a-z0-9]+(?:[._-][a-z0-9]+)*/g) || [];
  const tokens = [];
  for (const word of raw) {
    if (word.length <= 1 && !/^[0-9]$/.test(word)) continue;
    if (STOPWORDS.has(word)) continue;
    tokens.push(normalizeToken(word));
  }
  return tokens;
}

/**
 * Build an in-memory BM25 inverted index over page/chunk documents.
 * Headings are weighted 2x to boost structural matches.
 *
 * @param {Array<{ id?: string, docId: string, pageNumber?: number, heading?: string|null, text: string }>} docs
 */
function buildBM25Index(docs = []) {
  const N = docs.length;
  const docEntries = [];
  const df = new Map();
  let totalLength = 0;

  for (let i = 0; i < N; i++) {
    const doc = docs[i];
    const bodyTokens = tokenize(doc.text || '');
    const headingTokens = tokenize(doc.heading || '');

    // Weight heading terms 2x
    const allTokens = [...bodyTokens, ...headingTokens, ...headingTokens];
    const tf = new Map();
    for (const t of allTokens) {
      tf.set(t, (tf.get(t) || 0) + 1);
    }

    for (const term of tf.keys()) {
      df.set(term, (df.get(term) || 0) + 1);
    }

    const dl = allTokens.length;
    totalLength += dl;
    docEntries.push({
      doc,
      tf,
      dl,
    });
  }

  const avgdl = N > 0 ? totalLength / N : 0;
  const idf = new Map();
  for (const [term, freq] of df.entries()) {
    // Robertson/Sparck Jones smoothed BM25 IDF (non-negative)
    idf.set(term, Math.log(1 + (N - freq + 0.5) / (freq + 0.5)));
  }

  return {
    N,
    avgdl,
    idf,
    entries: docEntries,
  };
}

/**
 * Query a BM25 index and return topK ranked results with positive scores.
 *
 * @param {ReturnType<typeof buildBM25Index>} index
 * @param {string} query
 * @param {number} [topK=10]
 * @param {{ k1?: number, b?: number }} [opts]
 * @returns {Array<object>}
 */
function searchBM25(index, query, topK = 10, { k1 = 1.5, b = 0.75 } = {}) {
  if (!index || index.N === 0 || index.avgdl === 0) return [];
  const queryTokens = [...new Set(tokenize(query))];
  if (queryTokens.length === 0) return [];

  const scored = [];
  for (const entry of index.entries) {
    let score = 0;
    const { tf, dl, doc } = entry;

    for (const term of queryTokens) {
      const termFreq = tf.get(term);
      if (!termFreq) continue;
      const termIdf = index.idf.get(term) || 0;
      const denom = termFreq + k1 * (1 - b + b * (dl / index.avgdl));
      score += termIdf * ((termFreq * (k1 + 1)) / denom);
    }

    if (score > 0) {
      scored.push({
        ...doc,
        bm25Score: Number(score.toFixed(4)),
      });
    }
  }

  scored.sort((a, b) => b.bm25Score - a.bm25Score);
  return scored.slice(0, topK).map((item, idx) => ({
    ...item,
    rank: idx + 1,
  }));
}

module.exports = {
  tokenize,
  buildBM25Index,
  searchBM25,
};
