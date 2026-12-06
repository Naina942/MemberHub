const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');
const Member = require('../models/Member');
const MembershipRenewal = require('../models/MembershipRenewal');
const Certificate = require('../models/Certificate');
const MemberDocument = require('../models/MemberDocument');
const { startOfUtcDay, synchronizeExpiredMemberships } = require('../utils/membershipStatus');
const { sendWelcomeEmail } = require('../utils/emailService');

const CERTIFICATE_DIRECTORY = path.resolve(__dirname, '..', 'uploads', 'certificates');
const DOCUMENT_DIRECTORY = path.resolve(__dirname, '..', 'uploads', 'member-documents');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^[+0-9().\s-]+$/;
const MEMBER_FIELDS = {
  fullName: { maxLength: 100 },
  email: { maxLength: 254 },
  phoneNumber: { maxLength: 30 },
  membershipId: { maxLength: 80 },
  membershipType: { maxLength: 80 },
  address: { maxLength: 500 },
};
const REQUIRED_FIELDS = [
  'fullName',
  'email',
  'phoneNumber',
  'membershipId',
  'membershipType',
  'joinDate',
  'expiryDate',
  'address',
];
const VALID_STATUSES = ['active', 'expired', 'pending'];
const VALID_MEMBERSHIP_TYPES = ['Basic', 'Silver', 'Gold', 'Premium'];

function isValidBody(body) {
  return body !== null && typeof body === 'object' && !Array.isArray(body);
}

function parseDate(value) {
  if (typeof value !== 'string' || !value.trim()) {
    return null;
  }
  const normalized = value.trim();
  const datePattern = /^(\d{4})-(\d{2})-(\d{2})(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2}))?$/;
  const match = normalized.match(datePattern);
  if (!match) return null;

  const [, year, month, day] = match;
  const calendarDate = new Date(`${year}-${month}-${day}T00:00:00.000Z`);
  if (calendarDate.toISOString().slice(0, 10) !== `${year}-${month}-${day}`) {
    return null;
  }
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
}

function validateMemberBody(body, partial = false) {
  if (!isValidBody(body)) {
    return { error: 'A JSON object is required.' };
  }

  const data = {};
  for (const [field, options] of Object.entries(MEMBER_FIELDS)) {
    const hasField = Object.prototype.hasOwnProperty.call(body, field);
    if (!hasField) {
      if (!partial && REQUIRED_FIELDS.includes(field)) {
        return { error: `${field} is required.` };
      }
      continue;
    }

    if (typeof body[field] !== 'string' || !body[field].trim()) {
      return { error: `${field} must be a non-empty string.` };
    }

    const value = body[field].trim();
    if (value.length > options.maxLength) {
      return { error: `${field} exceeds the maximum length of ${options.maxLength}.` };
    }
    data[field] = field === 'email' ? value.toLowerCase() : value;
  }

  if (data.email && !EMAIL_PATTERN.test(data.email)) {
    return { error: 'email must be a valid email address.' };
  }
  if (data.phoneNumber) {
    const digitCount = data.phoneNumber.replace(/\D/g, '').length;
    if (!PHONE_PATTERN.test(data.phoneNumber) || digitCount < 7 || digitCount > 20) {
      return { error: 'phoneNumber must contain 7 to 20 digits and only standard phone characters.' };
    }
  }
  if (data.membershipType && !VALID_MEMBERSHIP_TYPES.includes(data.membershipType)) {
    return {
      error: `membershipType must be one of: ${VALID_MEMBERSHIP_TYPES.join(', ')}.`,
    };
  }

  for (const field of ['joinDate', 'expiryDate']) {
    const hasField = Object.prototype.hasOwnProperty.call(body, field);
    if (!hasField) {
      if (!partial) {
        return { error: `${field} is required.` };
      }
      continue;
    }

    const date = parseDate(body[field]);
    if (!date) {
      return { error: `${field} must be a valid date string.` };
    }
    data[field] = date;
  }

  if (Object.prototype.hasOwnProperty.call(body, 'status')) {
    if (typeof body.status !== 'string' || !VALID_STATUSES.includes(body.status)) {
      return { error: `status must be one of: ${VALID_STATUSES.join(', ')}.` };
    }
    data.status = body.status;
  }

  if (partial && Object.keys(data).length === 0) {
    return { error: 'Provide at least one member field to update.' };
  }

  if (
    data.joinDate
    && data.expiryDate
    && data.expiryDate < data.joinDate
  ) {
    return { error: 'expiryDate cannot be earlier than joinDate.' };
  }

  return { data };
}

function sendDatabaseError(res, error) {
  if (error.code === 11000) {
    return res.status(409).json({
      success: false,
      message: 'A member with this email or membership ID already exists.',
    });
  }

  if (error.name === 'ValidationError' || error.name === 'CastError') {
    return res.status(400).json({ success: false, message: 'Member data is invalid.' });
  }

  console.error('Member request failed:', error.name || 'Error');
  return res.status(500).json({ success: false, message: 'Internal server error.' });
}

