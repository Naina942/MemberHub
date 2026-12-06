const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const supertest = require('supertest');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { UPLOAD_DIRECTORY } = require('../middleware/uploadMiddleware');

const TEST_MONGO_URI = 'mongodb://127.0.0.1:27017/memberhub_test';
const TEST_JWT_SECRET = 'memberhub-test-jwt-secret-at-least-32-characters';
const TEST_REGISTRATION_KEY = 'memberhub-test-registration-key';

process.env.NODE_ENV = 'test';
process.env.MONGO_URI = TEST_MONGO_URI;
process.env.JWT_SECRET = TEST_JWT_SECRET;
process.env.ADMIN_REGISTRATION_KEY = TEST_REGISTRATION_KEY;
process.env.EMAIL_HOST = '';
process.env.EMAIL_USER = '';
process.env.EMAIL_PASS = '';
process.env.FRONTEND_ORIGINS = '';

const app = require('../server');
const User = require('../models/User');
const Member = require('../models/Member');
const MembershipRenewal = require('../models/MembershipRenewal');
const Certificate = require('../models/Certificate');
const MemberDocument = require('../models/MemberDocument');

const runId = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const adminEmail = `memberhub-test-admin-${runId}@example.test`;
const createdUserIds = new Set();
const createdMemberIds = new Set();
const createdRenewalIds = new Set();
const createdCertificateIds = new Set();
const createdDocumentIds = new Set();
const createdFilePaths = new Set();

let request;
let token;
let admin;

function auth() {
  return { Authorization: `Bearer ${token}` };
}

function memberPayload(overrides = {}) {
  const suffix = `${runId}-${Math.random().toString(16).slice(2)}`;
  return {
    fullName: `Test Member ${suffix}`,
    email: `member-${suffix}@example.test`,
    phoneNumber: '555-0100',
    membershipId: `MH-T-${suffix}`,
    membershipType: 'Gold',
    joinDate: '2026-01-01',
    expiryDate: '2027-01-01',
    status: 'active',
    address: 'Test address',
    ...overrides,
  };
}

function addUtcMonthsForTest(date, months) {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + months;
  const day = date.getUTCDate();
  const monthEnd = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(
    year,
    month,
    Math.min(day, monthEnd),
    date.getUTCHours(),
    date.getUTCMinutes(),
    date.getUTCSeconds(),
    date.getUTCMilliseconds(),
  ));
}

async function createMember(overrides = {}) {
  const response = await request
    .post('/api/members')
    .set(auth())
    .send(memberPayload(overrides));
  assert.equal(response.status, 201);
  createdMemberIds.add(response.body.data._id);
  return response.body.data;
}

