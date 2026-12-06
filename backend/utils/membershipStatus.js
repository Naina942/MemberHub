const Member = require('../models/Member');

function startOfUtcDay(date = new Date()) {
  const start = new Date(date);
  start.setUTCHours(0, 0, 0, 0);
  return start;
}

async function synchronizeExpiredMemberships() {
  return Member.updateMany(
    { status: 'active', expiryDate: { $lt: startOfUtcDay() } },
    { $set: { status: 'expired' } },
  );
}

module.exports = { startOfUtcDay, synchronizeExpiredMemberships };
