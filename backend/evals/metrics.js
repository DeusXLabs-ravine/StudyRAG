/**
 * Automated Evaluation Metrics for StudyRAG.
 * Computes Recall@K, MRR, NDCG@K, Guardrail Pass/Block rates, and Groundedness.
 */

function recallAtK(retrievedIds, relevantIds, k = 5) {
  if (!relevantIds || relevantIds.length === 0) return 1.0; // Abstention case
  const topK = new Set(retrievedIds.slice(0, k));
  const hits = relevantIds.filter(id => topK.has(id)).length;
  return hits / relevantIds.length;
}

function mrr(retrievedIds, relevantIds) {
  if (!relevantIds || relevantIds.length === 0) return 1.0;
  const relSet = new Set(relevantIds);
  for (let i = 0; i < retrievedIds.length; i++) {
    if (relSet.has(retrievedIds[i])) {
      return 1 / (i + 1);
    }
  }
  return 0;
}

function ndcgAtK(retrievedIds, relevantIds, k = 5) {
  if (!relevantIds || relevantIds.length === 0) return 1.0;
  const relSet = new Set(relevantIds);
  const seen = new Set();
  let dcg = 0;
  for (let i = 0; i < Math.min(k, retrievedIds.length); i++) {
    const id = retrievedIds[i];
    if (relSet.has(id) && !seen.has(id)) {
      seen.add(id);
      dcg += 1 / Math.log2(i + 2);
    }
  }
  let idcg = 0;
  for (let i = 0; i < Math.min(k, relSet.size); i++) {
    idcg += 1 / Math.log2(i + 2);
  }
  return idcg > 0 ? dcg / idcg : 0;
}

function average(nums) {
  if (!nums || nums.length === 0) return 0;
  return Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(4));
}

module.exports = {
  recallAtK,
  mrr,
  ndcgAtK,
  average,
};
