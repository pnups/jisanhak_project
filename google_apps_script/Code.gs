/** Mattabusan: restore the original submission/count tabs and readable review tables.
 * Run repairSheets once, then update the EXISTING web-app deployment to a new version.
 * submit_v2/submit_v3 and the raw journal stay compatible with the Render server.
 */
const SPREADSHEET_ID='1dNuhjNIwjJ_zLB1oSCZKEy_V5dZekvEbeqr9dLOxlQk';
const CATALOG=[["jobang-nakji", "범일동 조방낙지"], ["milmyeon", "부산밀면"], ["ssiat-hotteok", "씨앗호떡"], ["jaecheopguk", "사상 삼락동 재첩국"], ["dwaeji-gukbap", "돼지국밥"], ["sanseong-makgeolli", "금정산성막걸리"], ["dongnae-pajeon", "동래파전"], ["busan-eomuk", "어묵과 물떡"], ["bibim-dangmyeon", "비빔당면"], ["multteok-yubu", "유부주머니"], ["gupo-guksu", "구포국수"], ["busan-wandang", "부산완당"]];
const TAB='matta_submissions_v2', STORES='matta_merchants';
const SUBMISSIONS='matta_submissions', COUNTS='matta_counts';
const LEGACY_SUBMISSIONS='matta_submissions_legacy';
const PARTICIPANTS='matta_participants', REVIEWS='matta_reviews', STORE_RATINGS='matta_store_ratings';
const OLD_SUBMISSION_HEADERS=['submission_id','received_at','food_1','food_2','food_3','food_4','food_5'];
const SUBMISSION_HEADERS=[...OLD_SUBMISSION_HEADERS,'food_count','average_rating','rating_count','data_source'];
const COUNT_HEADERS=['food_id','food_name','count','average_rating','rating_count'];
const PARTICIPANT_HEADERS=['submission_id','received_at','country','gender','age_band','language','consent_agreed','consent_version','consent_at','adult_confirmed','expires_at'];
const REVIEW_HEADERS=['submission_id','received_at','food_id','food_name','store_id','store_name','rating','custom','store_source','store_verification','slot'];
const STORE_RATING_HEADERS=['store_id','store_name','food_id','food_name','count','average_rating','rating_count','store_source','store_verification'];
const STORE_HEADERS=['store_id','name','address','small_business_status','verification_source','verified_until','participating','food_ids'];
const HEADERS=['submission_id','received_at','country','gender','age_band','language','consent_version','consent_at'];
for(let i=1;i<=5;i++)HEADERS.push('food_'+i+'_id','food_'+i+'_name','food_'+i+'_store_id','food_'+i+'_store_name','food_'+i+'_rating','food_'+i+'_custom');
HEADERS.push('consent_agreed','adult_confirmed','expires_at','payload_hash');
const LEGACY_HEADERS=HEADERS.slice();
for(let i=1;i<=5;i++)HEADERS.push('food_'+i+'_store_source','food_'+i+'_store_verification');
function out(x){return ContentService.createTextOutput(JSON.stringify(x)).setMimeType(ContentService.MimeType.JSON);}
function book(){return SpreadsheetApp.openById(SPREADSHEET_ID);}
function table(ss,name,headers){
 let s=ss.getSheetByName(name);if(!s)s=ss.insertSheet(name);
 if(typeof s.getMaxColumns==='function'&&s.getMaxColumns()<headers.length)s.insertColumnsAfter(s.getMaxColumns(),headers.length-s.getMaxColumns());
 if(!s.getLastRow())s.getRange(1,1,1,headers.length).setValues([headers]);
 // Append metadata columns to the existing journal without replacing its rows.
 if(name===TAB&&JSON.stringify(s.getRange(1,1,1,LEGACY_HEADERS.length).getValues()[0])===JSON.stringify(LEGACY_HEADERS))s.getRange(1,1,1,headers.length).setValues([headers]);
 if(JSON.stringify(s.getRange(1,1,1,headers.length).getValues()[0])!==JSON.stringify(headers))throw Error('Unexpected headers: '+name);
 s.setFrozenRows(1);return s;
}
function safe(x){const v=String(x??'');return /^\s*[=+@\-]/.test(v)?"'"+v:v;}
function hash(x){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify(x)).map(v=>('0'+(v&255).toString(16)).slice(-2)).join('');}
function stores(ss){
 const s=table(ss,STORES,STORE_HEADERS);if(s.getLastRow()<2)return[];
 return s.getRange(2,1,s.getLastRow()-1,8).getValues().filter(r=>r[0]).map(r=>Object.fromEntries(STORE_HEADERS.map((h,i)=>[h,r[i] instanceof Date?Utilities.formatDate(r[i],'Asia/Seoul','yyyy-MM-dd'):String(r[i]??'')])));
}
function isEligible(m){return m&&m.small_business_status==='verified'&&['1','true'].includes(m.participating.toLowerCase())&&m.verification_source&&m.verified_until>=Utilities.formatDate(new Date(),'Asia/Seoul','yyyy-MM-dd');}

