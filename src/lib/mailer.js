// Sends emails. Two modes (set EMAIL_MODE in .env):
//   console  development: the email is printed in the backend terminal (default)
//   smtp     real emails through an SMTP server (needs: npm install nodemailer)
//            SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, EMAIL_FROM
let transporter = null;

function mode() {
  return (process.env.EMAIL_MODE || 'console').toLowerCase();
}

function smtpTransport() {
  if (transporter) return transporter;
  let nodemailer;
  try {
    nodemailer = require('nodemailer');
  } catch {
    throw new Error('EMAIL_MODE=smtp needs the nodemailer package: run  npm install nodemailer');
  }
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined
  });
  return transporter;
}

async function sendMail({ to, subject, text }) {
  if (mode() === 'smtp') {
    await smtpTransport().sendMail({ from: process.env.EMAIL_FROM || process.env.SMTP_USER, to, subject, text });
    return;
  }
  console.log(`\n📧 [email to ${to}] ${subject}\n${text}\n`);
}

module.exports = { sendMail, mode };