function isValidMemberId(id) {
  return mongoose.isValidObjectId(id);
}

async function createMember(req, res) {
  const validation = validateMemberBody(req.body);
  if (validation.error) {
    return res.status(400).json({ success: false, message: validation.error });
  }

  try {
    const member = await Member.create(validation.data);
    const email = await sendWelcomeEmail(member);
    return res.status(201).json({
      success: true,
      message: 'Member created successfully.',
      data: member,
      email,
    });
  } catch (error) {
    if (error.completedStages || error.restorationErrors) {
      console.error('Cascading member deletion failed:', error.name || 'Error');
      if (error.restorationErrors?.length) {
        console.error('Deletion rollback failures:', error.restorationErrors.join('; '));
      }
      return res.status(500).json({
        success: false,
        message: 'The member deletion could not be completed safely and database rollback requires recovery review.',
      });
    }
    return sendDatabaseError(res, error);
  }
}

async function getMembers(req, res) {
  const page = req.query.page === undefined ? 1 : Number(req.query.page);
  const limit = req.query.limit === undefined ? 10 : Number(req.query.limit);
  const search = req.query.search;
  const { status, membershipType } = req.query;

  if (
    !Number.isSafeInteger(page)
    || page < 1
    || !Number.isSafeInteger(limit)
    || limit < 1
    || limit > 100
  ) {
    return res.status(400).json({
      success: false,
      message: 'page must be a positive integer and limit must be between 1 and 100.',
    });
  }

  if (search !== undefined && (typeof search !== 'string' || search.length > 100)) {
    return res.status(400).json({
      success: false,
      message: 'search must be a string of at most 100 characters.',
    });
  }

  const filter = {};
  if (status !== undefined) {
    if (typeof status !== 'string' || !VALID_STATUSES.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `status must be one of: ${VALID_STATUSES.join(', ')}.`,
      });
    }
    filter.status = status;
  }

  if (membershipType !== undefined) {
    if (
      typeof membershipType !== 'string'
      || !membershipType.trim()
      || membershipType.length > 80
    ) {
      return res.status(400).json({
        success: false,
        message: 'membershipType must be a non-empty string of at most 80 characters.',
      });
    }
    filter.membershipType = membershipType.trim();
  }

  if (search && search.trim()) {
    const escapedSearch = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const searchPattern = new RegExp(escapedSearch, 'i');
    filter.$or = [
      { fullName: searchPattern },
      { email: searchPattern },
      { membershipId: searchPattern },
    ];
  }

  try {
    await synchronizeExpiredMemberships();
    const skip = (page - 1) * limit;
    const [members, total] = await Promise.all([
      Member.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      Member.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        members,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error) {
    return sendDatabaseError(res, error);
  }
}

async function getMember(req, res) {
  if (!isValidMemberId(req.params.id)) {
    return res.status(400).json({ success: false, message: 'Invalid member ID.' });
  }

  try {
    await synchronizeExpiredMemberships();
    const member = await Member.findById(req.params.id);
    if (!member) {
      return res.status(404).json({ success: false, message: 'Member not found.' });
    }

    return res.status(200).json({ success: true, data: member });
  } catch (error) {
    return sendDatabaseError(res, error);
  }
}

async function updateMember(req, res) {
  if (!isValidMemberId(req.params.id)) {
    return res.status(400).json({ success: false, message: 'Invalid member ID.' });
  }

  const validation = validateMemberBody(req.body, true);
  if (validation.error) {
    return res.status(400).json({ success: false, message: validation.error });
  }

  try {
    const member = await Member.findById(req.params.id);
    if (!member) {
      return res.status(404).json({ success: false, message: 'Member not found.' });
    }

    Object.assign(member, validation.data);
    if (validation.data.expiryDate) {
      if (member.expiryDate < startOfUtcDay()) {
        member.status = 'expired';
      } else if (member.status === 'expired') {
        member.status = 'active';
      }
    }
    if (member.expiryDate < member.joinDate) {
      return res.status(400).json({
        success: false,
        message: 'expiryDate cannot be earlier than joinDate.',
      });
    }

    await member.save();
    return res.status(200).json({
      success: true,
      message: 'Member updated successfully.',
      data: member,
    });
  } catch (error) {
    return sendDatabaseError(res, error);
  }
}

async function deleteMember(req, res) {
  if (!isValidMemberId(req.params.id)) {
    return res.status(400).json({ success: false, message: 'Invalid member ID.' });
  }

  try {
    const memberId = new mongoose.Types.ObjectId(req.params.id);
    const [member, renewals, certificates, documents] = await Promise.all([
      Member.findById(memberId).lean(),
      MembershipRenewal.find({ member: memberId }).lean(),
      Certificate.find({ member: memberId }).lean(),
      MemberDocument.find({ member: memberId }).lean(),
    ]);
    if (!member) {
      return res.status(404).json({ success: false, message: 'Member not found.' });
    }

    let transactionResult = null;
    try {
      transactionResult = await deleteMemberDatabaseRecordsWithTransaction({
        member,
        renewals,
        certificates,
        documents,
      });
    } catch (error) {
      if (error.code === 20 || error.codeName === 'IllegalOperation' || error.message?.includes('Transaction numbers')) {
        transactionResult = await deleteMemberDatabaseRecordsWithFallback({
          member,
          renewals,
          certificates,
          documents,
        });
      } else {
        throw error;
      }
    }

    if (!transactionResult.deleted) {
      return res.status(500).json({
        success: false,
        message: 'The member deletion could not be completed. No requested database records were confirmed deleted.',
      });
    }

    const cleanupWarnings = await removeMemberFiles(certificates, documents);
    if (cleanupWarnings.length > 0) {
      return res.status(200).json({
        success: true,
        message: 'Member deleted successfully, but some related files could not be removed.',
        data: { id: member._id, cleanupWarnings },
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Member deleted successfully.',
      data: {
        id: member._id,
        deleted: {
          renewals: renewals.length,
          certificates: certificates.length,
          documents: documents.length,
        },
      },
    });
  } catch (error) {
    return sendDatabaseError(res, error);
  }
}

async function supportsTransactions() {
  if (!mongoose.connection.readyState || !mongoose.connection.db) {
    return false;
  }
  try {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    return Boolean(hello.setName || hello.msg === 'isdbgrid');
  } catch (error) {
    console.error('Unable to determine MongoDB transaction support:', error.name || 'Error');
    return false;
  }
}

async function deleteMemberDatabaseRecordsWithTransaction(relations) {
  if (!(await supportsTransactions())) {
    throw Object.assign(new Error('Transactions unavailable'), {
      code: 20,
      codeName: 'IllegalOperation',
    });
  }

  const session = await mongoose.startSession();
  try {
    let deleted = false;
    await session.withTransaction(async () => {
      await MembershipRenewal.deleteMany({ member: relations.member._id }).session(session);
      await Certificate.deleteMany({ member: relations.member._id }).session(session);
      await MemberDocument.deleteMany({ member: relations.member._id }).session(session);
      const result = await Member.deleteOne({ _id: relations.member._id }).session(session);
      deleted = result.deletedCount === 1;
    });
    return { deleted };
  } finally {
    await session.endSession();
  }
}

async function restoreDeletedRecords(relations) {
  const restorationErrors = [];
  for (const [Model, records] of [
    [MembershipRenewal, relations.renewals],
    [Certificate, relations.certificates],
    [MemberDocument, relations.documents],
    [Member, [relations.member]],
  ]) {
    if (records.length === 0) continue;
    try {
      await Model.insertMany(records, { ordered: true });
    } catch (error) {
      restorationErrors.push(`${Model.modelName}: ${error.name || 'Error'}`);
    }
  }
  return restorationErrors;
}

async function deleteMemberDatabaseRecordsWithFallback(relations) {
  const completedStages = [];
  try {
    await MembershipRenewal.deleteMany({ member: relations.member._id });
    completedStages.push('renewals');
    await Certificate.deleteMany({ member: relations.member._id });
    completedStages.push('certificates');
    await MemberDocument.deleteMany({ member: relations.member._id });
    completedStages.push('documents');
    const memberResult = await Member.deleteOne({ _id: relations.member._id });
    if (memberResult.deletedCount !== 1) {
      throw new Error('Member record could not be deleted.');
    }
    completedStages.push('member');
    return { deleted: true };
  } catch (error) {
    const restorationErrors = await restoreDeletedRecords(relations);
    error.restorationErrors = restorationErrors;
    error.completedStages = completedStages;
    throw error;
  }
}

function safeStoragePath(directory, storageName) {
  if (typeof storageName !== 'string' || path.basename(storageName) !== storageName) {
    return null;
  }
  return path.join(directory, storageName);
}

async function removeMemberFiles(certificates, documents) {
  const warnings = [];
  const files = [
    ...certificates.map((certificate) => ({
      type: 'certificate',
      filePath: safeStoragePath(CERTIFICATE_DIRECTORY, certificate.fileName),
    })),
    ...documents.map((document) => ({
      type: 'document',
      filePath: safeStoragePath(DOCUMENT_DIRECTORY, document.storageName),
    })),
  ];

  for (const file of files) {
    if (!file.filePath) {
      warnings.push(`Unsafe ${file.type} file reference was skipped.`);
      continue;
    }
    try {
      await fs.promises.unlink(file.filePath);
    } catch (error) {
      if (error.code !== 'ENOENT') {
        console.error(`Unable to remove ${file.type} file:`, error.code || error.name);
        warnings.push(`Unable to remove a related ${file.type} file.`);
      }
    }
  }
  return warnings;
}

module.exports = {
  createMember,
  deleteMember,
  getMember,
  getMembers,
  updateMember,
};
