/**
 * Usage gating for AI endpoints (Phase 0 of the B2B plan).
 *
 *   enforceUsageCap(feature) - per-route guard. Sets the usage context so every
 *     provider call inside the request (and any background job it starts) is
 *     attributed to this user and feature, then blocks the request if the
 *     platform or the user is over budget.
 *   useUsageFeature(feature) - context only, no cap. Mount on a whole router so
 *     calls from read-mostly routes are still attributed.
 *
 * Spend comes from the ai_usage_ledger. Caps are USD per calendar month (UTC),
 * set with AI_MONTHLY_BUDGET_USD (platform) and AI_USER_MONTHLY_CAP_USD (per
 * user). Unset means no cap; 0 blocks everything, so the platform budget doubles
 * as a kill switch. If the ledger cannot be read the guard fails open.
 */
const config = require('../config/env');
const { runWithUsageContext } = require('../services/usageContext');
const usageLedger = require('../services/usageLedger');

function requestUserId(req) {
  return req.user?.id || req.userId || null;
}

function createEnforceUsageCap({
  getSpend = (...a) => usageLedger.getMonthSpendUsd(...a),
  getConfig = () => config,
  log = console,
} = {}) {
  return function enforceUsageCap(feature = 'unknown') {
    return async (req, res, next) => {
      const userId = requestUserId(req);
      try {
        const cfg = getConfig();

        if (cfg.aiMonthlyBudgetUsd !== null && cfg.aiMonthlyBudgetUsd !== undefined) {
          const total = await getSpend(null);
          if (total >= cfg.aiMonthlyBudgetUsd) {
            log.warn(`[usageCap] platform budget reached (${total.toFixed(2)} >= ${cfg.aiMonthlyBudgetUsd}) feature=${feature} user=${userId}`);
            return res.status(429).json({
              error: 'AI features are paused for this month. Please try again later.',
              code: 'AI_BUDGET_EXHAUSTED',
            });
          }
        }

        if (userId && cfg.aiUserMonthlyCapUsd !== null && cfg.aiUserMonthlyCapUsd !== undefined) {
          const mine = await getSpend(userId);
          if (mine >= cfg.aiUserMonthlyCapUsd) {
            log.warn(`[usageCap] user cap reached (${mine.toFixed(2)} >= ${cfg.aiUserMonthlyCapUsd}) feature=${feature} user=${userId}`);
            return res.status(429).json({
              error: 'You have reached your AI usage limit for this month.',
              code: 'AI_USER_CAP_REACHED',
            });
          }
        }
      } catch (err) {
        log.warn(`[usageCap] check failed, allowing request: ${err?.message || err}`);
      }

      return runWithUsageContext({ userId, schoolId: req.user?.schoolId || null, feature }, () => next());
    };
  };
}

function useUsageFeature(feature = 'unknown') {
  return (req, res, next) => runWithUsageContext({ userId: requestUserId(req), schoolId: req.user?.schoolId || null, feature }, () => next());
}

module.exports = {
  enforceUsageCap: createEnforceUsageCap(),
  createEnforceUsageCap,
  useUsageFeature,
};
