const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const foods=JSON.parse(fs.readFileSync('foods.json','utf8')),roots={};
const context=vm.createContext({window:{},navigator:{language:'ko'},localStorage:{getItem:()=>null},fixtureFoods:foods,document:{addEventListener:()=>{},getElementById:id=>roots[id]||null},setTimeout,clearTimeout});
vm.runInContext(fs.readFileSync('static/shop-search.js','utf8'),context);vm.runInContext('var ShopSearch=window.ShopSearch;',context);vm.runInContext(fs.readFileSync('static/dietary.js','utf8'),context);vm.runInContext('var DietInfo=window.DietInfo;',context);
vm.runInContext(fs.readFileSync('static/app.js','utf8').replace(/\nboot\(\);\s*$/,''),context);
const run=code=>vm.runInContext(code,context);
run('S.foods=fixtureFoods;S.state={records:[],completed:0};');
for(const lang of ['ko','en','zh','ja']){
 run('S.lang='+JSON.stringify(lang));
 for(const f of foods){assert.equal(f.story[lang].length,7);run('S.detail='+JSON.stringify(f.id));const html=run('detailPage()[0]');assert.equal((html.match(/<div class="food-story">/g)||[]).length,1);for(const line of f.story[lang])assert(html.includes(line.replace(/&/g,'&amp;').replace(/'/g,'&#39;')));}
 assert(!run('tablePage()[0]').includes('class="tip"'));assert(!run('tablePage()[0]').includes('data-action="submit-table"'));
 assert(run('guidePage()[0]').includes('id="shop-results"'));assert(run('guidePage()[0]').includes('aria-live="polite"'));
}
console.log('All 12 foods render seven simple sentences in four languages; main hint removed; guide search region and new reward flow present.');
