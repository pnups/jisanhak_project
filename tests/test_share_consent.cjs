/* Exercise consent withdrawal and overlapping image jobs without browser/network writes. */
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const events={},data=new Map(),pending=[],revoked=[];
const context=vm.createContext({window:{},navigator:{language:'en'},localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)},crypto:require('node:crypto').webcrypto,document:{addEventListener:(type,fn)=>{events[type]=fn;},querySelector:()=>({disabled:false})},URL:{revokeObjectURL:url=>revoked.push(url)},TableImage:{create:()=>new Promise(resolve=>pending.push(resolve))},setTimeout,clearTimeout});
vm.runInContext(fs.readFileSync('static/device-table.js','utf8'),context);
vm.runInContext(fs.readFileSync('static/shop-search.js','utf8'),context);
vm.runInContext('var DeviceTable=window.DeviceTable,ShopSearch=window.ShopSearch;',context);
const source=fs.readFileSync('static/app.js','utf8'),withoutBoot=source.replace(/\nboot\(\);\s*$/,'');assert.notEqual(source,withoutBoot);
vm.runInContext(withoutBoot,context);
const run=code=>vm.runInContext(code,context),change=checked=>events.change({target:{id:'photo-share-consent',checked,dataset:{}}});
(async()=>{
 for(let slot=0;slot<5;slot++)await context.window.DeviceTable.route('/api/records',{method:'POST',body:JSON.stringify({slot,id:'r'+slot,food_id:'f'+slot,consent:true,store_id:'test',store_name:'Test',rating:4.5})});
 await run("(async()=>{S.state=await api('/api/state');S.foods=[];S.screen='share-image';S.imageMode='photos';S.photoShareConsent=true;render=()=>{};})()");
 const cancelled=run('prepareTableImage()');assert.equal(pending.length,1);
 await change(false);pending.shift()({url:'blob:cancelled'});await cancelled;
 assert.equal(run('S.tableImage'),null);assert(revoked.includes('blob:cancelled'));
 await change(true);const completed=run('prepareTableImage()');pending.shift()({url:'blob:ready'});await completed;assert.equal(run('S.tableImage.url'),'blob:ready');
 await change(false);assert.equal(run('S.tableImage'),null);assert(revoked.includes('blob:ready'));
 await assert.rejects(()=>run("action('download-image')"),/PHOTO_SHARE_CONSENT/);
 await change(true);const older=run('prepareTableImage()');const oldResult=pending.shift();run("S.lang='ja'");const newer=run('prepareTableImage()');pending.shift()({url:'blob:newer'});await newer;oldResult({url:'blob:older'});await older;
 assert.equal(run('S.tableImage.url'),'blob:newer');assert(revoked.includes('blob:older'));
 console.log('Photo consent withdrawal discards in-flight and ready images; newer image generation cannot be overwritten.');
})().catch(e=>{console.error(e);process.exitCode=1;});
