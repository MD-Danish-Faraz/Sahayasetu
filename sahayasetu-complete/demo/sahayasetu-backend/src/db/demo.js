// Creates a ready-made DEMO student so the dashboard isn't empty during a presentation.
// Demo only — never run this on a live site. Login: demo.student@sahayasetu.demo / Demo@1234
require('dotenv').config();
const bcrypt = require('bcryptjs'), db = require('./index'), { genReferenceId } = require('../utils/authUtils');
(async () => {
  await db.init();
  const email = 'demo.student@sahayasetu.demo';
  let u = await db.getUserByEmail(email);
  if (!u) { u = await db.createUser({ name: 'Lakshmi Gowda (demo)', email, passwordHash: await bcrypt.hash('Demo@1234', 10), role: 'student' }); await db.setEmailVerified(u.id); }
  await db.upsertProfile(u.id, { age: 34, state: 'Karnataka', district: 'Mandya', residenceArea: 'Rural', gender: 'Female', category: 'OBC', disabilityStatus: 'No',
    occupation: 'Farmer', employmentStatus: 'Self-employed', landHectares: 1.2, annualIncome: 90000, incomeCertificateAvailable: 'Yes', rationCard: 'BPL',
    specialFlags: { womanHeadOfHousehold: true, homeUnder200Units: true, incomeTaxPayer: false, gstPayer: false, publicOfficeHolder: false, pensionOver10k: false, ownsPuccaHouse: false } });
  for (const id of ['gov_gruha_lakshmi', 'gov_pm_kisan', 'gov_shakti']) if (await db.getSchemeById(id)) await db.saveScheme(u.id, id);
  if (!(await db.getApplicationByUserScheme(u.id, 'gov_gruha_lakshmi'))) await db.createApplication({ userId: u.id, schemeId: 'gov_gruha_lakshmi', status: 'Application Started', notes: 'Applied at Grama One centre', referenceId: genReferenceId() });
  await db.upsertDocumentStatus({ userId: u.id, schemeId: 'gov_gruha_lakshmi', docName: 'Aadhaar Card', status: 'Available' });
  console.log('✔ Demo student ready:  demo.student@sahayasetu.demo  /  Demo@1234');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
