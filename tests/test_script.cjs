const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const sheets=new Map();
class Sheet {
 constructor(){this.cells=[];}
 getLastRow(){return this.cells.length;}
 setFrozenRows(){} autoResizeColumns(){}
 getRange(r,c,n=1,m=1){
  const s=this;
  if(typeof r==='string'){c=r.charCodeAt(0)-64;r=Number(r.slice(1));}
  return {
   setValues(rows){rows.forEach((row,i)=>row.forEach((v,j)=>{s.cells[r+i-1]??=[];s.cells[r+i-1][c+j-1]=v;}));return this;},
   setFormula(f){s.cells[r-1]??=[];s.cells[r-1][c-1]=f;return this;},
   getValues(){return Array.from({length:n},(_,i)=>Array.from({length:m},(_,j)=>s.cells[r+i-1]?.[c+j-1]??''));},
   getValue(){return s.cells[r-1]?.[c-1]??'';},
   createTextFinder(x){return {matchEntireCell(){return this;},findNext(){const i=s.cells.findIndex((a,i)=>i>=r-1&&a[c-1]===x);return i<0?null:{getRow:()=>i+1};}};}
  };
 }
}
let locked=false,triggers=0;const ctx={SpreadsheetApp:{openById:()=>({getSheetByName:k=>sheets.get(k),insertSheet:k=>{const s=new Sheet();sheets.set(k,s);return s;}}),flush(){}},PropertiesService:{getScriptProperties:()=>({getProperty:()=> 'a'.repeat(32)})},LockService:{getScriptLock:()=>({waitLock(){assert(!locked);locked=true;},hasLock:()=>locked,releaseLock(){locked=false;}})},ContentService:{MimeType:{JSON:'json'},createTextOutput:x=>({setMimeType:()=>JSON.parse(x)})},Utilities:{DigestAlgorithm:{SHA_256:'sha256'},computeDigest:(a,s)=>Array.from(crypto.createHash('sha256').update(s).digest()),formatDate:d=>d.toISOString().slice(0,10),getUuid:()=>crypto.randomUUID()},ScriptApp:{getProjectTriggers:()=>triggers?[{getHandlerFunction:()=> 'anonymizeExpired'}]:[],newTrigger:()=>({timeBased(){return this;},everyDays(){return this;},atHour(){return this;},create(){triggers++;}})}};
vm.createContext(ctx);vm.runInContext(fs.readFileSync('google_apps_script/Code.gs','utf8'),ctx);ctx.setupV2();ctx.setupV2();assert.equal(triggers,1);
sheets.get('matta_merchants').getRange(2,1,1,8).setValues([['store','Test only','Busan','verified','test evidence','2099-12-31','1','']]);
const ids=JSON.parse(fs.readFileSync('foods.json')).slice(0,5).map(f=>f.id);const payload={action:'submit_v2',secret:'a'.repeat(32),submission_id:'script-test-123456789',language:'zh',profile:{country:'CN',gender:'non_binary',age_band:'25_34'},consent:{agreed:true,version:'2026-11-23-v2',agreed_at:new Date().toISOString()},records:ids.map((id,i)=>({slot:i,food_id:i?id:null,custom_name:i?'':'=IMPORTXML(test)',food_name:i?id:'=IMPORTXML(test)',store_id:'store',store_name:'Test only',rating:4.5})),retention_days:30};const post=b=>ctx.doPost({postData:{contents:JSON.stringify(b)}});
assert.equal(post({...payload,consent:{...payload.consent,agreed:false}}).ok,false);
assert.equal(post(payload).ok,true);assert.equal(post(payload).duplicate,true);assert.equal(sheets.get('matta_submissions_v2').getLastRow(),2);
assert.equal(sheets.get('matta_submissions_v2').cells[1][9],"'=IMPORTXML(test)");
assert.equal(post({...payload,records:payload.records.map((r,i)=>({...r,rating:i?4.5:2}))}).ok,false);
assert.equal(post({...payload,submission_id:'script-test-other-123456',records:payload.records.map(r=>({...r,store_id:'unknown'}))}).ok,false);
const manual={...payload,action:'submit_v3',submission_id:'manual-script-test-123456',allow_unverified_merchants:true,records:payload.records.map(r=>({...r,store_id:'manual-test',store_name:'市場の屋台',store_source:'manual',store_verification:'unconfirmed'}))};
assert.equal(post(manual).ok,true);assert.equal(post(manual).duplicate,true);
assert.equal(sheets.get('matta_submissions_v2').cells[2][42],'manual');assert.equal(sheets.get('matta_submissions_v2').cells[2][43],'unconfirmed');
assert.equal(post({...manual,submission_id:'manual-script-test-bad-123',records:manual.records.map(r=>({...r,store_verification:'verified'}))}).ok,false);
assert.equal(post({...manual,submission_id:'manual-script-test-deny-123',allow_unverified_merchants:false}).ok,false);
assert.equal(sheets.get('matta_submissions_v2').getLastRow(),3);
const market={...manual,submission_id:'market-script-test-123456',records:manual.records.map(r=>({...r,store_id:'manual-market-a51010013',market_code:'a51010013',market_stall:'12번 노점',store_name:'부평깡통시장 · 12번 노점'}))};
assert.equal(post(market).ok,true);assert.equal(post(market).duplicate,true);
assert.equal(sheets.get('matta_submissions_v2').cells[3][10],'manual-market-a51010013');assert.equal(sheets.get('matta_submissions_v2').cells[3][11],'부평깡통시장 · 12번 노점');
sheets.get('matta_submissions_v2').cells[1][40]='2000-01-01';ctx.anonymizeExpired();const cleaned=sheets.get('matta_submissions_v2').cells[1];assert.equal(cleaned[2],'');assert.equal(cleaned[3],'');assert.equal(cleaned[9],'Custom food');assert.equal(cleaned[12],4.5);assert(cleaned[0].startsWith('ANON-'));assert(!locked);
console.log('Apps Script v2 mock: consent, registry, half-star/custom data, one-write dedup, formula safety and retention cleanup passed.');

