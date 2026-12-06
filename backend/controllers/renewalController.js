const mongoose = require('mongoose');
const Member = require('../models/Member');
const MembershipRenewal = require('../models/MembershipRenewal');
const { startOfUtcDay, synchronizeExpiredMemberships } = require('../utils/membershipStatus');
const { sendExpiryReminder, sendRenewalEmail } = require('../utils/emailService');

const MEMBERSHIP_TYPES = ['Basic', 'Silver', 'Gold', 'Premium'];
const RENEWAL_MONTH_OPTIONS = [2, 4, 6, 12];

function addUtcMonths(date, months) {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + months;
  const day = date.getUTCDate();
  const targetMonthEnd = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

  return new Date(Date.UTC(
    year,
    month,
    Math.min(day, targetMonthEnd),
    date.getUTCHours(),
    date.getUTCMinutes(),
    date.getUTCSeconds(),
    date.getUTCMilliseconds(),
  ));
}

function validMemberId(id) {
  return mongoose.isValidObjectId(id);
}

function getIdempotencyKey(req, body) {
  const headerKey = req.get('Idempotency-Key');
  const bodyKey = body.idempotencyKey;
  const value = typeof headerKey === 'string' && headerKey.trim()
    ? headerKey.trim()
    : typeof bodyKey === 'string'
      ? bodyKey.trim()
      : null;
  if (value && value.length <= 128) return value;
  return null;
}

function invalidIdempotencyKey(req, body) {
  const headerKey = req.get('Idempotency-Key');
  const bodyKey = body.idempotencyKey;
  if (headerKey !== undefined && (typeof headerKey !== 'string' || !headerKey.trim() || headerKey.length > 128)) {
    return true;
  }
  if (bodyKey !== undefined && (typeof bodyKey !== 'string' || !bodyKey.trim() || bodyKey.length > 128)) {
    return true;
  }
  if (typeof headerKey === 'string' && typeof bodyKey === 'string'
    && headerKey.trim() && bodyKey.trim() && headerKey.trim() !== bodyKey.trim()) {
    return true;
  }
  return false;
}

async function supportsTransactions() {
  if (!mongoose.connection.readyState || !mongoose.connection.db) return false;
  try {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    return Boolean(hello.setName || hello.msg === 'isdbgrid');
  } catch (error) {
    console.error('Unable to determine MongoDB transaction support:', error.name || 'Error');
    return false;
  }
}

function revisionCondition(revision) {
  return revision === 0
    ? {
      $or: [
        { renewalRevision: 0 },
        { renewalRevision: { $exists: false } },
      ],
    }
    : { renewalRevision: revision };
}

async function renewWithTransaction({ memberId, previousExpiryDate, newExpiryDate, membershipType, durationMonths, renewedBy, idempotencyKey }) {
  const session = await mongoose.startSession();
  try {
    let result = null;
    await session.withTransaction(async () => {
      const member = await Member.findOne({
        _id: memberId,
        expiryDate: previousExpiryDate,
      }).session(session);
      if (!member) {
        const error = new Error('Membership changed concurrently. Retry the renewal request.');
        error.statusCode = 409;
        error.code = 'RENEWAL_CONFLICT';
        throw error;
      }

      const updateResult = await Member.updateOne(
        {
          _id: memberId,
          expiryDate: previousExpiryDate,
          ...revisionCondition(member.renewalRevision || 0),
        },
        {
          $set: {
            expiryDate: newExpiryDate,
            status: 'active',
            membershipType,
          },
          $inc: { renewalRevision: 1 },
        },
      ).session(session);
      if (updateResult.matchedCount !== 1) {
        const conflict = new Error('Membership changed concurrently. Retry the renewal request.');
        conflict.statusCode = 409;
        conflict.code = 'RENEWAL_CONFLICT';
        throw conflict;
      }

      const [renewal] = await MembershipRenewal.create([{
        member: memberId,
        previousExpiryDate,
        newExpiryDate,
        membershipType,
        durationMonths,
        renewedBy,
        ...(idempotencyKey ? { idempotencyKey } : {}),
      }], { session });

      member.expiryDate = newExpiryDate;
      member.status = 'active';
      member.membershipType = membershipType;
      member.renewalRevision = (member.renewalRevision || 0) + 1;
      result = { member, renewal };
    });
    return result;
  } finally {
    await session.endSession();
  }
}

function sendFailure(res, error) {
  if (error.rollbackFailed) {
    return res.status(500).json({
      success: false,
      message: 'Renewal history creation failed and the member record could not be rolled back safely.',
    });
  }
  if (error.code === 'RENEWAL_CONFLICT' || error.statusCode === 409) {
    return res.status(409).json({
      success: false,
      message: error.message || 'This renewal changed concurrently. Retry after reviewing the membership.',
    });
  }
  if (error.name === 'ValidationError' || error.name === 'CastError') {
    return res.status(400).json({ success: false, message: 'Renewal data is invalid.' });
  }
  console.error('Membership renewal request failed:', error.name || 'Error');
  return res.status(500).json({ success: false, message: 'Internal server error.' });
}

