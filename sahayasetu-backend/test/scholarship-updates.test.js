const test = require('node:test');
const assert = require('node:assert/strict');
const { indiaDate, validDate, daysUntil, availability } = require('../src/utils/availability');
const { makeProposal, matchesBefore, validatePatch, parsePublishedDate } = require('../src/automation/changes');
const { approvedSource, proposalsFromJson, proposalFromPage, fetchText } = require('../src/automation/sources');
const scheme = { id:'sch_real', name:'Test Scholarship', type:'scholarship', active:true, deadline:'2026-12-31', officialUrl:'https://foundation.example/scholarship', amountValue:1000, amountLabel:'₹1,000', verified:true, lastVerified:'2026-11-01' };
const url = 'https://foundation.example/feed';
const source = { id:'test', url, kind:'json', enabled:true, permissionNote:'Fixture only', autoApplyDeadline:true,
  mappings:[{externalId:'provider-1',schemeId:scheme.id,expectedUrl:scheme.officialUrl,expectedName:scheme.name}] };
const feed = item => ({ items:[{id:'provider-1',name:scheme.name,...item}] });
test('deadlines are inclusive until midnight in India, not UTC', () => {
  const before = new Date('2026-12-31T18:29:59Z'), after = new Date('2026-12-31T18:30:00Z');
  assert.equal(indiaDate(before),'2026-12-31');
  assert.equal(daysUntil(scheme.deadline,before),0);
  assert.equal(availability(scheme,before),'open');
  assert.equal(daysUntil(scheme.deadline,after),-1);
  assert.equal(availability(scheme,after),'closed');
});
test('unknown or malformed dates are not reported open',()=>{
  for(const d of [null,'','2026-02-30','2026-13-01','tomorrow']) assert.equal(availability({deadline:d}),'unknown');
  assert.equal(validDate('2028-02-29'),true);
  assert.equal(parsePublishedDate('29 February 2028'),'2028-02-29');
  assert.equal(parsePublishedDate('31 February 2028'),null);
  assert.equal(parsePublishedDate('31 December'),null);
});
test('partial patches and duplicate proposals preserve existing IDs and fields',()=>{
  const a = makeProposal(scheme,{deadline:'2027-01-31'},url);
  const b = makeProposal(scheme,{deadline:'2027-01-31'},url);
  assert.equal(a.id,b.id); assert.equal(a.schemeId,scheme.id);
  assert.deepEqual(a.before,{deadline:scheme.deadline});
  assert.deepEqual(a.after,{deadline:'2027-01-31'});
  assert.equal(makeProposal(scheme,{deadline:scheme.deadline},url),null);
  assert.equal(matchesBefore(scheme,a),true);
  assert.equal(matchesBefore({...scheme,deadline:'2027-02-01'},a),false);
  assert.equal(matchesBefore({...scheme,officialUrl:'https://other.example/'},a),false);
  assert.equal(matchesBefore({...scheme,active:false},a),false);
  assert.equal(matchesBefore(scheme,{...a,before:{}}),false);
});
test('reject invalid, unsupported or incomplete amount changes',()=>{
  for (const patch of [{deadline:'2026-02-30'},{amountValue:-5,amountLabel:'bad'},{amountValue:1},{verified:true},{benefits:''},{deadline:null}]) {
    assert.throws(()=>validatePatch(patch));
  }
  assert.deepEqual(validatePatch({amountValue:2000,amountLabel:'₹2,000'}),{amountValue:2000,amountLabel:'₹2,000'});
});
test('trusted JSON can opt into date-only automatic changes',()=>{
  const r=proposalsFromJson(source,feed({deadline:'2027-01-31'}),[scheme]);
  assert.equal(r.proposals.length,1);
  assert.equal(r.proposals[0].autoApply,true);
  assert.deepEqual(r.proposals[0].after,{deadline:'2027-01-31'});
  const money=proposalsFromJson(source,feed({deadline:'2027-01-31',amountLabel:'₹2,000',amountValue:2000}),[scheme]);
  assert.equal(money.proposals[0].autoApply,false);
});
test('source names, IDs and expected URLs must match; malformed dates never overwrite',()=>{
  const r=proposalsFromJson(source,feed({name:'Wrong Scholarship',deadline:'2027-01-31'}),[scheme]);
  assert.equal(r.proposals.length,0); assert.equal(r.errors.length,1);
  const b=proposalsFromJson(source,feed({deadline:'2026-02-31'}),[scheme]);
  assert.equal(b.proposals.length,0); assert.equal(b.errors.length,1);
  const changed=proposalsFromJson(source,feed({deadline:'2027-01-31'}),[{...scheme,officialUrl:'https://different.example/'}]);
  assert.equal(changed.proposals.length,0); assert.equal(changed.errors.length,1);
});
test('duplicate feed IDs and mappings reject the feed',()=>{
  assert.throws(()=>proposalsFromJson(source,{items:[...feed({}).items,...feed({}).items]},[scheme]));
  assert.throws(()=>proposalsFromJson({...source,mappings:[...source.mappings,...source.mappings]},feed({deadline:'2027-01-31'}),[scheme]));
});
test('unmapped items become discovery candidates, not updates with guessed identity',()=>{
  const r=proposalsFromJson(source,{items:[{id:'new',name:scheme.name,deadline:'2027-01-31'}]},[scheme]);
  assert.equal(r.proposals.length,0);
  assert.equal(r.discoveries.length,1);
  assert.deepEqual(r.discoveries[0].possibleExistingIds,[scheme.id]);
});
test('pages require exact identity, current cycle and one complete date; always review',()=>{
  const page={...source,kind:'page',schemeId:scheme.id,expectedUrl:scheme.officialUrl,identityText:'Test Scholarship',cycleText:'2026–27',deadlinePattern:'Application deadline: ([0-9]{1,2} [A-Za-z]+ [0-9]{4})'};
  const text='Test Scholarship 2026–27 Application deadline: 31 January 2027';
  assert.equal(proposalFromPage(page,text,[scheme]).proposals[0].after.deadline,'2027-01-31');
  assert.equal(proposalFromPage(page,text,[scheme]).proposals[0].autoApply,false);
  assert.throws(()=>proposalFromPage(page,'Application deadline: 31 January 2027',[scheme]));
  assert.throws(()=>proposalFromPage(page,text+' Application deadline: 1 February 2027',[scheme]));
  assert.throws(()=>proposalFromPage(page,text.replace('31 January','32 January'),[scheme]));
});
test('source opt-in and HTTPS validation',()=>{
  assert.equal(approvedSource({...source,enabled:false}),false);
  assert.throws(()=>approvedSource({...source,permissionNote:''}));
  assert.throws(()=>approvedSource({...source,url:'http://foundation.example'}));
  assert.throws(()=>approvedSource({...source,url:'https://user:pw@foundation.example'}));
});
test('fetch uses no redirects and bounds response size',async()=>{
  let opts;
  const fetchImpl=async(url,options)=>{ opts=options;return new Response('{"items":[]}'); };
  assert.equal(await fetchText(url,{fetchImpl}),'{"items":[]}');
  assert.equal(opts.redirect,'error');
  await assert.rejects(fetchText(url,{fetchImpl,maxBytes:2}),/too large/);
  await assert.rejects(fetchText(url,{fetchImpl:async()=>new Response('blocked',{status:403})}),/HTTP 403/);
});

