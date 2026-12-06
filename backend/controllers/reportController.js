const Member = require('../models/Member');
const MembershipRenewal = require('../models/MembershipRenewal');
const User = require('../models/User');
const { startOfUtcDay, synchronizeExpiredMemberships } = require('../utils/membershipStatus');

const VALID_STATUSES = ['active', 'expired', 'pending'];
const VALID_TYPES = ['Basic', 'Silver', 'Gold', 'Premium'];
const CSV_FIELDS = [
  'fullName',
  'email',
  'phoneNumber',
  'membershipId',
  'membershipType',
  'joinDate',
  'expiryDate',
  'status',
  'address',
  'createdAt',
];

function parseDate(value, field) {
  if (value === undefined) return { date: null };
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return { error: `${field} must use YYYY-MM-DD format.` };
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    return { error: `${field} must be a valid calendar date.` };
  }
  return { date };
}

function getReportFilters(query) {
  const start = parseDate(query.startDate, 'startDate');
  if (start.error) return { error: start.error };
  const end = parseDate(query.endDate, 'endDate');
  if (end.error) return { error: end.error };
  if (start.date && end.date && end.date < start.date) {
    return { error: 'endDate cannot be earlier than startDate.' };
  }
  if (query.status && !VALID_STATUSES.includes(query.status)) {
    return { error: `status must be one of: ${VALID_STATUSES.join(', ')}.` };
  }
  if (query.membershipType && !VALID_TYPES.includes(query.membershipType)) {
    return { error: `membershipType must be one of: ${VALID_TYPES.join(', ')}.` };
  }

  const filter = {};
  if (query.status) filter.status = query.status;
  if (query.membershipType) filter.membershipType = query.membershipType;
  if (start.date || end.date) {
    filter.joinDate = {};
    if (start.date) filter.joinDate.$gte = start.date;
    if (end.date) {
      const inclusiveEnd = new Date(end.date);
      inclusiveEnd.setUTCHours(23, 59, 59, 999);
      filter.joinDate.$lte = inclusiveEnd;
    }
  }
  return { filter };
}

