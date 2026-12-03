// Weekly "matches" email + deadline reminders (email and WhatsApp).
const db = require('../db'), { evaluateAllSchemes } = require('../utils/eligibilityEngine'), { sendMail } = require('./mailer'), { sendWhatsApp } = require('./whatsapp');
const daysUntil = iso => iso ? Math.round((new Date(iso) - new Date(new Date().toDateString())) / 86400000) : null;
async function runDigest({ kind = 'weekly' } = {}) {
  const schemes = await db.listSchemes({ activeOnly: true }), students = await db.listStudentsWithProfiles();
  let emails = 0, whatsapps = 0;
  for (const { user, profile } of students) {
    const saved = (await db.listSavedByUser(user.id)).map(x => x.schemeId), apps = (await db.listApplicationsByUser(user.id)).map(x => x.schemeId);
    const open = (profile ? evaluateAllSchemes(profile, schemes).filter(r => r.status === 'match') : []).filter(r => { const d = daysUntil(r.scheme.deadline); return d == null || d >= 0; }).slice(0, 5);
    const rel = new Set([...saved, ...apps]);
    const closing = schemes.filter(s => rel.has(s.id)).map(s => ({ s, d: daysUntil(s.deadline) })).filter(x => x.d != null && x.d >= 0 && x.d <= 14).sort((a, b) => a.d - b.d);
    if (kind === 'weekly' && (open.length || closing.length)) {
      const L = [`Hi ${user.name},`, ''];
      if (open.length) { L.push('Schemes you currently match:'); open.forEach(r => L.push(`• ${r.scheme.name} — ${r.scheme.amountLabel}`)); L.push(''); }
      if (closing.length) { L.push('Closing soon:'); closing.forEach(x => L.push(`• ${x.s.name} — ${x.d} day(s) left`)); L.push(''); }
      L.push(`Open SahayaSetu: ${process.env.CLIENT_ORIGIN || ''}`, '', 'Always confirm details on the official website before applying.');
      await sendMail({ to: user.email, subject: 'Your weekly SahayaSetu update', text: L.join('\n') }); emails++;
    }
    if (user.whatsappOptIn && user.whatsappNumber && closing.length) { await sendWhatsApp(user.whatsappNumber, `SahayaSetu reminder: ${closing.slice(0, 3).map(x => `${x.s.name} closes in ${x.d} day(s)`).join('; ')}.`); whatsapps++; }
  }
  return { students: students.length, emails, whatsapps };
}
function startScheduler() {
  if (process.env.DISABLE_SCHEDULER === 'true') return;
  let last = null;
  setInterval(async () => { const n = new Date(), k = n.toISOString().slice(0, 10); if (n.getUTCHours() !== 4 || last === k) return; last = k; try { await runDigest({ kind: n.getUTCDay() === 1 ? 'weekly' : 'daily' }); } catch (e) { console.error('digest failed', e.message); } }, 3600000).unref();
}
module.exports = { runDigest, startScheduler };