function valuesBelowHeader(s,width){return s.getLastRow()>1?s.getRange(2,1,s.getLastRow()-1,width).getValues():[];}
function ratingValue(value){
 if(value===''||value==null||typeof value==='boolean')return null;
 const n=Number(value);return Number.isFinite(n)&&n>=.5&&n<=5&&n*2%1===0?n:null;
}
function average(values){const rated=values.filter(v=>v!==null);return rated.length?rated.reduce((a,b)=>a+b,0)/rated.length:'';}
function displayText(value){return value instanceof Date?value.toISOString():String(value??'');}
function foodName(id,fallback){return CATALOG.find(f=>f[0]===id)?.[1]||displayText(fallback)||(id==='custom'?'직접 입력':id);}

/** Only append known schema upgrades. Never replace an unknown source layout. */
function viewTable(ss,name,headers,oldHeaders){
 let s=ss.getSheetByName(name);if(!s)s=ss.insertSheet(name);
 if(s.getMaxColumns()<headers.length)s.insertColumnsAfter(s.getMaxColumns(),headers.length-s.getMaxColumns());
 let changed=!s.getLastRow();
 if(s.getLastRow()){
  const actual=s.getRange(1,1,1,Math.max(headers.length,oldHeaders?.length||0)).getValues()[0];
  if(JSON.stringify(actual.slice(0,headers.length))!==JSON.stringify(headers)){
   if(!oldHeaders||JSON.stringify(actual.slice(0,oldHeaders.length))!==JSON.stringify(oldHeaders)||actual.slice(oldHeaders.length).some(v=>v!==''))throw Error('Unexpected headers: '+name);
   changed=true;
  }
 }
 if(changed){s.getRange(1,1,1,headers.length).setValues([headers]);s.setFrozenRows(1);}return s;
}
function writeView(s,headers,rows,ratingColumns,replaceFormula,format){
 const oldLast=s.getLastRow(),needed=Math.max(2,rows.length+1);
 if(s.getMaxRows()<needed)s.insertRowsAfter(s.getMaxRows(),needed-s.getMaxRows());
 // Old compatibility QUERY tabs are disposable views. Source-derived report tabs
 // are written first, so an interrupted write does not clear existing records.
 if(replaceFormula&&oldLast>1)s.getRange(2,1,oldLast-1,headers.length).clearContent();
 if(rows.length)s.getRange(2,1,rows.length,headers.length).setValues(rows.map(r=>r.map(v=>typeof v==='string'?safe(v):v)));
 if(oldLast>rows.length+1)s.getRange(rows.length+2,1,oldLast-rows.length-1,headers.length).clearContent();
 if(format||oldLast===1){
  s.getRange(1,1,1,headers.length).setFontWeight('bold').setBackground('#E7F0F3').setFontColor('#332C28').setWrap(true);
  s.autoResizeColumns(1,headers.length);
  if(!s.getFilter())s.getRange(1,1,s.getMaxRows(),headers.length).createFilter();
 }
 if(rows.length)for(const c of ratingColumns||[])s.getRange(2,c,rows.length,1).setNumberFormat('0.00" / 5"');
}
function journalEntries(s){
 const found=new Map();
 for(const row of valuesBelowHeader(s,HEADERS.length)){
  const id=displayText(row[0]);if(!id||found.has(id))continue;
  const foods=[];
  for(let slot=0;slot<5;slot++){
   const k=8+slot*6,foodId=displayText(row[k]);if(!foodId)continue;
   foods.push({slot,id:foodId,name:foodName(foodId,row[k+1]),storeId:displayText(row[k+2]),storeName:displayText(row[k+3]),rating:ratingValue(row[k+4]),custom:foodId==='custom',storeSource:displayText(row[42+slot*2]),verification:displayText(row[43+slot*2])});
  }
  found.set(id,{id,received:displayText(row[1]),profile:row.slice(2,8).map(displayText),consent:row[38]===true||String(row[38]).toLowerCase()==='true',adult:row[39]===true||String(row[39]).toLowerCase()==='true',expires:displayText(row[40]),foods,source:'v2'});
 }
 return found;
}
function legacyEntries(s,current,width){
 const found=new Map();
 for(const row of valuesBelowHeader(s,width||SUBMISSION_HEADERS.length)){
  const id=displayText(row[0]);
  // Rows sourced from the journal are rebuilt from it, including after anonymization.
  if(!id||current.has(id)||found.has(id)||displayText(row[10])==='v2')continue;
  const foods=row.slice(2,7).map((v,slot)=>({slot,id:displayText(v)})).filter(f=>f.id).map(f=>({...f,name:foodName(f.id,''),storeId:'',storeName:'',rating:null,custom:f.id==='custom',storeSource:'',verification:''}));
  found.set(id,{id,received:displayText(row[1]),foods,source:'v1'});
 }
 return found;
}
function preserveLegacy(ss,submissions,current){
 const incoming=legacyEntries(submissions,current);
 let archive=ss.getSheetByName(LEGACY_SUBMISSIONS);
 if(!archive&&!incoming.size)return new Map();
 archive=viewTable(ss,LEGACY_SUBMISSIONS,OLD_SUBMISSION_HEADERS);
 const saved=legacyEntries(archive,current,OLD_SUBMISSION_HEADERS.length);
 const fresh=[...incoming.values()].filter(e=>!saved.has(e.id));
 if(fresh.length){
  const start=archive.getLastRow()+1,needed=start+fresh.length-1;
  if(archive.getMaxRows()<needed)archive.insertRowsAfter(archive.getMaxRows(),needed-archive.getMaxRows());
  archive.getRange(start,1,fresh.length,OLD_SUBMISSION_HEADERS.length).setValues(fresh.map(e=>[e.id,e.received,...Array.from({length:5},(_,i)=>e.foods.find(f=>f.slot===i)?.id||'')].map(safe)));
  SpreadsheetApp.flush();
  for(const e of fresh)saved.set(e.id,e);
 }
 return saved;
}
function countRows(entries){
 const totals=new Map([...CATALOG,['custom','직접 입력']].map(f=>[f[0],{id:f[0],name:f[1],count:0,ratings:[]}]));
 for(const e of entries)for(const f of e.foods){
  if(!totals.has(f.id))totals.set(f.id,{id:f.id,name:f.name,count:0,ratings:[]});
  const t=totals.get(f.id);t.count++;if(f.rating!==null)t.ratings.push(f.rating);
 }
 return [...totals.values()].map(t=>[t.id,t.name,t.count,average(t.ratings),t.ratings.length]);
}
/** Rebuild every readable view from the journal plus the preserved v1 choices.
 * Caller holds the script lock. This is idempotent and repairs partial writes on retry.
 */
