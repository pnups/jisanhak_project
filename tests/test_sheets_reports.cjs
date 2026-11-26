const assert=require('node:assert/strict');
const {createHarness}=require('./apps_script_mock.cjs');
const catalog=require('../foods.json');
const ids=catalog.slice(0,5).map(f=>f.id);
const oldHeaders=['submission_id','received_at','food_1','food_2','food_3','food_4','food_5'];
function payload(id,rating=4.5){return {action:'submit_v3',secret:'a'.repeat(32),submission_id:id,language:'ko',profile:{country:'KR',gender:'non_binary',age_band:'25_34'},consent:{agreed:true,version:'2026-11-23-v2',agreed_at:new Date().toISOString()},allow_unverified_merchants:true,records:ids.map((food_id,slot)=>({slot,food_id,food_name:catalog.find(f=>f.id===food_id).name.ko,store_id:'manual-test-store',store_name:'TEST ONLY',store_source:'manual',store_verification:'unconfirmed',rating})),retention_days:30};}
function rowFrom(h,b){
 const row=[b.submission_id,'2026-11-26T12:25:00.000Z',b.profile.country,b.profile.gender,b.profile.age_band,b.language,b.consent.version,b.consent.agreed_at];
 for(const r of b.records)row.push(r.food_id,r.food_name,r.store_id,r.store_name,r.rating,false);
 row.push(true,false,'2099-12-31T00:00:00.000Z','existing-signature');
 for(const r of b.records)row.push(r.store_source,r.store_verification);
 assert.equal(row.length,h.eval('HEADERS.length'));return row;
}
const count=(h,id)=>h.data('matta_counts').find(r=>r[0]===id);

// Existing sheet layout: a valid old submission, zero counters, and a new wide row.
const h=createHarness();
h.seed('matta_submissions',[oldHeaders,['legacy-choice-test-123456','2026-11-22T00:00:00.000Z',...ids]]);
h.seed('matta_counts',[['food_id','food_name','count'],...catalog.map(f=>[f.id,f.name.ko,0])]);
const imported=payload('imported-journal-test-123456',5);
h.seed('matta_submissions_v2',[Array.from(h.eval('HEADERS')),rowFrom(h,imported)]);
h.ctx.repairSheets();h.ctx.repairSheets();
assert.equal(h.data('matta_submissions').length,2);
assert.equal(h.data('matta_submissions_legacy').length,1);
assert.equal(h.data('matta_submissions_v2').length,1,'backfill does not rewrite source rows');
assert.equal(h.data('matta_participants').length,1,'no invented demographics for old submissions');
assert.equal(h.data('matta_reviews').length,10,'one food per row, including unrated old choices');
for(const id of ids){assert.equal(count(h,id)[2],2);assert.equal(count(h,id)[3],5);assert.equal(count(h,id)[4],1);}
assert.equal(count(h,'sanseong-makgeolli')[2],0);assert.equal(count(h,'sanseong-makgeolli')[3],'');
assert(h.sheets.get('matta_reviews').formats.some(x=>x.c===7&&x.format.includes('/ 5')));
assert.equal(h.triggerCount,1);

// New arrivals update every table; an identical retry adds no counts or ratings.
const next=payload('new-journal-test-123456',4.5);
assert.equal(h.post(next).ok,true);assert.equal(h.post(next).duplicate,true);
for(const id of ids){assert.equal(count(h,id)[2],3);assert.equal(count(h,id)[3],4.75);assert.equal(count(h,id)[4],2);}
assert.equal(h.data('matta_submissions').length,3);
assert.equal(h.data('matta_reviews').length,15);
assert.equal(h.data('matta_participants').length,2);
assert.equal(h.data('matta_store_ratings').length,5);
assert(h.data('matta_store_ratings').every(r=>r[4]===2&&r[5]===4.75&&r[6]===2));
const person=h.data('matta_participants').find(r=>r[0]===next.submission_id);
assert.equal(person[2],'KR');assert.equal(person[3],'non_binary');assert.equal(person[6],true);
assert.equal(person[7],'2026-11-23-v2');assert.equal(person[9],false);

// A report service failure after the journal commit must be recoverable by retry.
h.sheets.get('matta_reviews').failNextDataWrite=true;
const interrupted=payload('interrupted-journal-test-123456',3.5);
assert.equal(h.post(interrupted).error,'submission_failed');
assert.equal(h.data('matta_submissions_v2').length,3);
assert.equal(h.post(interrupted).duplicate,true);
assert.equal(h.data('matta_submissions_v2').length,3);
assert.equal(h.data('matta_reviews').length,20);
for(const id of ids){assert.equal(count(h,id)[2],4);assert.equal(count(h,id)[4],3);assert.equal(count(h,id)[3],13/3);}

