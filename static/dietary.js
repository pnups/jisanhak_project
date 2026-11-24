/* Typical recipe information, never a restaurant certification. */
'use strict';
window.DietInfo=(()=>{
  const words={
    wheat:['밀','Wheat','小麦','小麦'],egg:['달걀','Egg','鸡蛋','卵'],milk:['우유','Milk','牛奶','乳'],
    soy:['대두','Soy','大豆','大豆'],nuts:['견과·땅콩','Tree nuts / peanuts','坚果、花生','ナッツ・落花生'],
    seeds:['씨앗류','Seeds','种子类','種子類'],sesame:['참깨','Sesame','芝麻','ごま'],fish:['생선','Fish','鱼类','魚'],
    crustaceans:['새우·갑각류','Shrimp / crustaceans','虾、甲壳类','エビ・甲殻類'],molluscs:['조개·연체류','Clams / molluscs','贝类、软体动物','貝・軟体動物']
  };
  function panel(f,t,esc,compact=false){
    if(!f.dietary)return '';
    const d=f.dietary,list=keys=>keys.map(k=>t(...words[k])).join(' · ');
    const vegan=d.vegan==='no'?t('비건 아님','Not vegan','非纯素','ヴィーガンではありません'):t('비건 여부 확인 필요','Vegan: check ingredients','纯素：需确认食材','ヴィーガン：材料の確認が必要');
    const alcohol=d.alcohol==='contains'?t('알코올 함유 · 성인용','Contains alcohol · adults only','含酒精 · 仅限成人','アルコール含有・成人のみ'):t('조리용 술·소스 확인','Check cooking alcohol / sauces','请确认料酒及酱料','調理酒・タレを確認');
    return `<section class="dietary-info${compact?' compact':''}" aria-label="${t('알레르기와 식사 정보','Allergy and dietary information','过敏原及饮食信息','アレルギー・食事情報')}"><b>${t('먹기 전 확인해요','Before you taste','品尝前请确认','食べる前に確認')}</b><div class="dietary-badges"><span>${vegan}</span><span class="${d.alcohol==='contains'?'alcohol-badge':''}">${alcohol}</span>${f.contains.includes('pork')?`<span>${t('돼지고기 포함','Contains pork','含猪肉','豚肉を含む')}</span>`:''}</div><dl><dt>${t('대표 조리법의 알레르기 재료','Allergens in typical recipes','常见做法中的过敏原','代表的な作り方のアレルゲン')}</dt><dd>${esc(d.allergens_present.length?list(d.allergens_present):t('현재 자료로 확정하지 못했어요','Not established from current information','现有资料无法确定','現在の資料では特定できません'))}</dd><dt>${t('가게에 추가로 확인','Also ask the restaurant about','还需向店家确认','お店に追加で確認')}</dt><dd>${esc(d.allergens_check.length?list(d.allergens_check):t('제품 라벨·첨가물 확인','Check the product label / additives','请确认产品标签及添加剂','製品ラベル・添加物を確認'))}</dd></dl><p class="tiny muted">${t('일반 조리법 안내입니다. 미표시 재료가 없다는 뜻은 아니며, 육수·소스·공용 조리도구와 할랄 여부는 가게에 확인하세요.','Typical recipes only. Unlisted ingredients may be present. Check broth, sauces, shared utensils and halal status with the restaurant.','仅为常见做法说明，未列出的食材也可能存在。高汤、酱料、共用厨具及清真资格请向店家确认。','一般的な調理法の案内です。未表示の材料が含まれる場合もあります。だし・タレ・共用調理器具やハラール認証はお店に確認してください。')}</p></section>`;
  }
  function badges(f,t){if(!f.dietary)return '';return `<span class="dietary-summary">${f.dietary.alcohol==='contains'?t('알코올 함유','Contains alcohol','含酒精','アルコール含有'):f.dietary.vegan==='no'?t('비건 아님 · 재료 확인','Not vegan · check allergens','非纯素 · 请确认过敏原','非ヴィーガン・材料確認'):t('비건·알레르기 재료 확인','Check vegan / allergen details','请确认纯素及过敏原信息','ヴィーガン・アレルゲン確認')}</span>`;}
  return {panel,badges};
})();