function refreshViews(ss,format){
 const raw=table(ss,TAB,HEADERS);
 const submissions=viewTable(ss,SUBMISSIONS,SUBMISSION_HEADERS,OLD_SUBMISSION_HEADERS);
 const counts=viewTable(ss,COUNTS,COUNT_HEADERS,['food_id','food_name','count']);
 const people=viewTable(ss,PARTICIPANTS,PARTICIPANT_HEADERS);
 const reviews=viewTable(ss,REVIEWS,REVIEW_HEADERS);
 const merchantRatings=viewTable(ss,STORE_RATINGS,STORE_RATING_HEADERS);
 const current=journalEntries(raw),old=preserveLegacy(ss,submissions,current);
 const entries=[...old.values(),...current.values()];
 const submissionRows=entries.map(e=>[e.id,e.received,...Array.from({length:5},(_,i)=>e.foods.find(f=>f.slot===i)?.id||''),e.foods.length,average(e.foods.map(f=>f.rating)),e.foods.filter(f=>f.rating!==null).length,e.source]);
 const participantRows=[...current.values()].filter(e=>e.profile.some(v=>v!=='')).map(e=>[e.id,e.received,...e.profile.slice(0,4),e.consent,...e.profile.slice(4),e.adult,e.expires]);
 const reviewRows=[],storeTotals=new Map();
 for(const e of entries)for(const f of e.foods){
  reviewRows.push([e.id,e.received,f.id,f.name,f.storeId,f.storeName,f.rating===null?'':f.rating,f.custom,f.storeSource,f.verification,f.slot+1]);
  if(!f.storeId)continue;
  const key=JSON.stringify([f.storeId,f.id,f.custom?f.name:'']);
  if(!storeTotals.has(key))storeTotals.set(key,{food:f,count:0,ratings:[],sources:new Set(),verifications:new Set()});
  const t=storeTotals.get(key);t.count++;if(f.rating!==null)t.ratings.push(f.rating);t.sources.add(f.storeSource);t.verifications.add(f.verification);
 }
 const storeRows=[...storeTotals.values()].map(t=>[t.food.storeId,t.food.storeName,t.food.id,t.food.name,t.count,average(t.ratings),t.ratings.length,[...t.sources].filter(Boolean).join('|'),[...t.verifications].filter(Boolean).join('|')]);
 // Keep the v1 food_1..food_5 columns and count column positions unchanged.
 writeView(submissions,SUBMISSION_HEADERS,submissionRows,[9],false,format);
 writeView(counts,COUNT_HEADERS,countRows(entries),[4],false,format);
 writeView(people,PARTICIPANT_HEADERS,participantRows,[],false,format);
 writeView(reviews,REVIEW_HEADERS,reviewRows,[7],false,format);
 writeView(merchantRatings,STORE_RATING_HEADERS,storeRows,[6],false,format);
 // Refresh old analysis tabs only if they already exist; avoid more versioned tabs.
 const oldFoodHeaders=['submission_id','received_at','country','gender','age_band','language','consent_version','consent_at','food_id','food_name','store_id','store_name','rating','custom'];
 const expanded=[...current.values()].flatMap(e=>e.foods.map(f=>[e.id,e.received,...e.profile,f.id,f.name,f.storeId,f.storeName,f.rating===null?'':f.rating,f.custom,f.storeSource,f.verification]));
 if(ss.getSheetByName('matta_food_records_v2'))writeView(viewTable(ss,'matta_food_records_v2',oldFoodHeaders),oldFoodHeaders,expanded.map(r=>r.slice(0,14)),[13],true,format);
 if(ss.getSheetByName('matta_food_records_v3')){const h=[...oldFoodHeaders,'store_source','store_verification'];writeView(viewTable(ss,'matta_food_records_v3',h),h,expanded,[13],true,format);}
 if(ss.getSheetByName('matta_counts_v2')){const h=['food_id','food_name','count','average_rating'];writeView(viewTable(ss,'matta_counts_v2',h),h,countRows([...current.values()]).map(r=>r.slice(0,4)),[4],true,format);}
 SpreadsheetApp.flush();
 return {submissions:entries.length,food_records:reviewRows.length,rated_records:reviewRows.filter(r=>r[6]!=='').length};
}
function repairSheets(){
 const secret=PropertiesService.getScriptProperties().getProperty('GOOGLE_SCRIPT_SECRET');if(!secret||secret.length<24)throw Error('Set GOOGLE_SCRIPT_SECRET first.');
 const lock=LockService.getScriptLock();lock.waitLock(20000);
 try{
  const ss=book();table(ss,TAB,HEADERS);table(ss,STORES,STORE_HEADERS);
  const result=refreshViews(ss,true);
  if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='anonymizeExpired'))ScriptApp.newTrigger('anonymizeExpired').timeBased().everyDays(1).atHour(4).create();
  return result;
 }finally{lock.releaseLock();}
}
// Existing setup instructions remain usable.
function setupV2(){return repairSheets();}
function doGet(){return out({ok:true,service:'Mattabusan sheets split-v1',supports_manual_merchants:true,report_tabs:[SUBMISSIONS,COUNTS,PARTICIPANTS,REVIEWS,STORE_RATINGS]});}
function doPost(e){
 let lock;
 try{
 if(!e?.postData?.contents||e.postData.contents.length>18000)return out({ok:false,error:'invalid_payload'});
 const b=JSON.parse(e.postData.contents),secret=PropertiesService.getScriptProperties().getProperty('GOOGLE_SCRIPT_SECRET');
 if(!secret||secret.length<24||b.secret!==secret)return out({ok:false,error:'unauthorized'});
 const ss=book();
 if(b.action==='merchants')return out({ok:true,items:stores(ss)});
 if(!['submit_v2','submit_v3'].includes(b.action))return out({ok:false,error:'upgrade_required'});
 if(!/^[a-zA-Z0-9_-]{16,100}$/.test(b.submission_id)||!Array.isArray(b.records)||b.records.length!==5)return out({ok:false,error:'invalid_payload'});
 if(b.consent?.agreed!==true||b.consent.version!=='2026-11-23-v2'||!Number.isFinite(Date.parse(b.consent.agreed_at)))return out({ok:false,error:'consent_required'});
 if(!b.profile||!String(b.profile.country||'').trim()||String(b.profile.country).length>80||!['female','male','non_binary','other','prefer_not'].includes(b.profile.gender)||!['14_18','19_24','25_34','35_44','45_54','55_64','65_plus','prefer_not'].includes(b.profile.age_band)||!['ko','en','zh','ja'].includes(b.language))return out({ok:false,error:'invalid_payload'});
 const known=CATALOG.map(f=>f[0]);
 if(new Set(b.records.map(r=>r.slot)).size!==5||b.records.some(r=>!Number.isInteger(r.slot)||r.slot<0||r.slot>4||!Number.isFinite(r.rating)||r.rating<.5||r.rating>5||r.rating*2%1||r.food_id&&!known.includes(r.food_id)||!r.food_id&&!String(r.custom_name||'').trim()||String(r.custom_name||'').length>80))return out({ok:false,error:'invalid_payload'});
 if(new Set(b.records.map(r=>r.food_id||'custom:'+String(r.custom_name).normalize('NFKC').trim().toLocaleLowerCase())).size!==5)return out({ok:false,error:'invalid_payload'});
 if(b.records.some(r=>r.food_id==='sanseong-makgeolli')&&(!b.adult_confirmed||b.profile.age_band==='14_18'))return out({ok:false,error:'invalid_payload'});
 lock=LockService.getScriptLock();lock.waitLock(20000);
 const signature={profile:b.profile,consent:b.consent,language:b.language,records:b.records.map(r=>({slot:r.slot,food_id:r.food_id,custom_name:r.custom_name,store_id:r.store_id,rating:r.rating})),adult_confirmed:b.adult_confirmed};
 if(b.action==='submit_v3')signature.stores=b.records.map(r=>({store_name:r.store_name,store_address:r.store_address,store_source:r.store_source,store_verification:r.store_verification}));
 const s=table(ss,TAB,HEADERS),last=s.getLastRow(),digest=hash(signature);
 const prior=last>1?s.getRange(2,1,last-1,1).createTextFinder(b.submission_id).matchEntireCell(true).findNext():null;
 if(prior){if(s.getRange(prior.getRow(),42).getValue()!==digest)return out({ok:false,error:'id_payload_conflict'});refreshViews(ss);return out({ok:true,submission_id:b.submission_id,duplicate:true});}
 const merchants=Object.fromEntries(stores(ss).map(m=>[m.store_id,m]));
 for(const r of b.records){
 if(['manual','public_data'].includes(r.store_source)){
  const prefix=r.store_source==='manual'?'manual-':'public-';
  if(b.action!=='submit_v3'||b.allow_unverified_merchants!==true||r.store_verification!=='unconfirmed'||!String(r.store_id||'').startsWith(prefix)||!String(r.store_name||'').trim()||String(r.store_name).length>120)return out({ok:false,error:'merchant_ineligible'});
  continue;
 }
 if(r.store_verification&&r.store_verification!=='verified')return out({ok:false,error:'merchant_ineligible'});
 if(b.merchant_source==='csv'){
  if(!r.store_verified_until||r.store_verified_until<Utilities.formatDate(new Date(),'Asia/Seoul','yyyy-MM-dd'))return out({ok:false,error:'merchant_ineligible'});
 }else{
  const m=merchants[r.store_id];if(!isEligible(m))return out({ok:false,error:'merchant_ineligible'});
  const menu=m.food_ids.split('|').map(x=>x.trim()).filter(Boolean);if(r.food_id&&menu.length&&!menu.includes(r.food_id))return out({ok:false,error:'merchant_ineligible'});
 }
 }
 const now=new Date(),days=Math.max(1,Math.min(365,Number(b.retention_days)||30));
 const row=[b.submission_id,now.toISOString(),safe(b.profile.country),b.profile.gender,b.profile.age_band,b.language,b.consent.version,b.consent.agreed_at];
 for(const r of b.records.slice().sort((a,c)=>a.slot-c.slot))row.push(r.food_id||'custom',safe(r.food_name),safe(r.store_id),safe(r.store_name),r.rating,!r.food_id);
 row.push(true,!!b.adult_confirmed,new Date(now.getTime()+days*86400000).toISOString(),digest);
 for(const r of b.records.slice().sort((a,c)=>a.slot-c.slot))row.push(r.store_source||'verified',['manual','public_data'].includes(r.store_source)?'unconfirmed':'verified');
 if(s.getMaxRows()<last+1)s.insertRowsAfter(s.getMaxRows(),last+1-s.getMaxRows());
 s.getRange(last+1,1,1,HEADERS.length).setValues([row]);SpreadsheetApp.flush();
 refreshViews(ss);
 return out({ok:true,submission_id:b.submission_id,duplicate:false});
 }catch(err){return out({ok:false,error:'submission_failed'});}finally{if(lock?.hasLock())lock.releaseLock();}
}
/** Remove personal/free-text fields after the disclosed test retention period.
    Retain only non-identifying food IDs, ratings and a fresh unrelated row marker. */
