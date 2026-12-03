// Google reCAPTCHA v2 check; skipped when RECAPTCHA_SECRET is not set.
async function verifyCaptcha(token) {
  const secret = process.env.RECAPTCHA_SECRET;
  if (!secret) return { ok: true, skipped: true };
  if (!token) return { ok: false };
  try {
    const r = await fetch('https://www.google.com/recaptcha/api/siteverify', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ secret, response: token }).toString() });
    return { ok: !!(await r.json()).success };
  } catch (e) { return { ok: false }; }
}
module.exports = { verifyCaptcha };
