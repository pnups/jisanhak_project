const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const data=new Map(),context=vm.createContext({window:{},crypto:require('node:crypto').webcrypto,localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)}});
vm.runInContext(fs.readFileSync('static/device-table.js','utf8'),context);
(async()=>{
 const device=context.window.DeviceTable,calls=[];
 const network=async(path,options)=>{const payload=JSON.parse(options.body);calls.push({path,payload});if(calls.length===1)throw Error('timeout');return {ok:true,submission_id:payload.submission_id};};
 for(let slot=0;slot<5;slot++)await device.route('/api/records',{method:'POST',body:JSON.stringify({slot,id:'local-photo-'+slot,food_id:'food-'+slot,rating:4.5,consent:true,store_id:'manual-qa',store_name:'QA',photo_url:'blob:private'})});
 await assert.rejects(()=>device.claimReward(network,'en',false),/SHARE_FIRST/);assert.equal(calls.length,0);
 let state=await device.route('/api/state');device.markShared('native',device.tableKey(state));
 await assert.rejects(()=>device.claimReward(network,'en',false),/CONSENT_REQUIRED/);assert.equal(calls.length,0);
 await device.route('/api/profile',{method:'POST',body:JSON.stringify({profile:{country:'JP',gender:'non_binary',age_band:'25_34'},consent:{agreed:true,version:'2026-11-23-v2',agreed_at:new Date().toISOString()}})});
 await assert.rejects(()=>device.claimReward(network,'ja',false),/timeout/);assert.equal((await device.route('/api/state')).claim,null);
 const result=await device.claimReward(network,'en',true);assert.equal(result.claim.status,'demo');assert.equal(result.submission.confirmed,true);assert.deepEqual(calls[0],calls[1]);assert.equal(calls[1].payload.language,'ja');
 assert.equal(calls[1].payload.records.length,5);assert(!JSON.stringify(calls[1]).includes('blob:'));assert(!JSON.stringify(calls[1]).includes('local-photo'));
 await device.claimReward(network,'en',false);assert.equal(calls.length,2);
 console.log('Reward click: share and consent gates, one submission payload, no photos, retry without duplicates and no repeat write after confirmation passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});
