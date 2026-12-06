const Member = require('../models/Member');
const { startOfUtcDay, synchronizeExpiredMemberships } = require('../utils/membershipStatus');

async function getDashboardStats(req, res) {
  const today = startOfUtcDay();
  const expiringCutoff = new Date(today);
  expiringCutoff.setUTCDate(expiringCutoff.getUTCDate() + 30);

  const firstMonth = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 11, 1));
  const recentMonths = Array.from({ length: 12 }, (_, index) => {
    const date = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 11 + index, 1));
    return {
      key: `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`,
      label: date.toLocaleString('en', { month: 'short', timeZone: 'UTC' }),
    };
  });

  try {
    await synchronizeExpiredMemberships();
    const [
      totalMembers,
      activeMembers,
      expiredMembers,
      pendingMembers,
      expiringSoon,
      upcomingRenewals,
      recentlyAdded,
      membershipTypeDistribution,
      monthlyCounts,
    ] = await Promise.all([
      Member.countDocuments(),
      Member.countDocuments({ status: 'active' }),
      Member.countDocuments({ status: 'expired' }),
      Member.countDocuments({ status: 'pending' }),
      Member.countDocuments({
        status: 'active',
        expiryDate: { $gte: today, $lte: expiringCutoff },
      }),
      Member.find({
        status: 'active',
        expiryDate: { $gte: today, $lte: expiringCutoff },
      })
        .sort({ expiryDate: 1 })
        .limit(5)
        .select('fullName membershipId membershipType expiryDate')
        .lean(),
      Member.find()
        .sort({ createdAt: -1 })
        .limit(5)
        .select('fullName email membershipId membershipType status createdAt')
        .lean(),
      Member.aggregate([
        { $group: { _id: '$membershipType', count: { $sum: 1 } } },
        { $sort: { count: -1, _id: 1 } },
      ]),
      Member.aggregate([
        { $match: { createdAt: { $gte: firstMonth } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
    ]);

    const monthlyCountByKey = new Map(monthlyCounts.map(({ _id, count }) => [_id, count]));
    const membershipGrowth = recentMonths.map(({ key, label }) => ({
      month: key,
      label,
      count: monthlyCountByKey.get(key) || 0,
    }));

    return res.status(200).json({
      success: true,
      data: {
        totalMembers,
        activeMembers,
        expiredMembers,
        pendingMembers,
        expiringSoon,
        upcomingRenewals,
        recentlyAdded,
        membershipTypeDistribution: membershipTypeDistribution.map(({ _id, count }) => ({
          type: _id,
          count,
        })),
        membershipGrowth,
      },
    });
  } catch (error) {
    console.error('Dashboard statistics request failed:', error.name || 'Error');
    return res.status(500).json({
      success: false,
      message: 'Unable to load dashboard statistics.',
    });
  }
}

module.exports = { getDashboardStats };
