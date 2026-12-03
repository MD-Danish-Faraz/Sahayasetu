const db = require('../db'), { evaluateAllSchemes } = require('../utils/eligibilityEngine');
async function checkEligibility(req, res) {
  const profile = await db.getProfileByUserId(req.user.id);
  if (!profile) return res.status(400).json({ error: 'No profile found. Complete the eligibility form first.' });
  const results = evaluateAllSchemes(profile, await db.listSchemes({ activeOnly: true }));
  const n = s => results.filter(r => r.status === s).length;
  res.json({ count: results.length, matchCount: n('match'), verifyCount: n('verify'), nomatchCount: n('nomatch'), results });
}
module.exports = { checkEligibility };
