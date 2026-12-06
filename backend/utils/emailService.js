const nodemailer = require('nodemailer');
const WorkspaceSettings = require('../models/WorkspaceSettings');

function getTransport() {
  const { EMAIL_HOST, EMAIL_USER, EMAIL_PASS } = process.env;
  if (!EMAIL_HOST || !EMAIL_USER || !EMAIL_PASS) {
    return null;
  }

  const port = Number(process.env.EMAIL_PORT || 587);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('EMAIL_PORT must be a valid TCP port.');
  }

  return nodemailer.createTransport({
    host: EMAIL_HOST,
    port,
    secure: process.env.EMAIL_SECURE === 'true',
    auth: { user: EMAIL_USER, pass: EMAIL_PASS },
  });
}

async function sendEmail({ to, subject, text, type = 'general' }) {
  try {
    const preferences = await WorkspaceSettings.findById('workspace')
      .select('emailNotificationsEnabled expiryRemindersEnabled')
      .lean();
    if (
      preferences
      && (
        preferences.emailNotificationsEnabled === false
        || (type === 'expiry' && preferences.expiryRemindersEnabled === false)
      )
    ) {
      return { status: 'disabled' };
    }
  } catch (error) {
    console.error('Unable to read email preferences:', error.name || 'Unknown error');
    return { status: 'failed' };
  }

  let transport;
  try {
    transport = getTransport();
  } catch (error) {
    console.error('Email configuration is invalid:', error.name || 'Error');
    return { status: 'failed' };
  }
  if (!transport) {
    return { status: 'not_configured' };
  }

  try {
    await transport.sendMail({
      from: process.env.EMAIL_FROM || process.env.EMAIL_USER,
      to,
      subject,
      text,
    });
    return { status: 'sent' };
  } catch (error) {
    console.error('Email delivery failed:', error.code || error.name || 'Unknown error');
    return { status: 'failed' };
  }
}

function sendWelcomeEmail(member) {
  return sendEmail({
    to: member.email,
    subject: 'Welcome to your membership',
    text: [
      `Hello ${member.fullName},`,
      '',
      'Your membership has been created.',
      `Membership ID: ${member.membershipId}`,
      `Membership type: ${member.membershipType}`,
      `Join date: ${member.joinDate.toISOString().slice(0, 10)}`,
      `Expiry date: ${member.expiryDate.toISOString().slice(0, 10)}`,
    ].join('\n'),
  });
}

function sendRenewalEmail(member) {
  return sendEmail({
    to: member.email,
    subject: 'Your membership has been renewed',
    text: [
      `Hello ${member.fullName},`,
      '',
      'Your membership renewal is confirmed.',
      `Membership ID: ${member.membershipId}`,
      `Membership type: ${member.membershipType}`,
      `New expiry date: ${member.expiryDate.toISOString().slice(0, 10)}`,
    ].join('\n'),
  });
}

function sendExpiryReminder(member) {
  return sendEmail({
    type: 'expiry',
    to: member.email,
    subject: 'Your membership expiry reminder',
    text: [
      `Hello ${member.fullName},`,
      '',
      `Your ${member.membershipType} membership (${member.membershipId}) expires on ${member.expiryDate.toISOString().slice(0, 10)}.`,
      'Please contact your membership administrator to renew.',
    ].join('\n'),
  });
}

function sendCertificateEmail(member, certificateNumber) {
  return sendEmail({
    to: member.email,
    subject: 'Your membership certificate is ready',
    text: [
      `Hello ${member.fullName},`,
      '',
      `Your membership certificate (${certificateNumber}) has been generated.`,
      'Contact your membership administrator to receive a copy.',
    ].join('\n'),
  });
}

module.exports = {
  sendCertificateEmail,
  sendExpiryReminder,
  sendRenewalEmail,
  sendWelcomeEmail,
};
