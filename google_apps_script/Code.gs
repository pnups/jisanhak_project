/** Mattabusan v3: public restaurant selection and manual entry. Run setupV2, then update the existing web-app deployment. */
const SPREADSHEET_ID='1dNuhjNIwjJ_zLB1oSCZKEy_V5dZekvEbeqr9dLOxlQk';
const CATALOG=[["jobang-nakji", "범일동 조방낙지"], ["milmyeon", "부산밀면"], ["ssiat-hotteok", "씨앗호떡"], ["jaecheopguk", "사상 삼락동 재첩국"], ["dwaeji-gukbap", "돼지국밥"], ["sanseong-makgeolli", "금정산성막걸리"], ["dongnae-pajeon", "동래파전"], ["busan-eomuk", "어묵과 물떡"], ["bibim-dangmyeon", "비빔당면"], ["multteok-yubu", "유부주머니"], ["gupo-guksu", "구포국수"], ["busan-wandang", "부산완당"]];
const TAB='matta_submissions_v2', STORES='matta_merchants';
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
function col(n){let s='';for(;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;}
function safe(x){const v=String(x??'');return /^\s*[=+@\-]/.test(v)?"'"+v:v;}
function hash(x){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify(x)).map(v=>('0'+(v&255).toString(16)).slice(-2)).join('');}
function stores(ss){
 const s=table(ss,STORES,STORE_HEADERS);if(s.getLastRow()<2)return[];
 return s.getRange(2,1,s.getLastRow()-1,8).getValues().filter(r=>r[0]).map(r=>Object.fromEntries(STORE_HEADERS.map((h,i)=>[h,r[i] instanceof Date?Utilities.formatDate(r[i],'Asia/Seoul','yyyy-MM-dd'):String(r[i]??'')])));
}
function isEligible(m){return m&&m.small_business_status==='verified'&&['1','true'].includes(m.participating.toLowerCase())&&m.verification_source&&m.verified_until>=Utilities.formatDate(new Date(),'Asia/Seoul','yyyy-MM-dd');}
function setupV2(){
 const secret=PropertiesService.getScriptProperties().getProperty('GOOGLE_SCRIPT_SECRET');if(!secret||secret.length<24)throw Error('Set GOOGLE_SCRIPT_SECRET first.');
 const lock=LockService.getScriptLock();lock.waitLock(20000);
 try{
 const ss=book();table(ss,TAB,HEADERS);table(ss,STORES,STORE_HEADERS);
 // Keep v1 records intact; v2 uses a separate, single-row-per-submission journal.
 const stats=table(ss,'matta_counts_v2',['food_id','food_name','count','average_rating']);
 const expanded=table(ss,'matta_food_records_v2',['submission_id','received_at','country','gender','age_band','language','consent_version','consent_at','food_id','food_name','store_id','store_name','rating','custom']);
 const blocks=Array.from({length:5},(_,i)=>TAB+'!A2:H,'+TAB+'!'+col(9+i*6)+'2:'+col(14+i*6));
 expanded.getRange('A2').setFormula('=IFERROR(QUERY({'+blocks.join(';')+'},"select * where Col1 is not null",0),"")');
 const extended=table(ss,'matta_food_records_v3',['submission_id','received_at','country','gender','age_band','language','consent_version','consent_at','food_id','food_name','store_id','store_name','rating','custom','store_source','store_verification']);
 const extendedBlocks=Array.from({length:5},(_,i)=>blocks[i]+','+TAB+'!'+col(43+i*2)+'2:'+col(44+i*2));
 extended.getRange('A2').setFormula('=IFERROR(QUERY({'+extendedBlocks.join(';')+'},"select * where Col1 is not null",0),"")');
 const rows=[...CATALOG,['custom','직접 입력']].map((f,i)=>{
 const n=i+2;return[f[0],f[1],"=COUNTIF(matta_food_records_v2!I$2:I,A"+n+")",'=IFERROR(AVERAGEIF(matta_food_records_v2!I$2:I,A'+n+',matta_food_records_v2!M$2:M),"")'];});
 stats.getRange(2,1,rows.length,4).setValues(rows);stats.autoResizeColumns(1,4);
 SpreadsheetApp.flush();
 // Idempotent installation of a daily cleanup trigger.
 if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='anonymizeExpired'))ScriptApp.newTrigger('anonymizeExpired').timeBased().everyDays(1).atHour(4).create();
 }finally{lock.releaseLock();}
}
function doGet(){return out({ok:true,service:'Mattabusan v3',supports_manual_merchants:true});}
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
 if(prior){if(s.getRange(prior.getRow(),42).getValue()!==digest)return out({ok:false,error:'id_payload_conflict'});return out({ok:true,submission_id:b.submission_id,duplicate:true});}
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
 s.getRange(last+1,1,1,HEADERS.length).setValues([row]);SpreadsheetApp.flush();
 return out({ok:true,submission_id:b.submission_id,duplicate:false});
 }catch(err){return out({ok:false,error:'submission_failed'});}finally{if(lock?.hasLock())lock.releaseLock();}
}
/** Remove personal/free-text fields after the disclosed test retention period.
    Retain only non-identifying food IDs, ratings and a fresh unrelated row marker. */
function anonymizeExpired(){
 const lock=LockService.getScriptLock();lock.waitLock(20000);
 try{const s=table(book(),TAB,HEADERS);if(s.getLastRow()<2)return;
 const now=new Date().toISOString(),rows=s.getRange(2,1,s.getLastRow()-1,HEADERS.length).getValues();
 rows.forEach((r,i)=>{const expires=Date.parse(String(r[40]));if(!r[40]||!Number.isFinite(expires)||expires>Date.now())return;
 const clean=Array(HEADERS.length).fill('');clean[0]='ANON-'+Utilities.getUuid();
 for(let j=0;j<5;j++){const k=8+j*6;clean[k]=r[k];clean[k+1]=r[k]==='custom'?'Custom food':(CATALOG.find(f=>f[0]===r[k])?.[1]||'');clean[k+4]=r[k+4];clean[k+5]=r[k+5];}
 s.getRange(i+2,1,1,HEADERS.length).setValues([clean]);});SpreadsheetApp.flush();
 }finally{lock.releaseLock();}
}
