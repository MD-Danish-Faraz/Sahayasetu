const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
if (process.env.DB_CLIENT !== 'postgres') {
  process.env.DB_CLIENT = 'sqlite';
  process.env.SQLITE_FILE = ':memory:';
}
const db = require('../src/db');
const { makeProposal } = require('../src/automation/changes');

test('source queue preserves existing records, applies once, audits and detects conflicts', async () => {
  await db.init();
  const id = 'test-' + randomUUID();
  let s;
  try {
    s = await db.createScheme({ id, name:'Integration scholarship', provider:'Provider', type:'scholarship',
      description:'Keep this', benefits:'Existing benefit', amountLabel:'₹1,000', amountValue:1000,
      officialUrl:'https://provider.example/scholarship', deadline:'2026-12-31', verified:true, lastVerified:'2026-11-15',
      maxIncome:300000, documents:['Income certificate'], active:true });
    const sourceUrl='https://provider.example/feed';
    const actor={name:'Test administrator'};
    const p=makeProposal(s,{deadline:'2027-01-31'},sourceUrl,'Test evidence');
    assert.equal(await db.storeScholarshipUpdate(p),true);
    assert.equal(await db.storeScholarshipUpdate(p),false);
    assert.equal((await db.getSchemeById(id)).deadline,'2026-12-31');
    assert.equal((await db.listScholarshipUpdates()).find(x=>x.id===p.id).status,'pending');
    assert.equal(await db.decideScholarshipUpdate(p.id,'approve',actor),'applied');
    assert.equal(await db.decideScholarshipUpdate(p.id,'approve',actor),'applied');
    const after=await db.getSchemeById(id);
    assert.equal(after.deadline,'2027-01-31');
    for(const k of ['description','benefits','amountLabel','amountValue','officialUrl','verified','lastVerified','maxIncome']) assert.deepEqual(after[k],s[k]);
    assert.deepEqual(after.documents,s.documents);
    const c=makeProposal(after,{deadline:'2027-02-28'},sourceUrl);
    await db.storeScholarshipUpdate(c);
    await db.updateScheme(id,{...after,deadline:'2027-03-31'});
    assert.equal(await db.decideScholarshipUpdate(c.id,'approve',actor),'conflict');
    assert.equal((await db.getSchemeById(id)).deadline,'2027-03-31');
    const reject=makeProposal(await db.getSchemeById(id),{amountLabel:'₹2,000',amountValue:2000},sourceUrl);
    await db.storeScholarshipUpdate(reject);
    assert.equal(await db.decideScholarshipUpdate(reject.id,'reject',actor),'rejected');
    assert.equal((await db.getSchemeById(id)).amountValue,1000);
    const logs=await db.listAuditLog({limit:20});
    assert.equal(logs.filter(l=>l.targetId===id && l.action==='scholarship.sync.applied').length,1);
    assert.equal(logs.filter(l=>l.targetId===id && l.action==='scholarship.sync.conflict').length,1);
    assert.equal(logs.filter(l=>l.targetId===id && l.action==='scholarship.sync.rejected').length,1);
  } finally {
    if (s) await db.deleteScheme(id);
    if(db.close) await db.close();
  }
});
