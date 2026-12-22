const test = require('node:test');
const assert = require('node:assert/strict');
const { attachSourceData, displayAvailability, displayDeadline, fetchFeed, createFeedCache } = require('../src/services/live-scholarships');
const mappings = require('../src/data/live-scholarship-mappings.json');
const m = mappings[0];
const now = new Date('2026-12-22T12:00:00Z');
const scheme = { id:m.schemeId, name:m.localName, type:'scholarship', active:true, officialUrl:m.expectedUrl, deadline:'2026-09-30', verified:false, lastVerified:null, amountLabel:'₹50,000' };
const item = (patch={})=>({ id:m.externalId,title:m.expectedName,type:'scholarship',status:'open',deadline:'2026-12-31',last_verified:'2026-12-21',official_url:'https://scholarships.gov.in/', ...patch });
test('fresh matched deadline and status are display metadata, never modify saved or verified data',()=>{
  const [s]=attachSourceData([scheme],[item()],now);
  assert.equal(displayDeadline(s),'2026-12-31');
  assert.equal(displayAvailability(s,now),'open');
  assert.equal(s.deadline,'2026-09-30');
  assert.equal(s.verified,false);
  assert.equal(s.lastVerified,null);
  assert.equal(s.amountLabel,scheme.amountLabel);
  assert.equal(s.liveScholarship.checked,'2026-12-21');
});
test('closed with unknown deadline never shows an old stored date or open status',()=>{
  const [s]=attachSourceData([scheme],[item({status:'closed',deadline:null})],now);
  assert.equal(displayDeadline(s),null);
  assert.equal(displayAvailability(s,now),'closed');
});
test('past source deadline closes application even if previously reported open',()=>{
  const [s]=attachSourceData([scheme],[item({deadline:'2026-12-20'})],now);
  assert.equal(displayAvailability(s,now),'closed');
});
test('stale, missing, invalid, identity or source mismatches remain unconfirmed',()=>{
  for(const patch of [{last_verified:'2026-10-01'}, {last_verified:'2026-12-23'}, {last_verified:null},
    {title:'Other'}, {official_url:'https://unrelated.example/'}, {deadline:'2026-02-30'}]){
    const [s]=attachSourceData([scheme],[item(patch)],now);
    assert.equal(s.liveScholarship,undefined);
    assert.equal(displayAvailability(s,now),'unknown');
  }
});
test('unmapped exact title and exact official URL can match, ambiguous and generic URL-only matches cannot',()=>{
  const s={...scheme,id:'other',name:'Other Scholarship'};
  const i=item({id:'other-listing',title:'Other Scholarship'});
  assert.ok(attachSourceData([s],[i],now)[0].liveScholarship);
  assert.equal(attachSourceData([s],[{...i,title:'Other Scheme'}],now)[0].liveScholarship,undefined);
  assert.equal(attachSourceData([s],[i,{...i,id:'duplicate'}],now)[0].liveScholarship,undefined);
});
test('feed pagination is bounded and sends only public query parameters',async()=>{
  let calls=0;
  const fetchImpl=async url=>{
    const u=new URL(url);
    assert.equal(u.origin,'https://scholarkhoj.com');
    assert.equal(u.searchParams.get('status'),'all');
    calls++;
    return new Response(JSON.stringify({data:[item({id:String(calls)})],next_cursor:calls===1?'next':null}));
  };
  assert.equal((await fetchFeed({fetchImpl})).length,2);
  await assert.rejects(fetchFeed({fetchImpl:async()=>new Response(JSON.stringify({data:[],next_cursor:'repeat'}))}),/cursor/);
});
test('cache shares requests, refreshes hourly, falls back on source error without stale data',async()=>{
  let calls=0, time=0;
  const get=createFeedCache(async()=>{calls++;if(calls>1)throw Error('offline');return [item()];},()=>time);
  const [a,b]=await Promise.all([get(),get()]);
  assert.equal(calls,1);assert.deepEqual(a,b);
  time=60*60*1000;
  assert.deepEqual(await get(),[]);
  assert.equal(calls,2);
  assert.deepEqual(await get(),[]);
  assert.equal(calls,2);
});
test('card renders a checked status from a source but keeps unknown records honest',()=>{
  const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
  const html=fs.readFileSync(path.join(__dirname,'../../sahayasetu-site/index.html'),'utf8');
  class FixedDate extends Date { constructor(...args){super(...(args.length?args:['2026-12-22T12:00:00Z']));} }
  const ctx=vm.createContext({Date:FixedDate,Intl,Number});
  const code=html.slice(html.indexOf('function fmtDate('),html.indexOf('function uid('))+
    html.slice(html.indexOf('function deadlineInfo('),html.indexOf('function toneOf('));
  vm.runInContext(code,ctx);
  const [s]=attachSourceData([scheme],[item()],now);
  assert.match(ctx.freshnessInfo(s).text,/Status checked.*ScholarKhoj/);
  assert.match(ctx.applicationStatusBadge(s),/Applications open/);
  assert.match(ctx.deadlineInfo(s).text,/31 Dec 2026/);
  assert.doesNotMatch(ctx.deadlineInfo(s).text,/not confirmed/);
  assert.equal(ctx.freshnessInfo(scheme).text,'Status not confirmed');
  assert.equal(ctx.schemeAvailability(scheme),'unknown');
  const [closed]=attachSourceData([scheme],[item({status:'closed',deadline:null})],now);
  assert.equal(ctx.deadlineInfo(closed).text,'Applications closed');
  assert.equal(ctx.displayDeadline(closed),null);
});