function escapeCsv(value) {
  const text = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

function toCsvRow(member) {
  return CSV_FIELDS.map((field) => {
    const value = member[field] instanceof Date
      ? member[field].toISOString()
      : member[field];
    return escapeCsv(value);
  }).join(',');
}

function parsePagination(query) {
  const page = query.page === undefined ? 1 : Number(query.page);
  const limit = query.limit === undefined ? 50 : Number(query.limit);
  if (!Number.isSafeInteger(page) || page < 1
    || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    return { error: 'page must be a positive integer and limit must be between 1 and 100.' };
  }
  return { page, limit };
}

async function getReports(req, res) {
  const parsedFilters = getReportFilters(req.query);
  if (parsedFilters.error) {
    return res.status(400).json({ success: false, message: parsedFilters.error });
  }
  const pagination = parsePagination(req.query);
  if (pagination.error) {
    return res.status(400).json({ success: false, message: pagination.error });
  }

  try {
    await synchronizeExpiredMemberships();
    const { filter } = parsedFilters;
    const today = startOfUtcDay();
    const firstMonth = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 11, 1));
    const monthlyJoinRange = { ...(filter.joinDate || {}) };
    if (!monthlyJoinRange.$gte || monthlyJoinRange.$gte < firstMonth) {
      monthlyJoinRange.$gte = firstMonth;
    }
    const monthlyFilter = { ...filter, joinDate: monthlyJoinRange };
    const expiringCutoff = new Date(today);
    expiringCutoff.setUTCDate(expiringCutoff.getUTCDate() + 30);
    const expiringFilter = {
      ...filter,
      status: 'active',
      expiryDate: { $gte: today, $lte: expiringCutoff },
    };
    const renewalMemberFilter = Object.fromEntries(
      Object.entries(filter).map(([field, value]) => [`memberRecord.${field}`, value]),
    );
    const renewalPipeline = [
      {
        $lookup: {
          from: Member.collection.name,
          localField: 'member',
          foreignField: '_id',
          as: 'memberRecord',
        },
      },
      { $unwind: '$memberRecord' },
      { $match: renewalMemberFilter },
      {
        $lookup: {
          from: User.collection.name,
          localField: 'renewedBy',
          foreignField: '_id',
          as: 'adminRecord',
        },
      },
      { $unwind: { path: '$adminRecord', preserveNullAndEmptyArrays: true } },
      { $sort: { createdAt: -1 } },
      {
        $facet: {
          summary: [{ $count: 'total' }],
          records: [
            { $limit: 50 },
            {
              $project: {
                _id: 1,
                member: {
                  _id: '$memberRecord._id',
                  fullName: '$memberRecord.fullName',
                  membershipId: '$memberRecord.membershipId',
                },
                previousExpiryDate: 1,
                newExpiryDate: 1,
                durationMonths: { $ifNull: ['$durationMonths', 12] },
                membershipType: 1,
                renewalDate: '$createdAt',
                renewedBy: {
                  name: '$adminRecord.name',
                  email: '$adminRecord.email',
                },
              },
            },
          ],
        },
      },
    ];
    const [
      total,
      byStatus,
      byMembershipType,
      monthlyCounts,
      members,
      expiringWithin30Days,
      expiringMembers,
      renewalReport,
    ] = await Promise.all([
      Member.countDocuments(filter),
      Member.aggregate([
        { $match: filter },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      Member.aggregate([
        { $match: filter },
        { $group: { _id: '$membershipType', count: { $sum: 1 } } },
        { $sort: { count: -1, _id: 1 } },
      ]),
      Member.aggregate([
        { $match: monthlyFilter },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m', date: '$joinDate' } },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Member.find(filter)
        .sort({ joinDate: -1 })
        .skip((pagination.page - 1) * pagination.limit)
        .limit(pagination.limit)
        .lean(),
      filter.status && filter.status !== 'active'
        ? Promise.resolve(0)
        : Member.countDocuments(expiringFilter),
      filter.status && filter.status !== 'active'
        ? Promise.resolve([])
        : Member.find(expiringFilter)
          .sort({ expiryDate: 1 })
          .limit(50)
          .select('fullName email membershipId membershipType expiryDate status')
          .lean(),
      MembershipRenewal.aggregate(renewalPipeline),
    ]);

    const countByStatus = Object.fromEntries(byStatus.map(({ _id, count }) => [_id, count]));
    const monthlyByKey = new Map(monthlyCounts.map(({ _id, count }) => [_id, count]));
    const monthlyMembershipGrowth = Array.from({ length: 12 }, (_, index) => {
      const date = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 11 + index, 1));
      const month = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
      return {
        month,
        label: date.toLocaleString('en', { month: 'short' }),
        count: monthlyByKey.get(month) || 0,
      };
    });

    return res.status(200).json({
      success: true,
      data: {
        summary: {
          total,
          active: countByStatus.active || 0,
          expired: countByStatus.expired || 0,
          pending: countByStatus.pending || 0,
          expiringWithin30Days,
        },
        membershipTypeDistribution: byMembershipType.map(({ _id, count }) => ({
          type: _id,
          count,
        })),
        monthlyMembershipGrowth,
        renewalReport: {
          total: renewalReport[0]?.summary[0]?.total || 0,
          records: renewalReport[0]?.records || [],
        },
        expiringMembers,
        members,
        pagination: {
          page: pagination.page,
          limit: pagination.limit,
          total,
          totalPages: Math.ceil(total / pagination.limit),
        },
      },
    });
  } catch (error) {
    console.error('Report request failed:', error.name || 'Error');
    return res.status(500).json({ success: false, message: 'Unable to load report data.' });
  }
}

async function exportReportCsv(req, res) {
  const parsedFilters = getReportFilters(req.query);
  if (parsedFilters.error) {
    return res.status(400).json({ success: false, message: parsedFilters.error });
  }
  try {
    await synchronizeExpiredMemberships();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="memberhub-report.csv"');
    res.write(`${CSV_FIELDS.map(escapeCsv).join(',')}\r\n`);
    const cursor = Member.find(parsedFilters.filter).sort({ joinDate: -1 }).lean().cursor();
    for await (const member of cursor) {
      if (!res.write(`${toCsvRow(member)}\r\n`)) {
        await new Promise((resolve) => res.once('drain', resolve));
      }
    }
    return res.end();
  } catch (error) {
    if (res.headersSent) {
      console.error('CSV export failed after response started:', error.name || 'Error');
      return res.end();
    }
    console.error('CSV export failed:', error.name || 'Error');
    return res.status(500).json({ success: false, message: 'Unable to export report data.' });
  }
}

module.exports = { exportReportCsv, getReports };
