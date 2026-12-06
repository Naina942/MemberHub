const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const PDFDocument = require('pdfkit');
const Certificate = require('../models/Certificate');
const Member = require('../models/Member');
const WorkspaceSettings = require('../models/WorkspaceSettings');
const { sendCertificateEmail } = require('../utils/emailService');

const CERTIFICATE_DIRECTORY = path.resolve(__dirname, '..', 'uploads', 'certificates');
fs.mkdirSync(CERTIFICATE_DIRECTORY, { recursive: true });

async function removeCertificateFile(filePath) {
  try {
    await fs.promises.unlink(filePath);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error('Unable to remove certificate file:', error.code || error.name);
    }
  }
}

function isValidId(id) {
  return mongoose.isValidObjectId(id);
}

function buildCertificateNumber() {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return `MH-CERT-${date}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

function publicCertificate(certificate) {
  const data = typeof certificate.toObject === 'function' ? certificate.toObject() : certificate;
  return {
    _id: data._id,
    member: data.member,
    certificateNumber: data.certificateNumber,
    organizationName: data.organizationName,
    membershipType: data.membershipType,
    issueDate: data.issueDate,
    expiryDate: data.expiryDate,
    generatedAt: data.generatedAt,
    downloadUrl: `/api/certificates/${data._id}/download`,
  };
}

function createPdf(member, details, filePath) {
  return new Promise((resolve, reject) => {
    const document = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 48 });
    const output = fs.createWriteStream(filePath);
    document.on('error', reject);
    output.on('error', reject);
    output.on('finish', resolve);
    document.pipe(output);

    const width = document.page.width;
    const height = document.page.height;
    document.rect(22, 22, width - 44, height - 44).lineWidth(2).stroke('#6659d9');
    document.rect(32, 32, width - 64, height - 64).lineWidth(0.75).stroke('#d7d2fa');
    document.fillColor('#6659d9').font('Helvetica-Bold').fontSize(13)
      .text(details.organizationName, 70, 76, { align: 'center' });
    document.fillColor('#22283a').font('Helvetica-Bold').fontSize(34)
      .text('CERTIFICATE OF MEMBERSHIP', 70, 119, { align: 'center' });
    document.fillColor('#71798a').font('Helvetica').fontSize(15)
      .text('This certifies that', 70, 185, { align: 'center' });
    document.fillColor('#282345').font('Helvetica-Bold').fontSize(30)
      .text(member.fullName, 70, 218, { align: 'center', width: width - 140 });
    document.fillColor('#596174').font('Helvetica').fontSize(15)
      .text(`is a registered ${member.membershipType} member.`, 70, 270, { align: 'center' });
    document.fillColor('#343b4c').font('Helvetica').fontSize(12)
      .text(`Membership ID: ${member.membershipId}`, 70, 318, { align: 'center' });
    document.text(`Certificate number: ${details.certificateNumber}`, 70, 342, { align: 'center' });
    document.text(`Issue date: ${details.issueDate.toISOString().slice(0, 10)}`, 70, 366, { align: 'center' });
    document.text(`Expiry date: ${details.expiryDate.toISOString().slice(0, 10)}`, 70, 390, { align: 'center' });
    document.moveTo(width / 2 - 115, height - 91).lineTo(width / 2 + 115, height - 91)
      .lineWidth(0.75).stroke('#aeb4c0');
    document.fillColor('#71798a').fontSize(10)
      .text('Authorized membership administration', width / 2 - 150, height - 78, {
        align: 'center',
        width: 300,
      });
    document.end();
  });
}

async function generateForMember(member, generatedBy, existingCertificate = null) {
  const now = new Date();
  const settings = await WorkspaceSettings.findById('workspace').select('organizationName').lean();
  const organizationName = (
    settings?.organizationName || process.env.ORGANIZATION_NAME || 'MemberHub'
  ).trim().slice(0, 120);
  const certificateNumber = existingCertificate?.certificateNumber || buildCertificateNumber();
  const fileName = `${crypto.randomBytes(16).toString('hex')}.pdf`;
  const filePath = path.join(CERTIFICATE_DIRECTORY, fileName);
  const details = {
    certificateNumber,
    organizationName,
    membershipType: member.membershipType,
    issueDate: now,
    expiryDate: member.expiryDate,
  };

  try {
    await createPdf(member, details, filePath);
    let certificate;
    if (existingCertificate) {
      existingCertificate.organizationName = organizationName;
      existingCertificate.membershipType = member.membershipType;
      existingCertificate.issueDate = now;
      existingCertificate.expiryDate = member.expiryDate;
      existingCertificate.fileName = fileName;
      existingCertificate.generatedBy = generatedBy;
      existingCertificate.generatedAt = now;
      certificate = await existingCertificate.save();
    } else {
      certificate = await Certificate.create({
        member: member._id,
        ...details,
        fileName,
        generatedBy,
        generatedAt: now,
      });
    }
    return { certificate, previousFileName: existingCertificate?.fileName };
  } catch (error) {
    await removeCertificateFile(filePath);
    throw error;
  }
}

function sendFailure(res, error) {
  if (error.name === 'ValidationError' || error.name === 'CastError') {
    return res.status(400).json({ success: false, message: 'Certificate data is invalid.' });
  }
  console.error('Certificate request failed:', error.name || 'Error');
  return res.status(500).json({ success: false, message: 'Unable to process certificate request.' });
}

async function generateCertificate(req, res) {
  if (!isValidId(req.params.memberId)) {
    return res.status(400).json({ success: false, message: 'Invalid member ID.' });
  }
  try {
    const member = await Member.findById(req.params.memberId);
    if (!member) {
      return res.status(404).json({ success: false, message: 'Member not found.' });
    }
    const { certificate } = await generateForMember(member, req.user._id);
    const email = await sendCertificateEmail(member, certificate.certificateNumber);
    return res.status(201).json({
      success: true,
      message: 'Certificate generated successfully.',
      data: {
        ...publicCertificate(certificate),
        email,
      },
    });
  } catch (error) {
    return sendFailure(res, error);
  }
}

async function getMemberCertificates(req, res) {
  if (!isValidId(req.params.memberId)) {
    return res.status(400).json({ success: false, message: 'Invalid member ID.' });
  }
  try {
    const memberExists = await Member.exists({ _id: req.params.memberId });
    if (!memberExists) {
      return res.status(404).json({ success: false, message: 'Member not found.' });
    }
    const certificates = await Certificate.find({ member: req.params.memberId })
      .sort({ generatedAt: -1 })
      .lean();
    return res.status(200).json({
      success: true,
      data: certificates.map((certificate) => ({
        ...publicCertificate(certificate),
      })),
    });
  } catch (error) {
    return sendFailure(res, error);
  }
}

async function regenerateCertificate(req, res) {
  if (!isValidId(req.params.certificateId)) {
    return res.status(400).json({ success: false, message: 'Invalid certificate ID.' });
  }
  try {
    const certificate = await Certificate.findById(req.params.certificateId);
    if (!certificate) {
      return res.status(404).json({ success: false, message: 'Certificate not found.' });
    }
    const member = await Member.findById(certificate.member);
    if (!member) {
      return res.status(404).json({ success: false, message: 'Member not found.' });
    }
    const previousFileName = certificate.fileName;
    const result = await generateForMember(member, req.user._id, certificate);
    if (previousFileName && previousFileName !== result.certificate.fileName) {
      await removeCertificateFile(path.join(CERTIFICATE_DIRECTORY, previousFileName));
    }
    const email = await sendCertificateEmail(member, result.certificate.certificateNumber);
    return res.status(200).json({
      success: true,
      message: 'Certificate regenerated successfully.',
      data: {
        ...publicCertificate(result.certificate),
        email,
      },
    });
  } catch (error) {
    return sendFailure(res, error);
  }
}

async function downloadCertificate(req, res) {
  if (!isValidId(req.params.certificateId)) {
    return res.status(400).json({ success: false, message: 'Invalid certificate ID.' });
  }
  try {
    const certificate = await Certificate.findById(req.params.certificateId).lean();
    if (!certificate) {
      return res.status(404).json({ success: false, message: 'Certificate not found.' });
    }
    if (path.basename(certificate.fileName) !== certificate.fileName) {
      return res.status(400).json({ success: false, message: 'Certificate file reference is invalid.' });
    }
    const filePath = path.join(CERTIFICATE_DIRECTORY, certificate.fileName);
    await fs.promises.access(filePath, fs.constants.R_OK);
    return res.download(filePath, `${certificate.certificateNumber}.pdf`, (error) => {
      if (error && !res.headersSent) {
        console.error('Certificate download failed:', error.code || error.name);
        res.status(500).json({ success: false, message: 'Unable to download certificate.' });
      }
    });
  } catch (error) {
    if (error.code === 'ENOENT') {
      return res.status(404).json({ success: false, message: 'Certificate file not found.' });
    }
    return sendFailure(res, error);
  }
}

module.exports = {
  downloadCertificate,
  generateCertificate,
  getMemberCertificates,
  regenerateCertificate,
};