const { fetchScholarKhoj, proposalsFromScholarKhoj } = require('../src/automation/sources');
const khoj = {
  id: 'scholarkhoj', kind: 'scholarkhoj', enabled: true, permissionNote: 'API fixture',
  url: 'https://scholarkhoj.com/api/v1/scholarships', autoApplyDeadline: true,
  mappings: [{ externalId: 'test-scholarship', expectedName: 'Test Scholarship', schemeId: scheme.id,
    expectedUrl: scheme.officialUrl, officialHosts: ['foundation.example'] }]
};
const khojItem = (patch = {}) => ({
  id: 'test-scholarship', title: 'Test Scholarship', type: 'scholarship',
  deadline: '2027-01-31', status: 'open', last_verified: '2026-12-21',
  official_url: scheme.officialUrl, amount: { text: 'something', max_inr: 10000 }, ...patch
});
const now = new Date('2026-12-22T12:00:00Z');
test('ScholarKhoj creates only deadline proposals, with official link, attribution and mandatory review', () => {
  const result = proposalsFromScholarKhoj(khoj, [khojItem()], [scheme], now);
  assert.equal(result.errors.length, 0);
  assert.deepEqual(result.proposals[0].after, { deadline: '2027-01-31' });
  assert.equal(result.proposals[0].sourceUrl, scheme.officialUrl);
  assert.match(result.proposals[0].evidence, /ScholarKhoj API/);
  assert.equal(result.proposals[0].autoApply, false);
  assert.equal(result.observations[0].status, 'open');
});
test('ScholarKhoj unknown, stale, future verification and inconsistent dates never overwrite', () => {
  for (const patch of [
    { deadline: null, status: 'closed' },
    { last_verified: '2025-12-21' },
    { last_verified: '2026-12-23' },
    { last_verified: null },
    { status: 'archived' },
    { status: 'upcoming' },
    { status: 'closed' },
    { deadline: '2026-12-01' }
  ]) {
    const r = proposalsFromScholarKhoj(khoj, [khojItem(patch)], [scheme], now);
    assert.equal(r.proposals.length, 0);
    assert.equal(r.observations.length, 1);
  }
});
test('ScholarKhoj requires exact identity and approved official host, and never guesses new IDs', () => {
  for (const patch of [{ title: 'Other Scholarship' }, { official_url: 'https://wrong.example/' }, { deadline: '2027-02-30' }]) {
    const r = proposalsFromScholarKhoj(khoj, [khojItem(patch)], [scheme], now);
    assert.equal(r.proposals.length, 0);
    assert.equal(r.errors.length, 1);
  }
  const r = proposalsFromScholarKhoj(khoj, [khojItem(), khojItem({ id: 'other', title: 'Other Scholarship' })], [scheme], now);
  assert.equal(r.discoveries.length, 1);
  assert.throws(() => proposalsFromScholarKhoj(khoj, [khojItem(), khojItem()], [scheme], now));
});
test('ScholarKhoj fetches documented all-status pages with bounded cursor pagination', async () => {
  let calls = 0;
  const fetchImpl = async uri => {
    const u = new URL(uri);
    assert.equal(u.origin, 'https://scholarkhoj.com');
    assert.equal(u.searchParams.get('status'), 'all');
    const cursor = u.searchParams.get('cursor');
    calls++;
    assert.equal(cursor, calls === 1 ? null : 'page2');
    return new Response(JSON.stringify({ data: [khojItem({ id: String(calls) })], data_updated_at: '2026-12-22T04:00:00Z',
      next_cursor: calls === 1 ? 'page2' : null }));
  };
  assert.equal((await fetchScholarKhoj(khoj, { fetchImpl })).length, 2);
  await assert.rejects(fetchScholarKhoj(khoj, { fetchImpl: async () => new Response(JSON.stringify({ data: [], data_updated_at: '2026-12-22T04:00:00Z', next_cursor: 'repeat' })) }), /pagination/);
  await assert.rejects(fetchScholarKhoj({ ...khoj, url: 'https://wrong.example/' }, { fetchImpl }), /endpoint/);
});
