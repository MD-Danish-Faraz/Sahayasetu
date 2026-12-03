// Transparent, rule-based eligibility engine. The same logic runs in the browser (index.html)
// and on the server, so results are identical. Every scheme stores structured rules; this compares
// them with a citizen's profile and explains each rule as pass / fail / needs-verification.
const SPECIAL_FLAG_LABELS = {
  firstGenGraduate: 'First-generation graduate',
  singleParent: 'Single-parent household',
  exServicemanDependent: 'Dependent of an ex-serviceman',
  sportsAchievement: 'District-level (or higher) sporting achievement',
  womanHeadOfHousehold: 'You are the woman head of your family (the head named on the ration card)',
  homeUnder200Units: 'Your home is a residential electricity connection using 200 units a month or less on average',
  unemployed180Days: 'Unemployed for 180 days or more after finishing your degree / diploma',
  studiedInKarnataka6Years: 'Studied in Karnataka for at least 6 years up to your degree / diploma',
  incomeTaxPayer: 'You or your spouse pays income tax',
  gstPayer: 'You or your spouse files GST returns',
  publicOfficeHolder: 'A family member holds or held a high constitutional / elected post (such as MP, MLA, Minister or Mayor)',
  pensionOver10k: 'A family member gets a government pension of ₹10,000 or more a month (other than Class IV / Group D staff)',
  ownsPuccaHouse: 'Your family already owns a pucca (permanent) house anywhere in India',
};
function fmtINR(n) { return n == null ? '—' : '₹' + Number(n).toLocaleString('en-IN'); }