function anonymizeExpired(){
 const lock=LockService.getScriptLock();lock.waitLock(20000);
 try{const ss=book(),s=table(ss,TAB,HEADERS);
 const rows=valuesBelowHeader(s,HEADERS.length);
 rows.forEach((r,i)=>{const expires=Date.parse(String(r[40]));if(!r[40]||!Number.isFinite(expires)||expires>Date.now())return;
 const clean=Array(HEADERS.length).fill('');clean[0]='ANON-'+Utilities.getUuid();
 for(let j=0;j<5;j++){const k=8+j*6;clean[k]=r[k];clean[k+1]=r[k]==='custom'?'Custom food':(CATALOG.find(f=>f[0]===r[k])?.[1]||'');clean[k+4]=r[k+4];clean[k+5]=r[k+5];}
 s.getRange(i+2,1,1,HEADERS.length).setValues([clean]);
 // An old v1 choice can share its ID with a later journal record. Keep it
 // deduplicated without retaining an expired original ID in the legacy copy.
 const archive=ss.getSheetByName(LEGACY_SUBMISSIONS);
 if(archive)valuesBelowHeader(archive,OLD_SUBMISSION_HEADERS.length).forEach((old,k)=>{if(displayText(old[0])===displayText(r[0]))archive.getRange(k+2,1,1,2).setValues([[clean[0],'']]);});
 });SpreadsheetApp.flush();
 refreshViews(ss);
 }finally{lock.releaseLock();}
}

