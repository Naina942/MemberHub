const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const Member = require('../models/Member');
const MemberDocument = require('../models/MemberDocument');
const { UPLOAD_DIRECTORY } = require('../middleware/uploadMiddleware');

function isValidId(id) {
  return mongoose.isValidObjectId(id);
}

async function removeFile(filePath) {
  try {
    await fs.promises.unlink(filePath);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error('Unable to remove uploaded file:', error.code || error.name);
    }
  }
}

function publicDocument(document) {
  return {
    id: document._id,
    member: document.member,
    category: document.category,
    originalName: document.originalName,
    mimeType: document.mimeType,
    size: document.size,
    createdAt: document.createdAt,
    downloadUrl: `/api/documents/${document._id}/download`,
  };
}

function sendFailure(res, error) {
  if (error.code === 11000) {
    return res.status(409).json({ success: false, message: 'A document with this identifier already exists.' });
  }
  if (error.name === 'ValidationError' || error.name === 'CastError') {
    return res.status(400).json({ success: false, message: 'Document request is invalid.' });
  }
  console.error('Document request failed:', error.name || 'Error');
  return res.status(500).json({ success: false, message: 'Unable to process document request.' });
}

async function uploadMemberDocument(req, res) {
  if (!isValidId(req.params.memberId)) {
    if (req.file) await removeFile(req.file.path);
    return res.status(400).json({ success: false, message: 'Invalid member ID.' });
  }
  if (!req.file) {
    return res.status(400).json({ success: false, message: 'Choose a file to upload.' });
  }

  const category = req.body.category;
  if (!['profile-image', 'document'].includes(category)) {
    await removeFile(req.file.path);
    return res.status(400).json({
      success: false,
      message: 'category must be profile-image or document.',
    });
  }
  if (category === 'profile-image' && !req.file.mimetype.startsWith('image/')) {
    await removeFile(req.file.path);
    return res.status(400).json({
      success: false,
      message: 'Profile images must be JPG, PNG, or WEBP files.',
    });
  }

  try {
    const member = await Member.findById(req.params.memberId);
    if (!member) {
      await removeFile(req.file.path);
      return res.status(404).json({ success: false, message: 'Member not found.' });
    }

    let document;
    try {
      document = await MemberDocument.create({
        member: member._id,
        category,
        originalName: path.basename(req.file.originalname).replace(/[^\w.-]/g, '_').slice(0, 120),
        storageName: req.file.filename,
        mimeType: req.file.mimetype,
        size: req.file.size,
        uploadedBy: req.user._id,
      });
      if (category === 'profile-image') {
        member.profileImage = document._id.toString();
        await member.save();
      }
    } catch (error) {
      if (document) await document.deleteOne();
      throw error;
    }
    return res.status(201).json({
      success: true,
      message: 'Document uploaded successfully.',
      data: publicDocument(document),
    });
  } catch (error) {
    await removeFile(req.file.path);
    return sendFailure(res, error);
  }
}

async function getMemberDocuments(req, res) {
  if (!isValidId(req.params.memberId)) {
    return res.status(400).json({ success: false, message: 'Invalid member ID.' });
  }
  try {
    const memberExists = await Member.exists({ _id: req.params.memberId });
    if (!memberExists) {
      return res.status(404).json({ success: false, message: 'Member not found.' });
    }
    const documents = await MemberDocument.find({ member: req.params.memberId })
      .sort({ createdAt: -1 })
      .lean();
    return res.status(200).json({
      success: true,
      data: documents.map(publicDocument),
    });
  } catch (error) {
    return sendFailure(res, error);
  }
}

async function downloadDocument(req, res) {
  if (!isValidId(req.params.documentId)) {
    return res.status(400).json({ success: false, message: 'Invalid document ID.' });
  }
  try {
    const document = await MemberDocument.findById(req.params.documentId).lean();
    if (!document) {
      return res.status(404).json({ success: false, message: 'Document not found.' });
    }
    if (path.basename(document.storageName) !== document.storageName) {
      return res.status(400).json({ success: false, message: 'Document file reference is invalid.' });
    }
    const filePath = path.join(UPLOAD_DIRECTORY, document.storageName);
    await fs.promises.access(filePath, fs.constants.R_OK);
    return res.download(filePath, document.originalName, (error) => {
      if (error && !res.headersSent) {
        console.error('Document download failed:', error.code || error.name);
        res.status(500).json({ success: false, message: 'Unable to download document.' });
      }
    });
  } catch (error) {
    if (error.code === 'ENOENT') {
      return res.status(404).json({ success: false, message: 'Document file not found.' });
    }
    return sendFailure(res, error);
  }
}

async function deleteDocument(req, res) {
  if (!isValidId(req.params.documentId)) {
    return res.status(400).json({ success: false, message: 'Invalid document ID.' });
  }
  try {
    const document = await MemberDocument.findById(req.params.documentId);
    if (!document) {
      return res.status(404).json({ success: false, message: 'Document not found.' });
    }
    const member = await Member.findById(document.member);
    if (member && member.profileImage === document._id.toString()) {
      member.profileImage = null;
      await member.save();
    }
    await document.deleteOne();
    await removeFile(path.join(UPLOAD_DIRECTORY, document.storageName));
    return res.status(200).json({
      success: true,
      message: 'Document deleted successfully.',
      data: { id: document._id },
    });
  } catch (error) {
    return sendFailure(res, error);
  }
}

module.exports = {
  deleteDocument,
  downloadDocument,
  getMemberDocuments,
  uploadMemberDocument,
};