function evaluateScheme(profile, s) {
  const crit = [];
  const add = (result, label, detail) => crit.push({ result, label, detail });
  const listRule = (field, label, profVal, humanReq) => {
    const arr = s[field];
    if (!(Array.isArray(arr) && arr.length)) return;
    if (!profVal) add('verify', label, `Requires: ${arr.join(', ')}. Add this to your profile to check it automatically.`);
    else if (arr.includes(profVal)) add('pass', label, `${profVal} is accepted.`);
    else add('fail', label, `${humanReq || 'Requires'} ${arr.join(', ')}; your profile has ${profVal}.`);
  };
  listRule('educationLevels', 'Education level', profile.educationLevel);
  listRule('courses', 'Course / stream', profile.course);
  listRule('states', 'State of residence', profile.state, 'Open to');
  listRule('residenceAreas', 'Rural / urban area', profile.residenceArea);
  listRule('categories', 'Social category', profile.category, 'Accepted categories:');
  listRule('genders', 'Gender', profile.gender, 'Open to');
  listRule('occupations', 'Occupation', profile.occupation);
  listRule('rationCards', 'Ration card type', profile.rationCard);

  if (s.requiresLandOwnership) {
    if (profile.landHectares == null || profile.landHectares === '') add('verify', 'Agricultural land', 'This scheme is for landholding farmer families. Tell us how much land your family owns (enter 0 if none).');
    else if (Number(profile.landHectares) > 0) add('pass', 'Agricultural land', `Your family owns ${profile.landHectares} hectare(s) of agricultural land.`);
    else add('fail', 'Agricultural land', 'This scheme is only for families that own agricultural land; your profile says none.');
  }
  if (s.maxLandHectares != null) {
    if (profile.landHectares == null || profile.landHectares === '') add('verify', 'Land holding limit', `Requires up to ${s.maxLandHectares} hectares. Add your land holding to check this.`);
    else if (Number(profile.landHectares) <= s.maxLandHectares) add('pass', 'Land holding limit', `${profile.landHectares} ha is within the ${s.maxLandHectares} ha limit.`);
    else add('fail', 'Land holding limit', `Limit is ${s.maxLandHectares} ha; your family has ${profile.landHectares} ha.`);
  }
  if (s.disabilityRequired === true) {
    if (profile.disabilityStatus === 'Yes') add('pass', 'Disability status', 'Requires a certified disability — matches your profile.');
    else if (profile.disabilityStatus === 'No') add('fail', 'Disability status', 'This scheme requires a certified disability (UDID).');
    else add('verify', 'Disability status', 'This scheme requires a certified disability. Add your disability status to check this automatically.');
  }
  if (s.minAge != null || s.maxAge != null) {
    if (profile.age == null || profile.age === '') add('verify', 'Age', `Requires age ${s.minAge ?? '—'}–${s.maxAge ?? '—'}. Add your age to check this automatically.`);
    else {
      const age = Number(profile.age), okMin = s.minAge == null || age >= s.minAge, okMax = s.maxAge == null || age <= s.maxAge;
      if (okMin && okMax) add('pass', 'Age', `Age ${age} is within the required range.`);
      else add('fail', 'Age', `Requires age ${s.minAge ?? 'any'}–${s.maxAge ?? 'any'}; your profile has ${age}.`);
    }
  }
  if (s.minPercentage != null || s.minCGPA != null) {
    const label = 'Academic performance', reqParts = [];
    if (s.minPercentage != null) reqParts.push(`≥ ${s.minPercentage}% aggregate`);
    if (s.minCGPA != null) reqParts.push(`≥ ${s.minCGPA} CGPA`);
    const reqText = reqParts.join(' or ');
    if (profile.percentage == null && profile.cgpa == null) add('verify', label, `Requires ${reqText}. Add your percentage or CGPA to check this automatically.`);
    else {
      let pass = false, checked = false; const parts = [];
      if (s.minPercentage != null && profile.percentage != null) { checked = true; const ok = Number(profile.percentage) >= s.minPercentage; pass = pass || ok; parts.push(`your ${profile.percentage}% ${ok ? 'meets' : 'is below'} the ${s.minPercentage}% requirement`); }
      if (s.minCGPA != null && profile.cgpa != null) { checked = true; const ok = Number(profile.cgpa) >= s.minCGPA; pass = pass || ok; parts.push(`your ${profile.cgpa} CGPA ${ok ? 'meets' : 'is below'} the ${s.minCGPA} requirement`); }
      if (!checked) add('verify', label, `Requires ${reqText}. Add your percentage or CGPA to check this automatically.`);
      else if (pass) add('pass', label, `Meets the requirement — ${parts.join('; ')}.`);
      else add('fail', label, `Does not meet the requirement — ${parts.join('; ')}.`);
    }
  }
  if (s.maxIncome != null) {
    if (profile.annualIncome == null || profile.annualIncome === '') add('verify', 'Family income limit', `Requires annual family income up to ${fmtINR(s.maxIncome)}. Add your family income to check this automatically.`);
    else {
      const inc = Number(profile.annualIncome);
      if (inc <= s.maxIncome) add('pass', 'Family income limit', `Your income ${fmtINR(inc)} is within the ${fmtINR(s.maxIncome)} limit.`);
      else add('fail', 'Family income limit', `Requires income up to ${fmtINR(s.maxIncome)}; your profile has ${fmtINR(inc)}.`);
    }
  }
  if (s.requiresIncomeCertificate) {
    if (profile.incomeCertificateAvailable === 'Yes') add('pass', 'Income certificate', 'You indicated an income certificate is available.');
    else if (profile.incomeCertificateAvailable === 'No') add('verify', 'Income certificate', "This scheme needs an income certificate at application time — you don't have one yet. You can usually still apply for it before the deadline.");
    else add('verify', 'Income certificate', 'This scheme requires an income certificate. Let us know if one is available.');
  }
  listRule('yearOfStudy', 'Year of study', profile.yearOfStudy);
  listRule('hostelStatus', 'Hostel / day scholar', profile.hostelStatus);
  listRule('employmentStatus', 'Employment status', profile.employmentStatus);
  listRule('collegeTypes', 'College type', profile.collegeType);

  const flagVal = f => (profile.specialFlags ? profile.specialFlags[f] : undefined);
  if (Array.isArray(s.specialFlags)) s.specialFlags.forEach(flag => {
    const label = SPECIAL_FLAG_LABELS[flag] || flag, val = flagVal(flag);
    if (val === true) add('pass', label, 'You indicated this applies to you. The authority will confirm it when you apply.');
    else if (val === false) add('fail', label, 'You indicated this does not apply to you.');
    else add('verify', label, 'A required condition — please confirm whether this applies to you, and be ready with proof.');
  });
  if (Array.isArray(s.excludedFlags)) s.excludedFlags.forEach(flag => {
    const label = SPECIAL_FLAG_LABELS[flag] || flag, val = flagVal(flag);
    if (val === true) add('fail', 'Exclusion: ' + label, 'You said this applies, and it makes you ineligible for this scheme.');
    else if (val === false) add('pass', 'Not excluded', `Good — "${label}" does not apply to you.`);
    else add('verify', 'Exclusion: ' + label, 'People for whom this applies are NOT eligible. Please tell us whether it applies to you.');
  });
  if (s.criteriaIncomplete) add('verify', 'Eligibility rules', "We haven't stored this scheme's full eligibility rules yet, so we can't check them for you. Please read the conditions on the official website before applying.");

  const passCount = crit.filter(c => c.result === 'pass').length, failCount = crit.filter(c => c.result === 'fail').length, verifyCount = crit.filter(c => c.result === 'verify').length;
  const status = failCount > 0 ? 'nomatch' : verifyCount > 0 ? 'verify' : 'match';
  return { schemeId: s.id, criteria: crit, status, passCount, failCount, verifyCount, score: passCount - failCount * 3 - verifyCount * 0.25 };
}
function evaluateAllSchemes(profile, schemes) {
  return schemes.filter(s => s.active !== false).map(s => ({ ...evaluateScheme(profile, s), scheme: s })).sort((a, b) => b.score - a.score);
}
module.exports = { evaluateScheme, evaluateAllSchemes, SPECIAL_FLAG_LABELS };
