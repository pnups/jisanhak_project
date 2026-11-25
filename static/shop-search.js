/* Guide and recording use the same merchant endpoint. Never infer SME eligibility. */
'use strict';
window.ShopSearch=(()=>{
  function create(lookup,onChange,delay=350){
    let timer=null,generation=0,state={query:'',status:'idle',items:[],candidates:[],markets:[]};
    const snapshot=()=>({...state,items:[...state.items],candidates:[...state.candidates],markets:[...state.markets]});
    const notify=()=>onChange(snapshot());
    const clear=()=>{if(timer!==null)clearTimeout(timer);timer=null;};
    const empty=(query,status)=>({query,status,items:[],candidates:[],markets:[]});
    async function search(value=state.query){
      clear();const query=String(value).trim().slice(0,100),ticket=++generation;
      if(query.length<2){state=empty(query,'idle');notify();return snapshot();}
      state=empty(query,'loading');notify();
      try{
        const result=await lookup(query);if(ticket!==generation)return snapshot();
        const items=Array.isArray(result.items)?result.items:[],markets=Array.isArray(result.markets)?result.markets:[];
        const candidates=(Array.isArray(result.candidates)?result.candidates:[]).filter(c=>!items.some(m=>m.name===c.name&&m.address===c.address));
        state={query,status:items.length+candidates.length+markets.length?'success':'empty',items,candidates,markets};
      }catch{if(ticket!==generation)return snapshot();state=empty(query,'error');}
      notify();return snapshot();
    }
    function input(value,composing=false){
      clear();generation++;const query=String(value).trim().slice(0,100);
      state=empty(query,query.length>=2?'waiting':'idle');notify();
      if(query.length>=2&&!composing)timer=setTimeout(()=>{timer=null;void search(query);},delay);
    }
    return {input,search,snapshot,cancel(){clear();generation++;}};
  }
  return {create};
})();
