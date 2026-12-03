// WhatsApp via Twilio; a logged no-op unless TWILIO_* are set.
async function sendWhatsApp(to, body) {
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: tok, TWILIO_WHATSAPP_FROM: from } = process.env;
  if (!sid || !tok || !from) { if (process.env.NODE_ENV !== 'test') console.log(`[whatsapp:dev] to ${to}: ${body}`); return { delivered: false, devMode: true }; }
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, { method: 'POST', headers: { Authorization: 'Basic ' + Buffer.from(`${sid}:${tok}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ From: from, To: `whatsapp:${to}`, Body: body }).toString() });
  return { delivered: r.ok };
}
module.exports = { sendWhatsApp };
