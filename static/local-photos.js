/* Photos stay in this browser. No network requests are made by this module. */
'use strict';
window.LocalPhotos=(()=>{
  let opening;
  function open(){
    if(!opening)opening=new Promise((resolve,reject)=>{
      if(!window.indexedDB){reject(new Error('Local photo storage is unavailable in this browser.'));return;}
      const req=indexedDB.open('mattabusan-device-photos',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('photos',{keyPath:'id'});
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>{opening=null;reject(req.error);};
      req.onblocked=()=>{opening=null;reject(new Error('Close other tabs and try saving the photo again.'));};
    });
    return opening;
  }
  async function transact(mode,operation){
    const database=await open();
    return new Promise((resolve,reject)=>{
      const transaction=database.transaction('photos',mode),store=transaction.objectStore('photos');
      let result;
      const request=operation(store);
      request.onsuccess=()=>{result=request.result;};
      transaction.oncomplete=()=>resolve(result);
      transaction.onerror=()=>reject(transaction.error||request.error);
      transaction.onabort=()=>reject(transaction.error||new Error('Local photo storage failed.'));
    });
  }
  return {
    get:id=>transact('readonly',s=>s.get(id)),
    put:(id,blob)=>transact('readwrite',s=>s.put({id,blob})),
    async move(from,to){
      const database=await open();
      return new Promise((resolve,reject)=>{
        const tx=database.transaction('photos','readwrite'),s=tx.objectStore('photos'),r=s.get(from);
        r.onsuccess=()=>{if(!r.result){tx.abort();return;}s.put({id:to,blob:r.result.blob});s.delete(from);};
        tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(tx.error||new Error('Local photo save failed.'));
      });
    },
    remove:id=>transact('readwrite',s=>s.delete(id)),
    clear:()=>transact('readwrite',s=>s.clear())
  };
})();