async function getRenewalCandidates(req, res) {
  const page = req.query.page === undefined ? 1 : Number(req.query.page);
  const limit = req.query.limit === undefined ? 50 : Number(req.query.limit);
  const status = req.query.status || 'upcoming';

  if (!Number.isSafeInteger(page) || page < 1
    || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    return res.status(400).json({
      success: false,
      message: 'page must be a positive integer and limit must be between 1 and 100.',
    });
  }
  if (!['upcoming', 'expired', 'all'].includes(status)) {
    return res.status(400).json({
      success: false,
      message: 'status must be upcoming, expired, or all.',
    });
  }

  try {
    await synchronizeExpiredMemberships();
    const today = startOfUtcDay();
    const cutoff = new Date(today);
    cutoff.setUTCDate(cutoff.getUTCDate() + 30);
    const filter = status === 'upcoming'
      ? { status: 'active', expiryDate: { $gte: today, $lte: cutoff } }
      : status === 'expired'
        ? { status: 'expired' }
        : { status: { $in: ['active', 'expired'] } };
    const [members, total] = await Promise.all([
      Member.find(filter).sort({ expiryDate: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      Member.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        members,
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      },
    });
  } catch (error) {
    return sendFailure(res, error);
  }
}

async function renewMembership(req, res) {
  if (!validMemberId(req.params.memberId)) {
    return res.status(400).json({ success: false, message: 'Invalid member ID.' });
  }
  const body = req.body === undefined ? {} : req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({ success: false, message: 'A JSON object is required.' });
  }
  if (invalidIdempotencyKey(req, body)) {
    return res.status(400).json({
      success: false,
      message: 'Idempotency-Key must be a non-empty string of at most 128 characters.',
    });
  }
  const idempotencyKey = getIdempotencyKey(req, body);
  if (body.membershipType !== undefined
    && !MEMBERSHIP_TYPES.includes(body.membershipType)) {
    return res.status(400).json({
      success: false,
      message: `membershipType must be one of: ${MEMBERSHIP_TYPES.join(', ')}.`,
    });
  }
  if (body.durationMonths !== undefined
    && (!Number.isInteger(body.durationMonths)
      || !RENEWAL_MONTH_OPTIONS.includes(body.durationMonths))) {
    return res.status(400).json({
      success: false,
      message: `durationMonths must be one of: ${RENEWAL_MONTH_OPTIONS.join(', ')}.`,
    });
  }

  try {
    if (idempotencyKey) {
      const existingRenewal = await MembershipRenewal.findOne({
        idempotencyKey,
      }).lean();
      if (existingRenewal) {
        if (existingRenewal.member.toString() !== req.params.memberId) {
          return res.status(409).json({
            success: false,
            message: 'This idempotency key was already used for a different renewal.',
          });
        }
        const requestedDuration = body.durationMonths === undefined ? 12 : body.durationMonths;
        if (
          existingRenewal.durationMonths !== requestedDuration
          || (body.membershipType !== undefined && existingRenewal.membershipType !== body.membershipType)
        ) {
          return res.status(409).json({
            success: false,
            message: 'The idempotency key was already used with different renewal parameters.',
          });
        }
        const member = await Member.findById(req.params.memberId).lean();
        if (!member) {
          return res.status(404).json({ success: false, message: 'Member not found.' });
        }
        return res.status(200).json({
          success: true,
          message: `Membership renewal already completed for ${existingRenewal.durationMonths} months.`,
          data: {
            member,
            renewal: existingRenewal,
            email: { status: 'not_sent', idempotent: true },
          },
        });
      }
    }

    const member = await Member.findById(req.params.memberId);
    if (!member) {
      return res.status(404).json({ success: false, message: 'Member not found.' });
    }

    const previousExpiryDate = member.expiryDate;
    const previousStatus = member.status;
    const previousType = member.membershipType;
    const previousRevision = member.renewalRevision || 0;
    const durationMonths = body.durationMonths === undefined ? 12 : body.durationMonths;
    const today = startOfUtcDay();
    const renewalBase = previousExpiryDate >= today ? previousExpiryDate : today;
    const newExpiryDate = addUtcMonths(renewalBase, durationMonths);
    const membershipType = body.membershipType || previousType;

    let renewed;
    if (await supportsTransactions()) {
      renewed = await renewWithTransaction({
        memberId: member._id,
        previousExpiryDate,
        newExpiryDate,
        membershipType,
        durationMonths,
        renewedBy: req.user._id,
        idempotencyKey,
      });
    } else {
      const renewedMember = await Member.findOneAndUpdate(
        {
          _id: member._id,
          expiryDate: previousExpiryDate,
          ...revisionCondition(previousRevision),
          membershipType: previousType,
        },
        {
          $set: {
            expiryDate: newExpiryDate,
            status: 'active',
            membershipType,
          },
          $inc: { renewalRevision: 1 },
        },
        { returnDocument: 'after', runValidators: true },
      );
      if (!renewedMember) {
        const conflict = new Error('Membership changed concurrently. Retry after reviewing the membership.');
        conflict.code = 'RENEWAL_CONFLICT';
        throw conflict;
      }

      let renewal;
      try {
        [renewal] = await MembershipRenewal.create([{
          member: member._id,
          previousExpiryDate,
          newExpiryDate,
          membershipType,
          durationMonths,
          renewedBy: req.user._id,
          ...(idempotencyKey ? { idempotencyKey } : {}),
        }]);
      } catch (historyError) {
        if (historyError.code === 11000 && idempotencyKey) {
          const replay = await MembershipRenewal.findOne({ idempotencyKey }).lean();
          if (replay) {
            return res.status(200).json({
              success: true,
              message: `Membership renewal already completed for ${replay.durationMonths} months.`,
              data: {
                member: renewedMember,
                renewal: replay,
                email: { status: 'not_sent', idempotent: true },
              },
            });
          }
        }

        const rollback = await Member.findOneAndUpdate(
          {
            _id: member._id,
            expiryDate: newExpiryDate,
            renewalRevision: previousRevision + 1,
          },
          {
            $set: {
              expiryDate: previousExpiryDate,
              status: previousStatus,
              membershipType: previousType,
            },
            $inc: { renewalRevision: -1 },
          },
          { returnDocument: 'after', runValidators: true },
        );
        if (!rollback) {
          console.error('Standalone renewal rollback failed:', historyError.name || 'Error');
          historyError.rollbackFailed = true;
        }
        throw historyError;
      }
      renewed = { member: renewedMember, renewal };
    }

    const email = await sendRenewalEmail(renewed.member);
    return res.status(201).json({
      success: true,
      message: `Membership renewed for ${durationMonths} months.`,
      data: { member: renewed.member, renewal: renewed.renewal, email },
    });
  } catch (error) {
    return sendFailure(res, error);
  }
}

