// B2C subscription tiers are gone. This is a pass-through placeholder kept so
// existing routes keep working until the school usage ledger and budget
// middleware (Phase 0 of the B2B plan) replace it.

function enforceUsageCap() {
  return (req, res, next) => next();
}

module.exports = {
  enforceUsageCap,
};
