/**
 * School role and tenant guards. requireAuth fills req.user.schoolId / role /
 * departmentId from school_members; users without a membership (legacy B2C
 * accounts) have none of these and are refused by every guard here.
 */

function requireSchoolRole(...roles) {
  const allowed = new Set(roles);
  return (req, res, next) => {
    const u = req.user;
    if (!u || !u.schoolId || !u.role) {
      return res.status(403).json({ error: { message: 'This area is for school accounts', code: 'NOT_SCHOOL_USER' } });
    }
    if (!allowed.has(u.role)) {
      return res.status(403).json({ error: { message: 'You do not have permission for this action', code: 'WRONG_ROLE' } });
    }
    next();
  };
}

/** Refuse listed school roles (e.g. students on free-generation routes). Non-school users pass. */
function denyRoles(...roles) {
  const denied = new Set(roles);
  return (req, res, next) => {
    if (req.user?.role && denied.has(req.user.role)) {
      return res.status(403).json({ error: { message: 'Your teacher assigns your practice. Open Assignments instead.', code: 'ROLE_NOT_ALLOWED' } });
    }
    next();
  };
}

/**
 * Budget cap for a whole school (schools.monthly_budget_usd, set by us).
 * Fails open if the lookup errors, like the platform caps in tierAuth.
 */
function createEnforceSchoolBudget({ getSpend, getBudget, log = console } = {}) {
  return async function enforceSchoolBudget(req, res, next) {
    try {
      const schoolId = req.user?.schoolId;
      if (!schoolId) return next();
      const budget = await getBudget(schoolId);
      if (budget === null || budget === undefined) return next();
      const spend = await getSpend(schoolId);
      if (spend >= budget) {
        log.warn?.(`[SchoolBudget] denied school=${schoolId} spend=${spend.toFixed(4)} budget=${budget}`);
        return res.status(429).json({
          error: { message: 'Your school has used its AI allowance for this month. Ask your administrator.', code: 'SCHOOL_BUDGET_EXHAUSTED' },
        });
      }
      next();
    } catch (err) {
      log.warn?.('[SchoolBudget] check failed, allowing:', err?.message || err);
      next();
    }
  };
}

let defaultEnforce = null;
const budgetCache = new Map(); // schoolId -> { at, value }
const BUDGET_TTL_MS = 60_000;

const enforceSchoolBudget = (req, res, next) => {
  if (!req.user?.schoolId) return next();
  if (!defaultEnforce) {
    const supabase = require('../config/database');
    const { getMonthSchoolSpendUsd } = require('../services/usageLedger');
    defaultEnforce = createEnforceSchoolBudget({
      getBudget: async schoolId => {
        const c = budgetCache.get(schoolId);
        if (c && Date.now() - c.at < BUDGET_TTL_MS) return c.value;
        const { data, error } = await supabase.from('schools').select('monthly_budget_usd').eq('id', schoolId).limit(1);
        if (error) throw error;
        const v = data?.[0]?.monthly_budget_usd;
        const value = v === null || v === undefined ? null : Number(v);
        budgetCache.set(schoolId, { at: Date.now(), value });
        return value;
      },
      getSpend: schoolId => getMonthSchoolSpendUsd(schoolId),
    });
  }
  return defaultEnforce(req, res, next);
};

module.exports = { requireSchoolRole, denyRoles, createEnforceSchoolBudget, enforceSchoolBudget };
