const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');

function createHarness(){
 const sheets=new Map();let locked=false,triggers=0;
 class Sheet {
  constructor(name){this.name=name;this.cells=[];this.formats=[];this.maxRows=1000;this.maxColumns=26;this.filter=null;this.failNextDataWrite=false;}
  getLastRow(){for(let i=this.cells.length-1;i>=0;i--)if(this.cells[i]?.some(v=>v!==''&&v!==undefined&&v!==null))return i+1;return 0;}
  getMaxRows(){return this.maxRows;} getMaxColumns(){return this.maxColumns;}
  insertRowsAfter(after,n){assert.equal(after,this.maxRows);this.maxRows+=n;return this;}
  insertColumnsAfter(after,n){assert.equal(after,this.maxColumns);this.maxColumns+=n;return this;}
  setFrozenRows(){} autoResizeColumns(){} getFilter(){return this.filter;}
  getRange(r,c,n=1,m=1){
   const s=this;
   if(typeof r==='string'){const x=/^([A-Z]+)(\d+)$/.exec(r);assert(x);c=[...x[1]].reduce((a,ch)=>a*26+ch.charCodeAt(0)-64,0);r=Number(x[2]);}
   assert(r>0&&c>0&&n>0&&m>0);assert(r+n-1<=s.maxRows);assert(c+m-1<=s.maxColumns);
   return {
    setValues(rows){
     assert.equal(rows.length,n);assert(rows.every(row=>row.length===m));
     if(r>=2&&s.failNextDataWrite){s.failNextDataWrite=false;throw Error('Simulated report write failure');}
     rows.forEach((row,i)=>row.forEach((v,j)=>{s.cells[r+i-1]??=[];s.cells[r+i-1][c+j-1]=v;}));return this;
    },
    clearContent(){for(let i=0;i<n;i++)for(let j=0;j<m;j++)if(s.cells[r+i-1])s.cells[r+i-1][c+j-1]='';return this;},
    setFormula(f){assert.equal(n,1);assert.equal(m,1);return this.setValues([[f]]);},
    setFontWeight(){return this;},setBackground(){return this;},setFontColor(){return this;},setWrap(){return this;},
    setNumberFormat(f){s.formats.push({r,c,n,m,format:f});return this;},
    createFilter(){assert(!s.filter);s.filter={r,c,n,m};return this;},
    getValues(){return Array.from({length:n},(_,i)=>Array.from({length:m},(_,j)=>s.cells[r+i-1]?.[c+j-1]??''));},
    getValue(){return s.cells[r-1]?.[c-1]??'';},
    createTextFinder(x){return {matchEntireCell(){return this;},findNext(){const i=s.cells.findIndex((a,i)=>i>=r-1&&a[c-1]===x);return i<0?null:{getRow:()=>i+1};}};}
   };
  }
 }
 const book={getSheetByName:k=>sheets.get(k),insertSheet:k=>{assert(!sheets.has(k));const s=new Sheet(k);sheets.set(k,s);return s;}};
 const ctx={SpreadsheetApp:{openById:()=>book,flush(){}},PropertiesService:{getScriptProperties:()=>({getProperty:()=> 'a'.repeat(32)})},LockService:{getScriptLock:()=>({waitLock(){assert(!locked);locked=true;},hasLock:()=>locked,releaseLock(){locked=false;}})},ContentService:{MimeType:{JSON:'json'},createTextOutput:x=>({setMimeType:()=>JSON.parse(x)})},Utilities:{DigestAlgorithm:{SHA_256:'sha256'},computeDigest:(a,s)=>Array.from(crypto.createHash('sha256').update(s).digest()),formatDate:d=>d.toISOString().slice(0,10),getUuid:()=>crypto.randomUUID()},ScriptApp:{getProjectTriggers:()=>triggers?[{getHandlerFunction:()=> 'anonymizeExpired'}]:[],newTrigger:()=>({timeBased(){return this;},everyDays(){return this;},atHour(){return this;},create(){triggers++;}})}};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync('google_apps_script/Code.gs','utf8'),ctx);
 const post=b=>ctx.doPost({postData:{contents:JSON.stringify(b)}});
 const seed=(name,rows)=>{const s=book.insertSheet(name);s.maxRows=Math.max(s.maxRows,rows.length);s.maxColumns=Math.max(s.maxColumns,...rows.map(r=>r.length));s.getRange(1,1,rows.length,Math.max(...rows.map(r=>r.length))).setValues(rows.map(r=>Array.from({length:Math.max(...rows.map(r=>r.length))},(_,i)=>r[i]??'')));return s;};
 const data=name=>{const s=sheets.get(name);return s.getLastRow()>1?s.getRange(2,1,s.getLastRow()-1,s.cells[0].length).getValues():[];};
 return {ctx,sheets,post,seed,data,eval:x=>vm.runInContext(x,ctx),get locked(){return locked;},get triggerCount(){return triggers;}};
}
module.exports={createHarness};
