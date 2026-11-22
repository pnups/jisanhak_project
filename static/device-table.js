/* Browser-only table metadata. Only /api/submit sends food IDs for aggregation. */
'use strict';
window.DeviceTable=(()=>{
  const key='matta-device-table-v2';
  const fresh=()=>({records:[],claim:null,submission:null,language:'en',research_consent:false});
  const read=()=>{try{return JSON.parse(localStorage.getItem(key))||fresh();}catch{return fresh();}};
  const write=s=>{localStorage.setItem(key,JSON.stringify(s));return view(s);};
  const view=s=>({...s,completed:s.records.length,required:5,eligible:s.records.length===5});
  const uid=()=>crypto.randomUUID();
  return {
    async route(path,options,network){
      const method=options.method||'GET', b=options.body?JSON.parse(options.body):{};
      const s=read();
      if(path==='/api/session'||path==='/api/state')return view(s);
      if(path==='/api/records'&&method==='POST'){
        if(s.submission)throw new Error('이미 제출한 식탁입니다. / This table has been submitted.');
        if(!b.consent||!b.store_name.trim()||!Number.isInteger(b.slot)||b.slot<0||b.slot>4)throw new Error('Check your food record.');
        if(s.records.some(r=>r.slot!==b.slot&&r.food_id===b.food_id))throw new Error('Choose a different food.');
        s.records=s.records.filter(r=>r.slot!==b.slot);
        s.records.push({...b,id:b.id||uid(),merchant:null,photo_storage:'device_only'});return write(s);
      }
      if(path.startsWith('/api/records/')&&method==='DELETE'){
        if(s.submission)throw new Error('This table has been submitted.');
        s.records=s.records.filter(r=>r.slot!==Number(path.split('/').pop()));return write(s);
      }
      if(path==='/api/me'&&method==='DELETE'){localStorage.removeItem(key);return {ok:true};}
      if(path==='/api/recommend')return network(path,options);
      if(path==='/api/events')return {ok:true};
      if(path==='/api/share'&&method==='POST'){
        const data={foods:s.records.map(r=>({slot:r.slot,food_id:r.food_id})),message:b.message};
        return {path:'/?table='+encodeURIComponent(JSON.stringify(data))};
      }
      if(path.startsWith('/api/share/')){
        const data=JSON.parse(decodeURIComponent(path.slice('/api/share/'.length)));
        if(!Array.isArray(data.foods)||data.foods.length!==5||typeof data.message!=='string'||data.message.length>160)throw new Error('Invalid share');
        const catalog=await network('/api/foods',{});
        if(new Set(data.foods.map(r=>r.slot)).size!==5||new Set(data.foods.map(r=>r.food_id)).size!==5||data.foods.some(r=>!Number.isInteger(r.slot)||r.slot<0||r.slot>4||!catalog.some(f=>f.id===r.food_id)))throw new Error('Invalid share');
        return data;
      }
      if(path==='/api/share'&&method==='DELETE')return {ok:true};
      return network(path,options);
    },
    async submit(network){
      const s=read();if(s.records.length!==5)throw new Error('Complete five foods first.');
      // Persist ID AND immutable payload before network; retries use exactly the same values.
      if(!s.submission){s.submission={submission_id:uid(),foods:s.records.slice().sort((a,b)=>a.slot-b.slot).map(r=>r.food_id),confirmed:false};write(s);}
      const result=await network('/api/submit',{method:'POST',body:JSON.stringify({submission_id:s.submission.submission_id,foods:s.submission.foods})});
      s.submission.confirmed=true;return write(s);
    },
    demoReward(){const s=read();if(!s.submission?.confirmed)throw new Error('Submit your table first.');s.claim={code:'DEMO-'+s.submission.submission_id.slice(0,8),status:'demo'};return write(s);}
  };
})();
