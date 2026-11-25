/* Browser-local photos and drafts. Only explicit final submission sends research data. */
'use strict';
window.DeviceTable=(()=>{
  const key='matta-device-table-v2';
  const fresh=()=>({records:[],claim:null,submission:null,profile:null,consent:null,profilePrompted:false,share_completion:null});
  const read=()=>{try{const s={...fresh(),...(JSON.parse(localStorage.getItem(key))||{})};if(s.submission&&!s.submission.payload){s.legacySubmission=s.submission;s.submission=null;s.claim=null;}return s;}catch{return fresh();}};
  const tableKey=s=>JSON.stringify(s.records.slice().sort((a,b)=>a.slot-b.slot).map(r=>[r.slot,r.food_id,r.custom_name||'',r.id]));
  const hasShared=s=>s.records.length===5&&s.share_completion?.table_key===tableKey(s)&&['native','manual'].includes(s.share_completion.method);
  const view=s=>({...s,completed:s.records.length,required:5,eligible:s.records.length===5,shared:hasShared(s),reward_eligible:hasShared(s)});
  const write=s=>{localStorage.setItem(key,JSON.stringify(s));return view(s);};
  const error=code=>{const e=new Error(code);e.code=code;return e;};
  const mutable=s=>{if(s.submission)throw error('TABLE_LOCKED');};
  const foodKey=r=>r.custom_name?'custom:'+r.custom_name.normalize('NFKC').trim().toLocaleLowerCase():r.food_id;
  return {
    tableKey,
    markShared(method,snapshot){
      const s=read();
      if(s.records.length!==5)throw error('FIVE_FOODS_REQUIRED');
      if(snapshot!==tableKey(s))throw error('TABLE_CHANGED');
      if(!['native','manual'].includes(method))throw error('SHARE_FIRST');
      s.share_completion={method,table_key:snapshot,completed_at:new Date().toISOString()};return write(s);
    },
    async route(path,options={},network){
      const method=options.method||'GET',b=options.body?JSON.parse(options.body):{},s=read();
      if(path==='/api/session'||path==='/api/state')return view(s);
      if(path==='/api/profile'&&method==='POST'){
        mutable(s);s.profilePrompted=true;s.profile=b.profile||null;s.consent=b.consent||null;return write(s);
      }
      if(path==='/api/records'&&method==='POST'){
        mutable(s);
        if(!b.consent||!b.store_id||!b.store_name?.trim())throw error('STORE_NAME_REQUIRED');
        if(!Number.isFinite(b.rating)||b.rating<.5||b.rating>5||b.rating*2%1)throw error('RATING_REQUIRED');
        if(!b.food_id||!Number.isInteger(b.slot)||b.slot<0||b.slot>4||b.food_id.startsWith('custom-')&&!b.custom_name?.trim())throw error('CUSTOM_NAME_REQUIRED');
        if(s.records.some(r=>r.slot!==b.slot&&foodKey(r)===foodKey(b)))throw error('DIFFERENT_FOODS_REQUIRED');
        s.share_completion=null;s.claim=null;
        s.records=s.records.filter(r=>r.slot!==b.slot);s.records.push({...b,id:b.id||crypto.randomUUID(),photo_storage:'device_only'});return write(s);
      }
      if(path.startsWith('/api/records/')&&method==='DELETE'){mutable(s);s.share_completion=null;s.claim=null;s.records=s.records.filter(r=>r.slot!==Number(path.split('/').pop()));return write(s);}
      if(path==='/api/me'&&method==='DELETE'){localStorage.removeItem(key);return {ok:true};}
      if(path==='/api/recommend')return network(path,options);
      if(path==='/api/events')return {ok:true};
      if(path==='/api/share'&&method==='POST'){
        if(s.records.length!==5)throw error('FIVE_FOODS_REQUIRED');
        const data={foods:s.records.map(r=>({slot:r.slot,food_id:r.food_id,...(r.custom_name?{custom_name:r.custom_name}:{})})),message:b.message};
        return {path:'/?table='+encodeURIComponent(JSON.stringify(data))};
      }
      if(path.startsWith('/api/share/')){
        const data=JSON.parse(decodeURIComponent(path.slice('/api/share/'.length)));
        if(!Array.isArray(data.foods)||data.foods.length!==5||typeof data.message!=='string'||data.message.length>160)throw error('INVALID_SHARE');
        const catalog=await network('/api/foods',{});
        if(new Set(data.foods.map(r=>r.slot)).size!==5||data.foods.some(r=>!Number.isInteger(r.slot)||r.slot<0||r.slot>4||!catalog.some(f=>f.id===r.food_id)&&!(typeof r.food_id==='string'&&r.food_id.startsWith('custom-')&&typeof r.custom_name==='string'&&r.custom_name.trim()&&r.custom_name.length<=80)))throw error('INVALID_SHARE');
        return data;
      }
      return network(path,options);
    },
    async submit(network,language,adult){
      const s=read();if(s.records.length!==5)throw error('FIVE_FOODS_REQUIRED');
      if(!s.profile||!s.consent?.agreed)throw error('CONSENT_REQUIRED');
      if(s.records.some(r=>!r.store_id||!Number.isFinite(r.rating)||r.rating<.5))throw error('REVIEW_RECORDS');
      if(!s.submission){
        const payload={submission_id:crypto.randomUUID(),language,profile:s.profile,consent:s.consent,adult_confirmed:!!adult||s.records.some(r=>r.adult_confirmed),
          records:s.records.slice().sort((a,b)=>a.slot-b.slot).map(r=>({slot:r.slot,food_id:r.custom_name?null:r.food_id,custom_name:r.custom_name||'',market_code:r.market_code||'',market_stall:r.market_stall||'',store_id:r.store_id,store_name:r.store_name,store_address:r.store_address||'',store_source:r.store_source||(r.merchant?.small_business_status==='verified'?'verified':'manual'),rating:r.rating}))};
        s.submission={payload,confirmed:false};write(s);
      }
      const result=await network('/api/submit',{method:'POST',body:JSON.stringify(s.submission.payload)});
      if(result.ok!==true||result.submission_id!==s.submission.payload.submission_id)throw error('SHEETS_RETRY');
      s.submission.confirmed=true;return write(s);
    },
    async claimReward(network,language,adult){
      const s=read();if(!hasShared(s))throw error('SHARE_FIRST');
      if(!s.submission?.confirmed)await this.submit(network,language,adult);
      return this.demoReward();
    },
    demoReward(){const s=read();if(!hasShared(s))throw error('SHARE_FIRST');if(!s.submission?.confirmed)throw error('SUBMIT_FIRST');s.claim={code:'DEMO-'+s.submission.payload.submission_id.slice(0,8),status:'demo'};return write(s);}
  };
})();