async function sendRenewalReminder(req, res) {
  if (!validMemberId(req.params.memberId)) {
    return res.status(400).json({ success: false, message: 'Invalid member ID.' });
  }
  try {
    const member = await Member.findById(req.params.memberId);
    if (!member) {
      return res.status(404).json({ success: false, message: 'Member not found.' });
    }

    const today = startOfUtcDay();
    const cutoff = new Date(today);
    cutoff.setUTCDate(cutoff.getUTCDate() + 30);
    if (member.expiryDate > cutoff) {
      return res.status(400).json({
        success: false,
        message: 'A reminder can only be sent for expired memberships or those expiring within 30 days.',
      });
    }
    if (
      member.lastExpiryReminderFor
      && startOfUtcDay(member.lastExpiryReminderFor).getTime() === startOfUtcDay(member.expiryDate).getTime()
    ) {
      return res.status(409).json({
        success: false,
        message: 'A reminder has already been sent for this expiry date.',
      });
    }

    const email = await sendExpiryReminder(member);
    if (email.status !== 'sent') {
      return res.status(
        email.status === 'not_configured' ? 503 : email.status === 'disabled' ? 409 : 502,
      ).json({
        success: false,
        message: email.status === 'not_configured'
          ? 'Email delivery is not configured.'
          : email.status === 'disabled'
            ? 'Expiry reminder emails are disabled in workspace settings.'
            : 'The reminder email could not be delivered.',
        email,
      });
    }

    member.lastExpiryReminderFor = member.expiryDate;
    member.lastExpiryReminderAt = new Date();
    await member.save();
    return res.status(200).json({
      success: true,
      message: 'Renewal reminder sent successfully.',
      email,
    });
  } catch (error) {
    return sendFailure(res, error);
  }
}

async function getRenewalHistory(req, res) {
  if (!validMemberId(req.params.memberId)) {
    return res.status(400).json({ success: false, message: 'Invalid member ID.' });
  }

  try {
    const exists = await Member.exists({ _id: req.params.memberId });
    if (!exists) {
      return res.status(404).json({ success: false, message: 'Member not found.' });
    }
    const renewals = await MembershipRenewal.find({ member: req.params.memberId })
      .sort({ createdAt: -1 })
      .limit(100)
      .populate('renewedBy', 'name email')
      .lean();
    return res.status(200).json({ success: true, data: renewals });
  } catch (error) {
    return sendFailure(res, error);
  }
}

module.exports = {
  getRenewalCandidates,
  getRenewalHistory,
  renewMembership,
  sendRenewalReminder,
};
