const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const data=new Map();global.window={};global.crypto=require('node:crypto').webcrypto;global.localStorage={getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
vm.runInThisContext(fs.readFileSync('static/device-table.js','utf8'));
(async()=>{
 const api=window.DeviceTable.route,calls=[];
 const network=async(path,opt)=>{const p=JSON.parse(opt.body);calls.push(p);if(calls.length===1)throw Error('timeout');return{ok:true,submission_id:p.submission_id};};
 const merchant={small_business_status:'unconfirmed',participating:false};
 const profile={country:'JP',gender:'non_binary',age_band:'25_34'},consent={agreed:true,version:'2026-11-23-v2',agreed_at:new Date().toISOString()};
 await api('/api/profile',{method:'POST',body:JSON.stringify({profile,consent})},network);
 for(let i=0;i<5;i++)await api('/api/records',{method:'POST',body:JSON.stringify({id:'photo-'+i,slot:i,food_id:i?'food-'+i:'custom-unique',custom_name:i?'':'市場の料理',store_id:'manual-market-a51010013',market_code:'a51010013',market_stall:'12번 노점',store_source:'manual',merchant,rating:4.5,consent:true,store_name:'Local only'})},network);
 assert.equal(calls.length,0);
 await assert.rejects(()=>window.DeviceTable.submit(network,'ja',false));
 vm.runInThisContext(fs.readFileSync('static/device-table.js','utf8'));const result=await window.DeviceTable.submit(network,'zh',true);
 assert.deepEqual(calls[0],calls[1]);assert.equal(calls[1].language,'ja');assert.equal(calls[1].profile.gender,'non_binary');assert.equal(calls[1].records[0].food_id,null);assert.equal(calls[1].records[0].custom_name,'市場の料理');assert.equal(calls[1].records[0].rating,4.5);
 assert(!JSON.stringify(calls[1]).includes('photo-'));assert.equal(calls[1].records[0].store_name,'Local only');assert.equal(result.submission.confirmed,true);assert.equal(calls[1].records[0].store_source,'manual');assert.equal(calls[1].records[0].market_code,'a51010013');assert.equal(calls[1].records[0].market_stall,'12번 노점');
 await assert.rejects(()=>api('/api/profile',{method:'POST',body:JSON.stringify({profile:null})},network));
 const share=await api('/api/share',{method:'POST',body:JSON.stringify({message:'hello'})},network);assert(!share.path.includes('gender'));assert(!share.path.includes('rating'));assert(!share.path.includes('store'));
 assert.throws(()=>window.DeviceTable.demoReward(),/SHARE_FIRST/);
 const shared=window.DeviceTable.markShared('native',window.DeviceTable.tableKey(result));assert.equal(shared.reward_eligible,true);
 assert.equal(window.DeviceTable.demoReward().claim.status,'demo');
 console.log('Device state, profile consent, rating/custom payload, immutable retry, no image upload and private share checks passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});