describe('MemberHub isolated API integration tests', { concurrency: false }, () => {
  before(async () => {
    const uri = new URL(TEST_MONGO_URI);
    if (uri.pathname !== '/memberhub_test') {
      throw new Error('Refusing to run tests outside memberhub_test.');
    }

    await mongoose.connect(TEST_MONGO_URI, { serverSelectionTimeoutMS: 5000 });
    if (mongoose.connection.name !== 'memberhub_test') {
      throw new Error('Test database guard rejected the active database name.');
    }
    request = supertest(app);

    const registration = await request
      .post('/api/auth/register')
      .send({
        name: 'MemberHub Test Administrator',
        email: adminEmail,
        password: 'TestPassword123!',
        registrationKey: TEST_REGISTRATION_KEY,
      });
    assert.equal(registration.status, 201);
    admin = registration.body.user;
    createdUserIds.add(admin.id);

    const login = await request
      .post('/api/auth/login')
      .send({ email: adminEmail, password: 'TestPassword123!' });
    assert.equal(login.status, 200);
    assert.ok(login.body.token);
    token = login.body.token;
  });

  after(async () => {
    for (const certificateId of createdCertificateIds) {
      const certificate = await Certificate.findById(certificateId).lean();
      if (certificate?.fileName) {
        createdFilePaths.add(path.join(__dirname, '..', 'uploads', 'certificates', certificate.fileName));
      }
    }
    for (const documentId of createdDocumentIds) {
      const document = await MemberDocument.findById(documentId).lean();
      if (document?.storageName) {
        createdFilePaths.add(path.join(__dirname, '..', 'uploads', 'member-documents', document.storageName));
      }
    }

    await Certificate.deleteMany({ _id: { $in: [...createdCertificateIds] } });
    await MemberDocument.deleteMany({ _id: { $in: [...createdDocumentIds] } });
    await MembershipRenewal.deleteMany({ _id: { $in: [...createdRenewalIds] } });
    await Member.deleteMany({ _id: { $in: [...createdMemberIds] } });
    await User.deleteMany({ _id: { $in: [...createdUserIds] } });

    for (const filePath of createdFilePaths) {
      await fs.promises.rm(filePath, { force: true });
    }

    await mongoose.disconnect();
  });

  test('admin login authenticates and JWT rejects unauthorized requests', async () => {
    const unauthenticated = await request.get('/api/dashboard/stats');
    assert.equal(unauthenticated.status, 401);

    const invalidToken = await request
      .get('/api/dashboard/stats')
      .set('Authorization', 'Bearer invalid-token');
    assert.equal(invalidToken.status, 401);

    const profile = await request.get('/api/auth/me').set(auth());
    assert.equal(profile.status, 200);
    assert.equal(profile.body.user.email, adminEmail);
    assert.equal(Object.prototype.hasOwnProperty.call(profile.body.user, 'password'), false);
    const storedAdmin = await User.findById(admin.id).select('+password');
    assert.notEqual(storedAdmin.password, 'TestPassword123!');
    assert.equal(await bcrypt.compare('TestPassword123!', storedAdmin.password), true);
  });

  test('expired and non-expiring JWTs are rejected', async () => {
    const expiredToken = jwt.sign(
      { sub: admin.id, role: 'admin' },
      TEST_JWT_SECRET,
      { algorithm: 'HS256', expiresIn: -1 },
    );
    const expired = await request
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${expiredToken}`);
    assert.equal(expired.status, 401);

    const noExpiryToken = jwt.sign(
      { sub: admin.id, role: 'admin' },
      TEST_JWT_SECRET,
      { algorithm: 'HS256' },
    );
    const noExpiry = await request
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${noExpiryToken}`);
    assert.equal(noExpiry.status, 401);
  });

  test('CORS allows development localhost and only explicit production origins', async () => {
    const originalNodeEnv = process.env.NODE_ENV;
    const originalOrigins = process.env.FRONTEND_ORIGINS;
    try {
      process.env.NODE_ENV = 'development';
      process.env.FRONTEND_ORIGINS = '';
      const local = await request
        .get('/')
        .set('Origin', 'http://localhost:5173');
      assert.equal(local.status, 200);
      assert.equal(local.headers['access-control-allow-origin'], 'http://localhost:5173');
      const preflight = await request
        .options('/api/members')
        .set('Origin', 'http://localhost:5173')
        .set('Access-Control-Request-Method', 'GET');
      assert.equal(preflight.status, 204);
      assert.equal(preflight.headers['access-control-allow-origin'], 'http://localhost:5173');

      process.env.NODE_ENV = 'production';
      process.env.FRONTEND_ORIGINS = 'https://members.example.test';
      const allowed = await request
        .get('/')
        .set('Origin', 'https://members.example.test');
      assert.equal(allowed.status, 200);
      assert.equal(allowed.headers['access-control-allow-origin'], 'https://members.example.test');

      const rejected = await request
        .get('/')
        .set('Origin', 'http://localhost:5173');
      assert.equal(rejected.status, 403);
      assert.equal(rejected.body.message, 'Origin is not allowed.');

      const noOrigin = await request.get('/');
      assert.equal(noOrigin.status, 200);
    } finally {
      process.env.NODE_ENV = originalNodeEnv;
      process.env.FRONTEND_ORIGINS = originalOrigins;
    }
  });

  test('Helmet headers and malformed JSON errors are safe', async () => {
    const health = await request.get('/');
    assert.equal(health.status, 200);
    assert.equal(health.headers['x-content-type-options'], 'nosniff');
    assert.ok(health.headers['x-frame-options']);

    const malformed = await request
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":');
    assert.equal(malformed.status, 400);
    assert.equal(malformed.body.message, 'Invalid request.');
    assert.equal(JSON.stringify(malformed.body).includes('email'), false);
  });

  test('admin profile operations update and password change works', async () => {
    const updatedName = `MemberHub Test Admin ${runId}`;
    const updatedEmail = `memberhub-test-admin-updated-${runId}@example.test`;
    const profileUpdate = await request
      .put('/api/auth/me')
      .set(auth())
      .send({ name: updatedName, email: updatedEmail });
    assert.equal(profileUpdate.status, 200);
    assert.equal(profileUpdate.body.user.name, updatedName);
    assert.equal(profileUpdate.body.user.email, updatedEmail);

    const passwordChange = await request
      .patch('/api/auth/me/password')
      .set(auth())
      .send({
        currentPassword: 'TestPassword123!',
        newPassword: 'UpdatedTestPassword123!',
      });
    assert.equal(passwordChange.status, 200);

    const login = await request
      .post('/api/auth/login')
      .send({ email: updatedEmail, password: 'UpdatedTestPassword123!' });
    assert.equal(login.status, 200);
  });

  test('member validation and duplicate prevention reject bad records', async () => {
    const member = await createMember();

    const duplicate = await request
      .post('/api/members')
      .set(auth())
      .send(memberPayload({
        email: member.email,
        membershipId: `another-${runId}`,
      }));
    assert.equal(duplicate.status, 409);

    const duplicateMembershipId = await request
      .post('/api/members')
      .set(auth())
      .send(memberPayload({
        email: `another-${runId}@example.test`,
        membershipId: member.membershipId,
      }));
    assert.equal(duplicateMembershipId.status, 409);

    const invalid = await request
      .post('/api/members')
      .set(auth())
      .send(memberPayload({ email: 'not-an-email', membershipType: 'Unknown' }));
    assert.equal(invalid.status, 400);

    const missing = await request
      .post('/api/members')
      .set(auth())
      .send({ fullName: 'Missing Fields' });
    assert.equal(missing.status, 400);

    const invalidDates = await request
      .post('/api/members')
      .set(auth())
      .send(memberPayload({
        joinDate: '2027-01-01',
        expiryDate: '2026-01-01',
      }));
    assert.equal(invalidDates.status, 400);

    const invalidPhone = await request
      .post('/api/members')
      .set(auth())
      .send(memberPayload({ phoneNumber: 'call me maybe' }));
    assert.equal(invalidPhone.status, 400);

    const impossibleDate = await request
      .post('/api/members')
      .set(auth())
      .send(memberPayload({ joinDate: '2026-02-31' }));
    assert.equal(impossibleDate.status, 400);
  });

  test('member CRUD supports read, update, search, and pagination', async () => {
    const member = await createMember();
    for (let index = 0; index < 12; index += 1) {
      await createMember();
    }

    const read = await request
      .get(`/api/members/${member._id}`)
      .set(auth());
    assert.equal(read.status, 200);
    assert.equal(read.body.data.fullName, member.fullName);

    const update = await request
      .put(`/api/members/${member._id}`)
      .set(auth())
      .send({ phoneNumber: '555-0199', status: 'pending' });
    assert.equal(update.status, 200);
    assert.equal(update.body.data.phoneNumber, '555-0199');

    const search = await request
      .get('/api/members')
      .set(auth())
      .query({ search: member.membershipId, page: 1, limit: 5 });
    assert.equal(search.status, 200);
    assert.equal(search.body.data.members.length, 1);
    assert.equal(search.body.data.pagination.limit, 5);

    const page = await request
      .get('/api/members')
      .set(auth())
      .query({ page: 2, limit: 5 });
    assert.equal(page.status, 200);
    assert.equal(page.body.data.members.length, 5);
    assert.equal(page.body.data.pagination.page, 2);
    assert.equal(page.body.data.pagination.limit, 5);
    assert.ok(page.body.data.pagination.total >= 12);

    const deleted = await request
      .delete(`/api/members/${member._id}`)
      .set(auth());
    assert.equal(deleted.status, 200);
    createdMemberIds.delete(member._id);

    const missing = await request
      .get(`/api/members/${member._id}`)
      .set(auth());
    assert.equal(missing.status, 404);
  });

  test('delete member removes no unrelated record for a member without relationships', async () => {
    const member = await createMember();
    const unrelated = await createMember();

    const deleted = await request
      .delete(`/api/members/${member._id}`)
      .set(auth());
    assert.equal(deleted.status, 200);
    assert.equal(deleted.body.success, true);
    assert.equal(deleted.body.data.deleted.renewals, 0);
    assert.equal(deleted.body.data.deleted.certificates, 0);
    assert.equal(deleted.body.data.deleted.documents, 0);
    createdMemberIds.delete(member._id);

    const missing = await Member.findById(member._id).lean();
    const unrelatedRecord = await Member.findById(unrelated._id).lean();
    assert.equal(missing, null);
    assert.ok(unrelatedRecord);
  });

  test('delete member cascades renewal history through the real renewal API', async () => {
    const member = await createMember({
      expiryDate: '2026-01-01',
      status: 'expired',
    });
    const renewal = await request
      .post(`/api/renewals/${member._id}/renew`)
      .set(auth())
      .send({ durationMonths: 12 });
    assert.equal(renewal.status, 201);
    createdRenewalIds.add(renewal.body.data.renewal._id);

    const before = await MembershipRenewal.countDocuments({ member: member._id });
    assert.equal(before, 1);

    const deleted = await request
      .delete(`/api/members/${member._id}`)
      .set(auth());
    assert.equal(deleted.status, 200);
    assert.equal(deleted.body.data.deleted.renewals, 1);
    createdMemberIds.delete(member._id);
    createdRenewalIds.delete(renewal.body.data.renewal._id);

    assert.equal(await MembershipRenewal.countDocuments({ member: member._id }), 0);
  });

  test('delete member removes only its certificate metadata and exact PDF file', async () => {
    const member = await createMember();
    const unrelated = await createMember();
    const unrelatedCertificatePath = path.join(
      __dirname,
      '..',
      'uploads',
      'certificates',
      `unrelated-${runId}.pdf`,
    );
    await fs.promises.writeFile(unrelatedCertificatePath, 'unrelated-certificate');
    createdFilePaths.add(unrelatedCertificatePath);

    const generated = await request
      .post(`/api/certificates/members/${member._id}`)
      .set(auth());
    assert.equal(generated.status, 201);
    createdCertificateIds.add(generated.body.data._id);

    const certificate = await Certificate.findById(generated.body.data._id).lean();
    const certificatePath = path.join(
      __dirname,
      '..',
      'uploads',
      'certificates',
      certificate.fileName,
    );
    createdFilePaths.add(certificatePath);

    const deleted = await request
      .delete(`/api/members/${member._id}`)
      .set(auth());
    assert.equal(deleted.status, 200);
    assert.equal(deleted.body.data.deleted.certificates, 1);
    createdMemberIds.delete(member._id);
    createdCertificateIds.delete(generated.body.data._id);

    assert.equal(await Certificate.countDocuments({ member: member._id }), 0);
    await assert.rejects(fs.promises.access(certificatePath), { code: 'ENOENT' });
    await fs.promises.access(unrelatedCertificatePath);
    assert.ok(await Member.findById(unrelated._id).lean());
  });

  test('delete member removes its documents and exact files without touching unrelated files', async () => {
    const member = await createMember();
    const unrelated = await createMember();

    const uploaded = await request
      .post(`/api/documents/members/${member._id}`)
      .set(auth())
      .field('category', 'document')
      .attach('file', Buffer.from('%PDF-1.4 test'), {
        filename: 'delete-test.pdf',
        contentType: 'application/pdf',
      });
    assert.equal(uploaded.status, 201);
    createdDocumentIds.add(uploaded.body.data.id);

    const document = await MemberDocument.findById(uploaded.body.data.id).lean();
    const documentPath = path.join(
      __dirname,
      '..',
      'uploads',
      'member-documents',
      document.storageName,
    );
    createdFilePaths.add(documentPath);

    const unrelatedDocumentPath = path.join(
      __dirname,
      '..',
      'uploads',
      'member-documents',
      `unrelated-${runId}.pdf`,
    );
    await fs.promises.writeFile(unrelatedDocumentPath, 'unrelated-document');
    createdFilePaths.add(unrelatedDocumentPath);

    const deleted = await request
      .delete(`/api/members/${member._id}`)
      .set(auth());
    assert.equal(deleted.status, 200);
    assert.equal(deleted.body.data.deleted.documents, 1);
    createdMemberIds.delete(member._id);
    createdDocumentIds.delete(uploaded.body.data.id);

    assert.equal(await MemberDocument.countDocuments({ member: member._id }), 0);
    await assert.rejects(fs.promises.access(documentPath), { code: 'ENOENT' });
    await fs.promises.access(unrelatedDocumentPath);
    assert.ok(await Member.findById(unrelated._id).lean());
  });

  test('member deletion handles missing and invalid IDs clearly', async () => {
    const missingId = new mongoose.Types.ObjectId();
    const missing = await request
      .delete(`/api/members/${missingId}`)
      .set(auth());
    assert.equal(missing.status, 404);
    assert.equal(missing.body.message, 'Member not found.');

    const invalid = await request
      .delete('/api/members/not-an-object-id')
      .set(auth());
    assert.equal(invalid.status, 400);
    assert.equal(invalid.body.success, false);
  });

  test('member deletion reports file cleanup failure safely', async () => {
    const member = await createMember();
    const blockedDirectoryName = `blocked-${runId}`;
    const blockedDirectoryPath = path.join(
      __dirname,
      '..',
      'uploads',
      'member-documents',
      blockedDirectoryName,
    );
    await fs.promises.mkdir(blockedDirectoryPath, { recursive: false });

    const document = await MemberDocument.create({
      member: member._id,
      category: 'document',
      originalName: 'blocked-directory.pdf',
      storageName: blockedDirectoryName,
      mimeType: 'application/pdf',
      size: 1,
      uploadedBy: admin.id,
    });
    createdDocumentIds.add(document._id);

    const deleted = await request
      .delete(`/api/members/${member._id}`)
      .set(auth());
    assert.equal(deleted.status, 200);
    assert.equal(deleted.body.success, true);
    assert.ok(deleted.body.data.cleanupWarnings.length > 0);
    createdMemberIds.delete(member._id);
    createdDocumentIds.delete(document._id);

    assert.equal(await Member.findById(member._id).lean(), null);
    assert.equal(await MemberDocument.countDocuments({ member: member._id }), 0);
    await fs.promises.access(blockedDirectoryPath);
    await fs.promises.rm(blockedDirectoryPath, { recursive: true, force: true });
  });

  test('active renewals accept 2, 4, 6, and 12 months', async () => {
    for (const durationMonths of [2, 4, 6, 12]) {
      const member = await createMember({
        expiryDate: '2031-01-31',
        status: 'active',
      });
      const previousExpiry = new Date(member.expiryDate);
      const renewed = await request
        .post(`/api/renewals/${member._id}/renew`)
        .set(auth())
        .send({ durationMonths });
      assert.equal(renewed.status, 201);
      createdRenewalIds.add(renewed.body.data.renewal._id);

      const expected = addUtcMonthsForTest(previousExpiry, durationMonths);
      assert.equal(
        renewed.body.data.member.expiryDate.slice(0, 10),
        expected.toISOString().slice(0, 10),
      );
      assert.equal(renewed.body.data.renewal.durationMonths, durationMonths);

      const history = await request
        .get(`/api/renewals/${member._id}/history`)
        .set(auth());
      assert.equal(history.status, 200);
      assert.equal(history.body.data.length, 1);
    }
  });

  test('unsupported renewal durations are rejected without changing a member', async () => {
    const member = await createMember({
      expiryDate: '2031-02-28',
      status: 'active',
    });
    const before = await Member.findById(member._id).lean();

    const rejected = await request
      .post(`/api/renewals/${member._id}/renew`)
      .set(auth())
      .send({ durationMonths: 3 });
    assert.equal(rejected.status, 400);

    const after = await Member.findById(member._id).lean();
    assert.equal(after.expiryDate.toISOString(), before.expiryDate.toISOString());
    assert.equal(await MembershipRenewal.countDocuments({ member: member._id }), 0);
  });

  test('renewal supports legacy members without a stored revision field', async () => {
    const member = await createMember({
      expiryDate: '2031-02-28',
      status: 'active',
    });
    await Member.updateOne({ _id: member._id }, { $unset: { renewalRevision: 1 } });

    const renewed = await request
      .post(`/api/renewals/${member._id}/renew`)
      .set(auth())
      .send({ durationMonths: 2 });
    assert.equal(renewed.status, 201);
    createdRenewalIds.add(renewed.body.data.renewal._id);
    assert.equal(renewed.body.data.member.renewalRevision, 1);
  });

  test('renewal-history failure rolls back standalone member changes', async () => {
    const member = await createMember({
      expiryDate: '2031-02-28',
      status: 'pending',
    });
    const originalCreate = MembershipRenewal.create;
    MembershipRenewal.create = async () => {
      throw new Error('Simulated renewal-history write failure.');
    };

    let response;
    try {
      response = await request
        .post(`/api/renewals/${member._id}/renew`)
        .set(auth())
        .send({ durationMonths: 2 });
    } finally {
      MembershipRenewal.create = originalCreate;
    }

    assert.equal(response.status, 500);
    const storedMember = await Member.findById(member._id).lean();
    assert.equal(storedMember.expiryDate.toISOString(), new Date(member.expiryDate).toISOString());
    assert.equal(storedMember.status, 'pending');
    assert.equal(storedMember.renewalRevision, 0);
    assert.equal(await MembershipRenewal.countDocuments({ member: member._id }), 0);
  });

  test('concurrent renewal requests produce exactly one renewal event', async () => {
    const member = await createMember({
      expiryDate: '2031-03-31',
      status: 'active',
    });

    const responses = await Promise.all([
      request.post(`/api/renewals/${member._id}/renew`).set(auth()).send({ durationMonths: 2 }),
      request.post(`/api/renewals/${member._id}/renew`).set(auth()).send({ durationMonths: 2 }),
    ]);
    const successes = responses.filter((response) => response.status === 201);
    const conflicts = responses.filter((response) => response.status === 409);
    assert.equal(successes.length, 1);
    assert.equal(conflicts.length, 1);

    const renewalRecords = await MembershipRenewal.find({ member: member._id }).lean();
    assert.equal(renewalRecords.length, 1);
    if (renewalRecords[0]._id) createdRenewalIds.add(renewalRecords[0]._id.toString());

    const storedMember = await Member.findById(member._id).lean();
    assert.equal(storedMember.expiryDate.toISOString(), renewalRecords[0].newExpiryDate.toISOString());
  });

  test('idempotency replay returns the original renewal without duplicate history', async () => {
    const member = await createMember({
      expiryDate: '2031-04-30',
      status: 'active',
    });
    const idempotencyKey = `renewal-${runId}-${member._id}`;

    const first = await request
      .post(`/api/renewals/${member._id}/renew`)
      .set(auth())
      .set('Idempotency-Key', idempotencyKey)
      .send({ durationMonths: 4 });
    assert.equal(first.status, 201);
    createdRenewalIds.add(first.body.data.renewal._id);

    const replay = await request
      .post(`/api/renewals/${member._id}/renew`)
      .set(auth())
      .set('Idempotency-Key', idempotencyKey)
      .send({ durationMonths: 4 });
    assert.equal(replay.status, 200);
    assert.equal(replay.body.data.renewal._id, first.body.data.renewal._id);

    const mismatched = await request
      .post(`/api/renewals/${member._id}/renew`)
      .set(auth())
      .set('Idempotency-Key', idempotencyKey)
      .send({ durationMonths: 6 });
    assert.equal(mismatched.status, 409);

    assert.equal(await MembershipRenewal.countDocuments({
      member: member._id,
      idempotencyKey,
    }), 1);
  });

  test('renewal calculation and renewal history are persisted', async () => {
    const member = await createMember({
      expiryDate: '2026-01-01',
      status: 'expired',
    });

    const renewal = await request
      .post(`/api/renewals/${member._id}/renew`)
      .set(auth())
      .send({ durationMonths: 6, membershipType: 'Premium' });
    assert.equal(renewal.status, 201);
    createdRenewalIds.add(renewal.body.data.renewal._id);

    const renewedExpiry = new Date(renewal.body.data.member.expiryDate);
    const now = new Date();
    const expectedBase = new Date(Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
    ));
    const expectedExpiry = new Date(expectedBase);
    expectedExpiry.setUTCMonth(expectedExpiry.getUTCMonth() + 6);
    assert.equal(
      renewedExpiry.toISOString().slice(0, 10),
      expectedExpiry.toISOString().slice(0, 10),
    );

    const history = await request
      .get(`/api/renewals/${member._id}/history`)
      .set(auth());
    assert.equal(history.status, 200);
    assert.equal(history.body.data.length, 1);
    assert.equal(history.body.data[0].durationMonths, 6);
  });

  test('certificate generation and download work', async () => {
    const member = await createMember();
    const generated = await request
      .post(`/api/certificates/members/${member._id}`)
      .set(auth());
    assert.equal(generated.status, 201);
    assert.ok(generated.body.data.certificateNumber);
    createdCertificateIds.add(generated.body.data._id);

    const downloaded = await request
      .get(`/api/certificates/${generated.body.data._id}/download`)
      .set(auth())
      .buffer(true)
      .parse((response, callback) => {
        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () => callback(null, Buffer.concat(chunks)));
      });
    assert.equal(downloaded.status, 200);
    assert.ok(downloaded.body.length > 100);
  });

  test('document upload and download work', async () => {
    const member = await createMember();
    const uploaded = await request
      .post(`/api/documents/members/${member._id}`)
      .set(auth())
      .field('category', 'document')
      .attach('file', Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]), {
        filename: '..\\..\\test-document.pdf',
        contentType: 'application/pdf',
      });
    assert.equal(uploaded.status, 201);
    createdDocumentIds.add(uploaded.body.data.id);
    assert.match(uploaded.body.data.originalName, /^[\w.-]+$/);

    const storedDocument = await MemberDocument.findById(uploaded.body.data.id).lean();
    assert.match(storedDocument.storageName, /^[a-f0-9]{32}\.pdf$/);
    assert.equal(path.dirname(path.resolve(UPLOAD_DIRECTORY, storedDocument.storageName)), UPLOAD_DIRECTORY);

    const downloaded = await request
      .get(`/api/documents/${uploaded.body.data.id}/download`)
      .set(auth())
      .buffer(true)
      .parse((response, callback) => {
        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () => callback(null, Buffer.concat(chunks)));
      });
    assert.equal(downloaded.status, 200);
    assert.ok(downloaded.body.length > 0);
  });

  test('document uploads require auth, allowed types, matching MIME, and valid signatures', async () => {
    const member = await createMember();
    const initialFiles = new Set((await fs.promises.readdir(UPLOAD_DIRECTORY)));

    const unauthorized = await request
      .post(`/api/documents/members/${member._id}`)
      .field('category', 'document')
      .attach('file', Buffer.from('%PDF-1.4 test'), {
        filename: 'unauthorized.pdf',
        contentType: 'application/pdf',
      });
    assert.equal(unauthorized.status, 401);

    const unsupported = await request
      .post(`/api/documents/members/${member._id}`)
      .set(auth())
      .field('category', 'document')
      .attach('file', Buffer.from('not allowed'), {
        filename: 'unsupported.txt',
        contentType: 'text/plain',
      });
    assert.equal(unsupported.status, 400);

    const mismatchedMime = await request
      .post(`/api/documents/members/${member._id}`)
      .set(auth())
      .field('category', 'document')
      .attach('file', Buffer.from('not a pdf'), {
        filename: 'fake.pdf',
        contentType: 'application/pdf',
      });
    assert.equal(mismatchedMime.status, 400);
    assert.match(mismatchedMime.body.message, /contents do not match/);

    const oversized = await request
      .post(`/api/documents/members/${member._id}`)
      .set(auth())
      .field('category', 'document')
      .attach('file', Buffer.alloc(10 * 1024 * 1024 + 1, 0x41), {
        filename: 'oversized.pdf',
        contentType: 'application/pdf',
      });
    assert.equal(oversized.status, 413);
    assert.deepEqual(new Set(await fs.promises.readdir(UPLOAD_DIRECTORY)), initialFiles);
  });

  test('CSV export and dashboard statistics return test database data', async () => {
    await createMember();

    const dashboard = await request
      .get('/api/dashboard/stats')
      .set(auth());
    assert.equal(dashboard.status, 200);
    assert.equal(typeof dashboard.body.data.totalMembers, 'number');

    const csv = await request
      .get('/api/reports/export.csv')
      .set(auth());
    assert.equal(csv.status, 200);
    assert.match(csv.headers['content-type'], /^text\/csv/);
    assert.match(csv.text, /fullName/);

    const report = await request
      .get('/api/reports')
      .set(auth())
      .query({ page: 1, limit: 50 });
    assert.equal(report.status, 200);
    assert.equal(typeof report.body.data.summary.total, 'number');
  });

  test('invalid member IDs and unauthorized routes are rejected', async () => {
    const invalidId = await request
      .get('/api/members/not-an-object-id')
      .set(auth());
    assert.equal(invalidId.status, 400);

    const unauthorizedMember = await request
      .get('/api/members');
    assert.equal(unauthorizedMember.status, 401);

    const invalidRenewal = await request
      .post('/api/renewals/not-an-object-id/renew')
      .set(auth())
      .send({ durationMonths: 12 });
    assert.equal(invalidRenewal.status, 400);

    const missingMember = await request
      .post(`/api/renewals/${new mongoose.Types.ObjectId()}/renew`)
      .set(auth())
      .send({ durationMonths: 12 });
    assert.equal(missingMember.status, 404);

    const invalidPagination = await request
      .get('/api/members')
      .set(auth())
      .query({ page: 0, limit: 101 });
    assert.equal(invalidPagination.status, 400);
  });

  test('authentication endpoints apply rate limits', async () => {
    const loginResponses = [];
    for (let attempt = 0; attempt < 7; attempt += 1) {
      loginResponses.push(await request
        .post('/api/auth/login')
        .send({ email: `bad-${attempt}@example.test`, password: 'wrong-password' }));
    }
    assert.ok(loginResponses.some((response) => response.status === 429));

    const registrationResponses = [];
    for (let attempt = 0; attempt < 7; attempt += 1) {
      registrationResponses.push(await request
        .post('/api/auth/register')
        .send({ name: 'Invalid Registration' }));
    }
    assert.ok(registrationResponses.some((response) => response.status === 429));

    const passwordResponses = [];
    for (let attempt = 0; attempt < 7; attempt += 1) {
      passwordResponses.push(await request
        .patch('/api/auth/me/password')
        .set(auth())
        .send({
          currentPassword: 'wrong-current-password',
          newPassword: 'NewPassword123!',
        }));
    }
    assert.ok(passwordResponses.some((response) => response.status === 429));

    const profileResponses = [];
    for (let attempt = 0; attempt < 12; attempt += 1) {
      profileResponses.push(await request
        .put('/api/auth/me')
        .set(auth())
        .send({ unsupported: true }));
    }
    assert.ok(profileResponses.some((response) => response.status === 429));
  });
});