// Existing v2 formula views are refreshed if present, never required for counting.
const oldFoodHeaders=['submission_id','received_at','country','gender','age_band','language','consent_version','consent_at','food_id','food_name','store_id','store_name','rating','custom'];
h.seed('matta_food_records_v2',[oldFoodHeaders,['=IFERROR(QUERY(...))',...Array(13).fill('')]]);
h.seed('matta_food_records_v3',[[...oldFoodHeaders,'store_source','store_verification']]);
h.seed('matta_counts_v2',[['food_id','food_name','count','average_rating']]);
h.ctx.setupV2();assert.equal(h.data('matta_food_records_v2').length,15);
assert.equal(h.data('matta_food_records_v3').length,15);
assert.equal(h.data('matta_counts_v2').find(r=>r[0]===ids[0])[2],3,'compatibility v2 counts include journal only');
assert.equal(h.data('matta_food_records_v2')[0][0],imported.submission_id);

// Retention cleanup removes linkable fields from all derived tables as well.
const raw=h.sheets.get('matta_submissions_v2');raw.cells[1][40]='2000-01-01';
h.ctx.anonymizeExpired();
assert(raw.cells[1][0].startsWith('ANON-'));
for(const name of ['matta_submissions','matta_reviews','matta_participants','matta_food_records_v2','matta_food_records_v3'])assert(!JSON.stringify(h.data(name)).includes(imported.submission_id));
assert.equal(h.data('matta_participants').length,2);
assert.equal(h.data('matta_reviews').length,20);
assert.equal(count(h,ids[0])[2],4,'retention preserves non-identifying food counts');
assert.equal(count(h,ids[0])[4],3);
assert.equal(h.data('matta_store_ratings')[0][4],2,'expired store detail is removed');
assert(!h.locked);

// The journal wins over a same-ID legacy choice and stays deduplicated on cleanup.
const d=createHarness();
d.seed('matta_submissions',[oldHeaders,['same-id-choice-test-123456','2026-11-22',...ids]]);
d.ctx.repairSheets();assert.equal(d.data('matta_submissions_legacy').length,1);
assert.equal(d.post(payload('same-id-choice-test-123456')).ok,true);
assert.equal(count(d,ids[0])[2],1);assert.equal(d.data('matta_reviews').length,5);
d.sheets.get('matta_submissions_v2').cells[1][40]='2000-01-01';d.ctx.anonymizeExpired();
assert.equal(count(d,ids[0])[2],1);assert.equal(d.data('matta_submissions').length,1);
assert(!JSON.stringify(d.data('matta_submissions_legacy')).includes('same-id-choice-test-123456'));

// A failed first report write keeps v1 source choices available for repair.
const f=createHarness();f.seed('matta_submissions',[oldHeaders,['recover-v1-choice-test-123456','2026-11-22',...ids]]);
f.sheets.get('matta_submissions').failNextDataWrite=true;
assert.throws(()=>f.ctx.repairSheets(),/Simulated/);assert.equal(f.data('matta_submissions_legacy').length,1);
f.ctx.repairSheets();assert.equal(f.data('matta_submissions').length,1);assert.equal(count(f,ids[0])[2],1);

// Capacity growth, empty cleanup, and unknown layouts must not destroy sources.
const empty=createHarness();empty.ctx.repairSheets();empty.ctx.anonymizeExpired();
assert.equal(empty.data('matta_reviews').length,0);
empty.sheets.get('matta_reviews').maxRows=2;empty.sheets.get('matta_submissions_v2').maxRows=1;
assert.equal(empty.post(payload('capacity-check-test-123456')).ok,true);
assert.equal(empty.data('matta_reviews').length,5);
const bad=createHarness();bad.seed('matta_submissions',[['unrecognized_header'],['keep this row']]);
assert.throws(()=>bad.ctx.repairSheets(),/Unexpected headers/);assert.equal(bad.sheets.get('matta_submissions').cells[1][0],'keep this row');
const v2=createHarness();const oldWide=payload('old-wide-layout-test-123456');
v2.seed('matta_submissions_v2',[Array.from(v2.eval('LEGACY_HEADERS')),rowFrom(v2,oldWide).slice(0,42)]);
v2.ctx.repairSheets();assert.equal(v2.sheets.get('matta_submissions_v2').cells[0].length,52);
assert.equal(v2.data('matta_reviews').length,5);assert.equal(count(v2,ids[0])[2],1);
const injected=payload('formula-safety-test-123456');
injected.records[0]={...injected.records[0],food_id:null,custom_name:'=IMPORTXML(test)',food_name:'=IMPORTXML(test)',store_name:'=IMPORTDATA(test)'};
assert.equal(v2.post(injected).ok,true);
for(const name of ['matta_submissions','matta_counts','matta_participants','matta_reviews','matta_store_ratings'])for(const r of v2.data(name))for(const cell of r)if(typeof cell==='string')assert(!/^\s*[=+@-]/.test(cell),name+' contains an unescaped formula');
console.log('Sheets report tests passed: v1/v2 backfill, original counts, readable ratings, weighted averages, idempotency, recovery, retention, compatibility and schema safety.');
