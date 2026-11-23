const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const context={window:{}};vm.createContext(context);vm.runInContext(fs.readFileSync('static/rating.js','utf8'),context);
const r=context.window.RatingControl;
// Each half-star has the same hit width, independent of layout size or position.
for(const width of [180,230,250,310])for(const left of [0,17.25,500]){
  for(let half=1;half<=10;half++){
    const x=left+width*(half-.5)/10;
    assert.equal(r.valueAt(x,left,width),half/2,`${width}px, half ${half}`);
  }
  assert.equal(r.valueAt(left-100,left,width),.5);
  assert.equal(r.valueAt(left+width+100,left,width),5);
}
for(const [value,expected] of [[.5,[50,0,0,0,0]],[1,[100,0,0,0,0]],[2.5,[100,100,50,0,0]],[4.5,[100,100,100,100,50]],[5,[100,100,100,100,100]]]){
  assert.deepEqual(Array.from({length:5},(_,i)=>r.fillAt(value,i)),expected);
}
assert.equal(r.valueAt(10,0,0),null);
assert.equal(r.valueAt(NaN,0,100),null);
console.log('Rating: all 10 half-star targets at four sizes, edge bounds and per-star half fills passed.');
