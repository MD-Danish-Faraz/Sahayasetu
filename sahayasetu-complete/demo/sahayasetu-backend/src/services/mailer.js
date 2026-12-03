// SMTP email if SMTP_HOST is set; otherwise the email is printed to the server log (dev mode).
let nodemailer; try { nodemailer = require('nodemailer'); } catch (e) { /* optional */ }
async function sendMail({ to, subject, text, html }) {
  if (process.env.SMTP_HOST && nodemailer) {
    const t = nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587), secure: process.env.SMTP_SECURE === 'true', auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } });
    await t.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, subject, text, html });
    return { delivered: true };
  }
  if (process.env.NODE_ENV !== 'test') console.log(`[mail:dev] To: ${to}\n  Subject: ${subject}\n  ${text}`);
  return { delivered: false, devMode: true };
}
module.exports = { sendMail };
