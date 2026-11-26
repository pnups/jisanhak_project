'use strict';
const $ = id => document.getElementById(id);
const COPYRIGHT = `© ${new Date().getFullYear()} jisanhak_mattabusan_team2`;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const S = {
  lang:localStorage.getItem('matta-language') || (['ko','zh','ja'].find(x=>navigator.language.startsWith(x))||'en'),
  config:null, profileDraft:null, afterProfile:'quiz',
  screen:'start', history:[], foods:[], state:null, quiz:0, condition:null,
  answers:{form:null,spice:null,base:null,texture:null,drink:null,adult:false,restrictions:[],allergies:[],other:'',research_consent:false},
  recommendation:null, detail:null, modal:false, slot:0, selected:null, draft:null,
  filter:'all', search:'', merchants:[], merchantCandidates:[], merchantMarkets:[], merchantSearched:false, busy:false,
  share:null, sharePath:'', shareMessage:'', tableImage:null, imageMode:'illustrations', photoShareConsent:false, downloaded:false, manualShareDone:false, nativeShareFailed:false, nativePending:false, imageJob:0, imageError:'', pickups:null, pickupError:false, reward:{email:'',nickname:'',wishes:[],consent:false}, loadError:'',
  shopQuery:''
};
const t = (ko,en,zh,ja) => S.lang==='ko'?ko:S.lang==='en'?en:({zh,ja}[S.lang]||window.UI_STRINGS?.[ko]?.[S.lang]||en);
const four=(ko,en,zh,ja)=>({ko,en,zh,ja});
const tr = item => item?.[S.lang] ?? item?.en ?? '';
const food = id => {
 const found=S.foods.find(f=>f.id===id);if(found)return found;
 const r=[...(S.state?.records||[]),...(S.share?.foods||[])].find(r=>r.food_id===id);
 if(String(id).startsWith('custom-')){const name=r?.custom_name||S.draft?.custom_name||t('직접 입력 음식','Custom food','自选美食','自分で追加した料理');return {id,name:four(name,name,name,name),emoji:'🍽️',category:'main',contains:[],image:null};}
};
const title = id => tr(food(id)?.name);
const button = (text,action,value='',cls='btn',disabled=false) => `<button type="button" class="${cls}" data-action="${action}" data-value="${esc(value)}" ${disabled?'disabled':''}>${text}</button>`;
const link = (text,action,value='') => button(text,action,value,'lnk');
const checked = value => value?'checked':'';
function dietaryNote(f){
  const tags=new Set(S.answers.allergies);
  const mapping={no_pork:['pork'],no_meat:['pork','meat'],no_seafood:['seafood','fish','shellfish'],vegan:['pork','meat','seafood','fish','shellfish','milk','egg'],no_alcohol:['alcohol']};
  S.answers.restrictions.forEach(key=>(mapping[key]||[]).forEach(tag=>tags.add(tag)));
  if(f.contains.some(tag=>tags.has(tag)))return t('피하는 재료가 포함된 음식','Contains an ingredient you avoid');
  if(S.answers.restrictions.length||S.answers.allergies.length||S.answers.other.trim())return t('식사 조건 확인 필요','Dietary check needed');
  return '';
}
const foodImage = (f, cls='food-image', decorative=false) => f.image
  ? `<img class="${cls}" src="${esc(f.image)}" width="660" height="660" alt="${decorative?'':esc(tr(f.name))}" ${decorative?'aria-hidden="true"':''} loading="lazy" decoding="async">`
  : `<span class="${cls}" ${decorative?'aria-hidden="true"':`role="img" aria-label="${esc(tr(f.name))}"`}>${f.emoji}</span>`;
const picture = (f, cls='hero-art') => `<div class="${cls}">${foodImage(f,'food-image',cls==='food-art')}</div>`;
const field = (label,content) => `<label class="field">${label}</label>${content}`;
async function networkApi(path,options={}) {
  const response=await fetch(path,{credentials:'same-origin',...options,headers:{...(options.body instanceof FormData?{}:{'Content-Type':'application/json'}),...options.headers}});
  if(!response.ok){
    let message=`HTTP ${response.status}`;
    try{const data=await response.json();message=typeof data.detail==='string'?data.detail:t('입력 내용을 확인해주세요.','Please check the form values.');}catch{}
    const error=new Error(message);error.status=response.status;error.code=message;throw error;
  }
  return response.json();
}
const api=(path,options={})=>DeviceTable.route(path,options,networkApi);
const shopLookup=ShopSearch.create(query=>api('/api/merchants?q='+encodeURIComponent(query)),()=>paintShopResults());
async function ensureSession(){if(!S.state){S.state=await api('/api/session',{method:'POST',body:JSON.stringify({language:S.lang})});await hydrateLocalPhotos();}}
function toast(text){$('tt').textContent=text;$('tt').style.display='block';clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('tt').style.display='none',4200);}
function go(screen){if(S.screen!==screen){S.history.push(S.screen);S.screen=screen;}S.modal=false;render();$('bd').scrollTop=0;$('bd').focus({preventScroll:true});}
function back(){if(S.modal){closeModal();return;}if(S.screen==='quiz'&&S.quiz>0){S.quiz--;render();return;}S.screen=S.history.pop()||'start';render();$('bd').scrollTop=0;}
function closeModal(){S.modal=false;render();$('bd').focus({preventScroll:true});}
function log(kind,foodId=null){if(S.state?.research_consent)api('/api/events',{method:'POST',body:JSON.stringify({kind,food_id:foodId})}).catch(()=>{});}
function emptyPlate(records=[],interactive=false,privatePhotos=true){
  const cells=Array.from({length:5},(_,i)=>{
    const record=records.find(r=>r.slot===i), f=record&&food(record.food_id);
    let content=f?(record.image_url&&privatePhotos?`<img class="local-record-photo" src="${esc(record.image_url)}" alt="${esc(tr(f.name))}">`:foodImage(f,'table-food-art',interactive)):`+ ${t('맛','Taste')} ${i+1}`;
    return interactive?`<button class="sl s${i}${f?' on':''}" data-action="slot" data-value="${i}" aria-label="${esc(f?tr(f.name):t('빈 자리 기록하기','Record an empty place'))}">${content}</button>`:`<div class="sl s${i}${f?' on':''}">${content}</div>`;
  }).join('');
  return `<div class="plate" aria-label="${t('부산 음식 다섯 자리 식탁','Five places for Busan foods')}">${cells}<span class="sp" aria-hidden="true">🥄</span></div>`;
}
function categoryLabel(c){return c==='main'?t('식사','Meals'):c==='snack'?t('간식','Snacks'):t('전통주','Alcohol');}
function foodCards(choose=false){
  const query=S.search.trim().toLowerCase();
  const list=S.foods.filter(f=>(S.filter==='all'||f.category===S.filter)&&(!query||Object.values(f.name).some(name=>name.toLowerCase().includes(query))));
  return list.length?`<div class="food-grid">${list.map(f=>{
    const used=choose&&S.state?.records.some(r=>r.food_id===f.id&&r.slot!==S.slot);
    return `<button class="food-card" data-action="${choose?'pick-food':'detail'}" data-value="${f.id}" ${used?'disabled':''}>${picture(f,'food-art')}<b>${esc(tr(f.name))}</b><small>${esc(S.lang!=='ko'?f.name.ko:categoryLabel(f.category))}</small>${DietInfo.badges(f,t)}${dietaryNote(f)?`<span class="pill">${dietaryNote(f)}</span>`:''}${used?`<span class="pill">${t('이미 기록한 음식','Already recorded')}</span>`:''}</button>`;
  }).join('')}</div>`:`<p class="empty">${t('검색한 음식이 없어요.','No matching food.')}</p>`;
}
function filters(){return `<div class="filter-tabs">${[['all',t('전체 12','All 12')],['main',t('식사','Meals')],['snack',t('간식','Snacks')],['drink',t('전통주','Alcohol')]].map(([id,label])=>button(label,'filter',id,S.filter===id?'active':'')).join('')}</div>`;}
const restrictionChoices=()=>[
  ['no_pork',t('돼지고기·돼지 성분·돼지 육수 제외','No pork, pork-derived ingredients or pork stock')],
  ['no_meat',t('모든 육류·고기 육수 제외','No meat or meat-based stock')],
  ['no_seafood',t('생선·해산물·해산물 육수 제외','No fish, seafood or seafood stock')],
  ['vegan',t('모든 동물성 재료 제외 · 비건','No animal-derived ingredients · Vegan')],
  ['no_alcohol',t('알코올·조리용 술 제외','No alcohol, including cooking alcohol')],
  ['halal',t('할랄 인증이 확인된 메뉴만','Only menus with confirmed halal certification')]
];
const allergyChoices=()=>[['wheat',t('밀','Wheat')],['egg',t('달걀','Egg')],['milk',t('우유','Milk')],['soy',t('대두','Soy')],['nuts',t('견과류','Tree nuts / peanuts')],['fish',t('생선','Fish')],['shellfish',t('조개·갑각류','Molluscs / crustaceans')],['seeds',t('씨앗류','Seeds')]];
function choice(label,value,selected){return `<button type="button" class="option ${selected?'selected':''}" data-action="answer" data-value="${value}" role="radio" aria-checked="${!!selected}"><span>${label}</span><span class="rd ${selected?'on':''}" aria-hidden="true"></span></button>`;}
function questions(){return [
  {key:'condition',title:t('먼저 챙겨드릴 식사 조건이 있나요?','Is there anything we should keep in mind?'),options:[['none',t('특별히 없어요','No special requirements')],['ingredients',t('먹지 않는 재료가 있어요','There are ingredients I avoid')],['standards',t('지키는 식사 기준이 있어요','I follow dietary requirements')]]},
  {key:'form',title:t('첫 메뉴는 어떤 모습이면 좋겠어요?','What would you like to try first?'),options:[['hot',t('따뜻한 국물이 있는 음식','A dish with warm broth')],['dry',t('국물보다 건더기나 양념을 즐기는 음식','A dish with little broth or a rich sauce')],['cold',t('차갑고 시원한 음식','A cold, refreshing dish')],['any',t('어떤 형태든 좋아요','I am open to any style')]]},
  {key:'spice',title:t('매운맛은 어느 정도가 편하세요?','How much chilli heat do you enjoy?'),options:[['0',t('고추의 매운맛 없이','No chilli heat')],['1',t('살짝 칼칼하게','A little chilli heat')],['2',t('확실하게 매콤하게','Definitely spicy')],['any',t('매운맛은 상관없어요','Any chilli level','辣度不限','辛さは問いません')]]},
  {key:'base',title:t('어떤 재료의 음식이 끌리나요?','Which ingredients sound most appealing?'),options:[['meat',t('고기 중심','Meat')],['seafood',t('생선·조개·해산물 중심','Fish, shellfish and other seafood')],['wheat',t('밀가루 중심 · 면, 만두피, 반죽','Wheat-based noodles, wrappers or dough','以小麦面粉为主的面条、馄饨皮或面团','小麦粉が中心の麺・ワンタンの皮・生地')],['starch',t('떡·당면 같은 쌀·전분 음식','Rice cakes or glass noodles')],['any',t('골고루 좋아요','I enjoy a bit of everything')]]},
  {key:'texture',title:t('어떤 한입이 가장 끌리나요?','Which texture or experience sounds best?'),options:[['soft',t('부드럽게 넘어가는 한입','Soft and delicate')],['noodles',t('면을 후루룩 먹는 즐거움','A bowl of slurpable noodles')],['chewy',t('탱글하고 쫄깃한 씹는 맛','Springy and chewy')],['panfried',t('부쳐낸 고소한 맛','A savoury pan-fried dish')],['sweet',t('달콤한 간식','A sweet snack')],['any',t('모두 좋아요','Any of these')]]},
  {key:'drink',title:t('곁들일 한 잔은 어떤 쪽이 좋아요?','Would you like to explore a local drink?'),options:[['yes',t('알코올이 든 지역 전통주도 궁금해요','I am interested in a local alcoholic drink')],['no',t('알코올 없는 선택이 좋아요','I prefer to avoid alcohol')],['food',t('지금은 음식부터 고를게요','I would like to focus on food')]]}
];}
function quizPage(){
  const q=questions()[S.quiz], value=q.key==='condition'?S.condition:S.answers[q.key];
  let body=`<div class="pg">${Array.from({length:6},(_,i)=>`<i class="${i<=S.quiz?'on':''}"></i>`).join('')}</div><p class="small muted">${S.quiz+1} / 6</p><h2>${q.title}</h2><div role="radiogroup" aria-label="${esc(q.title)}">${q.options.map(([v,label])=>choice(label,v,value!==null&&String(value)===v)).join('')}</div>`;
  if(S.quiz===0&&S.condition&&S.condition!=='none'){
    body+=`<div class="checks"><p class="small">${t('해당하는 항목을 모두 골라주세요. 이유를 설명하지 않아도 괜찮아요.','Select all that apply. There is no need to explain why.')}</p>${restrictionChoices().map(([v,label])=>`<label class="check"><input type="checkbox" data-restriction="${v}" ${checked(S.answers.restrictions.includes(v))}>${label}</label>`).join('')}<p class="field">${t('알레르기 · 선택','Allergies · optional')}</p>${allergyChoices().map(([v,label])=>`<label class="check"><input type="checkbox" data-allergy="${v}" ${checked(S.answers.allergies.includes(v))}>${label}</label>`).join('')}<label class="field" for="other">${t('그 밖의 조건 · 선택','Anything else · optional')}</label><input id="other" data-bind="other" maxlength="240" value="${esc(S.answers.other)}" placeholder="${t('직접 입력','Type here')}"></div><p class="tiny muted">${t('육수·소스·조리도구까지 확인이 필요할 수 있어요. 식사 조건은 추천에만 사용하고 저장하지 않아요.','Broth, sauces and shared utensils may need checking. Dietary requirements are used only for matching and are not stored.')}</p>`;
  }
  if(S.quiz===3) body+=`<p class="small muted">${t('좋아하는 재료를 묻는 질문이에요. 앞서 선택한 식사 조건을 우선해요.','This is about preference. Your dietary requirements take priority.')}</p>`;
  if(S.quiz===5){
    if(S.answers.drink==='yes')body+=`<label class="check"><input type="checkbox" data-bind="adult" ${checked(S.answers.adult)}>${t('법정 음주 가능 연령에 해당하는 성인입니다.','I am of legal drinking age.')}</label>`;
    body+=`<p class="small muted">${t('술을 선택하지 않아도 다섯 미션을 완료할 수 있어요.','Alcohol is optional. You can complete all five missions without it.')}</p>`;
  }
  return [body,button(S.quiz===5?t('내 첫 음식 만나기','Find my first food'):t('다음','Next'),'next','','btn',value===null||S.busy)];
}
function reasonLabels(keys){const map={form:t('원하는 음식 형태','Your preferred serving style'),base:t('좋아하는 재료','Your preferred ingredients'),texture:t('끌리는 식감','Your preferred texture'),spice:t('매운맛 취향','Your chilli preference'),drink:t('전통주 관심','Your interest in a local drink')};return keys.map(k=>map[k]).filter(Boolean).join(' · ');}
function recommendationPage(){
  const r=S.recommendation;
  if(!r)return [`<h2>${t('첫 음식 추천','Your first food')}</h2><p class="m">${t('질문 여섯 개로 취향을 알아볼까요?','Answer six questions to find a starting point.')}</p>`,button(t('취향 질문 시작','Start the questions'),'quiz-start')];
  const confirmed=r.recommendations, provisional=r.needs_confirmation, list=confirmed.length?confirmed:provisional;
  if(!list.length){
    const heading=t('선택한 조건에 맞는 음식이 없어요','No dishes match your choices','没有符合所选条件的菜品','選んだ条件に合う料理がありません');
    const note=S.answers.restrictions.includes('halal')
      ? t('등록된 음식 중 할랄 인증을 확인한 메뉴가 없어요.','No menu in this guide has verified halal certification.','本指南尚无已核实清真认证的菜单。','このガイドにはハラール認証を確認したメニューがありません。')
      : t('현재 음식 목록에서 모든 조건을 함께 만족하는 메뉴를 찾지 못했어요.','None of the dishes in the guide match all of your choices.','当前美食目录中没有同时符合所有条件的菜品。','現在の料理図鑑にはすべての条件に合う料理がありません。');
    const broaden=r.can_broaden_tastes?button(t('재료·식감만 ‘상관없음’으로 바꿔 보기','Try any ingredient preference and texture','仅将食材偏好和口感改为不限','好みの食材と食感だけを「指定なし」にする'),'broaden-tastes'):'';
    return [`<h2>${heading}</h2><p class="empty">${note}</p>`,broaden+button(t('취향 다시 고르기','Change my preferences'),'quiz-start','','btn secondary')+link(t('음식 사전 보기','Explore the food guide','查看美食词典','料理図鑑を見る'),'dictionary')];
  }
  let body=`<h2>${confirmed.length?t('첫 맛을 추천해요','Your first taste of Busan'):t('재료 확인이 먼저 필요해요','Let’s check the ingredients first')}</h2>`;
  if(r.dietary_check_required) body+=`<div class="warning">${t('음식 이름만으로 식사 조건에 맞는지 보장할 수 없어요. 아래는 재료 확인이 필요한 탐색 후보이며, 안전·할랄 인증 추천이 아닙니다.','A dish name cannot confirm your dietary requirements. These are ideas to explore after checking the ingredients, not certified dietary or halal recommendations.')}</div>`;
  list.forEach((item,i)=>{const f=food(item.food_id);if(!f)return;body+=i===0?`${picture(f)}<h2>${esc(tr(f.name))}</h2>${DietInfo.panel(f,t,esc,true)}<p class="m left">${esc(tr(f.subtitle))}</p><p class="small muted">${esc(reasonLabels(item.reasons))}</p>${button(t('이 음식 이야기 보기','Read its story'),'detail',f.id,'btn secondary')}`:`<button class="result-option" data-action="detail" data-value="${f.id}">${foodImage(f,'food-thumb',true)}<span><b>${esc(tr(f.name))}</b><br><small>${esc(reasonLabels(item.reasons))}</small></span></button>`;});
  for(const item of r.drink_pairings||[]){
    const pairing=food(item.food_id);
    if(!pairing)continue;
    body+=`<h3>${t('곁들일 전통주','Optional drink pairing','可搭配的传统酒','一緒に楽しむ伝統酒')}</h3>${button(esc(tr(pairing.name)),'detail',pairing.id,'btn secondary')}`;
  }
  body+=`<p class="tiny muted">${t('일반적인 조리 형태를 기준으로 한 프로토타입 추천입니다. 가게별 재료와 매운맛은 달라질 수 있어요.','Prototype matching uses typical preparations. Ingredients and chilli levels vary by restaurant.')}</p>`;
  return [body,button(t('다른 12가지 음식 둘러보기','Explore all 12 foods'),'dictionary')+link(t('취향 다시 고르기','Change my preferences'),'quiz-start')];
}
function detailPage(){
  const f=food(S.detail);if(!f)return ['',link(t('음식 사전으로','Open food guide'),'dictionary')];
  if(f.id.startsWith('custom-'))return [`<h2>${esc(tr(f.name))}</h2><div class="callout">${t('참여자가 직접 기록한 음식입니다. 별도 서사나 재료 정보가 없으니 가게에 확인해주세요.','A participant added this food. No guide story or ingredient details are available; ask the restaurant.','这是参与者自行记录的美食，暂无故事或食材资料，请向店家确认。','参加者が追加した料理です。物語や材料の情報はないため、お店に確認してください。')}</div>`,button(t('먹은 뒤 이 음식 기록하기','Record this after eating'),'record-food',f.id)+link(t('음식 사전 보기','Back to food guide'),'dictionary')];
  return [`<h2>${esc(tr(f.name))}</h2>${S.lang!=='ko'?`<p class="small muted">${esc(f.name.ko)}</p>`:''}${picture(f)}${DietInfo.panel(f,t,esc)}<div class="story-heading"><b>${t('이 음식에 담긴 부산','Its Busan story','美食里的釜山故事','この料理に込められた釜山')}</b>${f.story_theme?`<span class="story-theme">${esc(tr(f.story_theme))}</span>`:''}</div><div class="food-story">${tr(f.story).map(line=>`<p>${esc(line)}</p>`).join('')}</div><div class="warning">${esc(tr(f.notice))}</div>${f.guide_image?`<img class="upload-preview" src="${esc(f.guide_image)}" alt="${t('음식 가이드','Food guide')}">`:''}<p class="field">${t('이 음식과 연결된 지역','An area associated with this food')}</p><p class="small">${esc(tr(f.area))}</p><p class="tiny muted">${t('특정 매장의 참여·영업·소상공인 여부를 보장하는 안내는 아니에요.','This does not confirm any restaurant’s participation, opening status or small-business eligibility.')}</p><div class="card"><b>${t('이렇게 물어보세요','A phrase to show the restaurant')}</b><p class="order-ko">${esc(f.order.ko)}</p><small>${esc(S.lang==='ko'?f.order.en:tr(f.order))}</small>${button(t('한국어 문장 복사','Copy the Korean phrase'),'copy-order',f.id,'text-link')}</div><details><summary class="small">${t('이야기 참고 자료','Story references')}</summary>${tr(f.history_note)?`<p class="tiny muted">${esc(tr(f.history_note))}</p>`:''}${f.sources.map(s=>`<a class="source" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a>`).join('')}</details>`,button(t('먹은 뒤 이 음식 기록하기','Record this after eating'),'record-food',f.id)+link(t('음식 사전 보기','Back to food guide'),'dictionary')];
}
function dictionaryPage(){return [`<h2>${t('부산 맛 사전','Busan food guide')}</h2><p class="m left">${t('12가지 음식, 12개의 이야기. 마음에 드는 음식을 자유롭게 골라보세요.','12 foods and their stories. Explore freely and choose what appeals to you.')}</p><label class="field" for="food-search">${t('음식 검색','Find a food')}</label><input id="food-search" data-bind="food-search" value="${esc(S.search)}" placeholder="${t('예: 밀면, 국수','e.g. noodles, hotteok')}">${filters()}<div id="food-results">${foodCards()}</div>`,''];}
function tablePage(){
  const records=S.state?.records||[],count=records.length,claim=S.state?.claim;
  let body=`<h1>${t('나의 부산 한 상','My Busan Table')}</h1><p class="m">${count} / 5</p>${emptyPlate(records,true)}<p class="small muted">${t('빈 자리에 먹은 음식을 기록해요. 메뉴 구분 없이 자유롭게 채울 수 있고, 술은 선택이에요.','Fill each place with a food you have tried. Any category is welcome, and alcohol is optional.')}</p><ul class="mission-list">${Array.from({length:5},(_,i)=>{const r=records.find(x=>x.slot===i);return `<li><span class="num">${r?'✓':i+1}</span><button data-action="slot" data-value="${i}"><strong>${r?esc(title(r.food_id)):t('아직 비어 있어요','An empty place')}</strong>${r?`<br><span class="muted">${esc(r.store_name)} · ${t('음식 기록 완료','Food choice recorded')} ${r.rating?' · '+r.rating.toFixed(1)+'/5':''}</span>`:''}</button></li>`;}).join('')}</ul>`;
  if(count===5)body+=`<div class="success">${t('다섯 가지 맛이 모였어요! 밥상 이미지를 나누면 굿즈 수령 안내가 열려요.','Five tastes collected! Share your table image to unlock reward pickup.','已集齐五种美食！分享食桌图片即可解锁周边领取说明。','5つの味が集まりました！食卓画像を共有するとグッズ受取案内が開きます。')}</div><label class="field" for="share-message">${t('친구에게 전할 한마디 · 선택','A note for a friend · optional')}</label><input id="share-message" data-bind="shareMessage" maxlength="160" value="${esc(S.shareMessage)}" placeholder="${t('이 맛을 너와 함께 나누고 싶어.','I wish I could share this taste with you.','想和你一起分享这份美味。','この味をあなたと一緒に楽しみたい。')}"><p class="tiny muted">${t('다음 화면에서 음식 그림 또는 내 사진으로 밥상 이미지를 만들어요. 설문·별점·가게명은 이미지에 넣지 않아요.','Next, create an image with food illustrations or your photos. Survey answers, ratings and restaurant names are not added.','下一步可用美食插画或自己的照片制作图片，不添加问卷、评分及店名。','次の画面で料理のイラストか自分の写真を使って画像を作ります。アンケート・評価・店名は追加しません。')}</p>`;
  if(S.sharePath)body+=`<label class="field" for="shared-url">${t('내 식탁 공유 링크','My table link')}</label><input id="shared-url" class="share-link" readonly value="${esc(S.sharePath)}"><p class="tiny muted">${t('공유 링크에는 음식 구성과 메시지가 포함됩니다. 전달된 링크는 회수할 수 없어요.','The link contains food choices and your note. Sent links cannot be revoked.')}</p>`;
  if(count===5)body+=`<div class="callout small">${S.state?.submission?.confirmed?t('집계 완료 · 같은 제출은 중복 집계하지 않아요.','Counted · retries do not count twice.','已完成统计 · 重试不会重复计数。','集計済み・再試行でも重複集計しません。'):t('공유 후 보상받기를 누르면 동의한 기본 정보와 음식·매장·별점을 저장해요. 사진은 서버로 보내지 않아요.','After sharing, collecting your reward saves your consented profile, foods, restaurants and ratings. Photos are not sent to our server.','分享后点击领取奖励，将保存同意提供的基本信息、美食、店铺及评分，照片不会发送到服务器。','共有後に特典を受け取ると、同意した基本情報・料理・店・評価を保存します。写真は送信しません。')}</div>`;
  if(S.state?.submission?.confirmed)body+=`<p class="small submission-code">${t('제출번호','Submission ID','提交编号','送信番号')}: ${esc(S.state.submission.payload.submission_id)}</p>`;
  // Table actions live in the scrolling page, leaving only bottom navigation fixed.
  // Food recording remains available through each plate slot and food detail page.
  let actions='';
  if(count===5)actions+=button(t('밥상 이미지 저장·공유','Save / share table image','保存、分享食桌图片','食卓画像を保存・共有'),'share','','btn secondary');
  if(S.state?.shared)actions+=`<p class="success small">${t('나눈 맛이 부산의 정이 됐어요. 굿즈 수령 안내가 열렸어요.','A taste shared, a little Busan jeong. Reward pickup is unlocked.','分享美食，传递釜山的情。已解锁周边领取说明。','味を分かち合う釜山の情。グッズ受取案内が開きました。')}</p>`;
  actions+=button(claim?t('굿즈 수령 안내·시연 내역','Pickup guide / demo'):t('굿즈 수령하기','Collect my reward','领取周边','グッズを受け取る'),'goods','','btn secondary',!S.state?.reward_eligible);
  if(!S.state?.reward_eligible)actions+=`<p class="tiny muted" style="text-align:center;margin-bottom:0">${t('서로 다른 음식 5개 기록 → 밥상 이미지 공유 → 굿즈 수령 안내','Record five foods → share the table image → unlock pickup','记录五道美食 → 分享食桌图片 → 解锁领取说明','料理5品を記録 → 食卓画像を共有 → 受取案内へ')}</p>`;
  body+=`<section class="settings" aria-label="${t('밥상 공유와 보상','Share your table and collect a reward','分享食桌与领取奖励','食卓を共有して特典を受け取る')}">${actions}</section>`;
  return [body,''];

}
function merchantResult(){
  if(!S.merchantSearched)return '';
  const verified=S.merchants.map((m,i)=>`<button type="button" class="merchant-option" data-action="merchant" data-value="${i}"><b>${esc(m.name)}</b><small>${esc(m.address)}</small><small>${t('운영팀 확인 · 참여 소상공인','Operator-verified participating small business','运营团队已核实的参与小商户','運営確認済みの参加小規模店')}</small></button>`).join('');
  const listed=(S.merchantCandidates||[]).filter(c=>!S.merchants.some(m=>m.name===c.name&&m.address===c.address)).map(c=>`<button type="button" class="merchant-option" data-action="merchant-candidate" data-value="${esc(c.candidate_id)}"><b>${esc(c.name)}</b><small>${esc(c.address)}</small><small>${t('선택 가능 · 공공데이터 등록 매장','Select restaurant · public listing','可选择 · 公共数据登记店铺','選択可能・公的データ登録店')}</small></button>`).join('');
  const marketResults=(S.merchantMarkets||[]).map(m=>`<button type="button" class="merchant-option market-option" data-action="merchant-market" data-value="${esc(m.market_code)}"><b>${esc(m.name)}</b><small>${esc(m.address)}</small><small>${t('시장 선택 · 안에서 먹은 가게도 기록할 수 있어요','Select market · add a shop or stall inside','选择市场 · 也可记录市场内店铺','市場を選択・中のお店や屋台も記録できます')}</small></button>`).join('');
  return verified+marketResults+listed+(!verified&&!marketResults&&!listed?`<p class="small muted">${t('검색 결과가 없어요. 입력한 가게명으로 바로 기록할 수 있어요.','No matches. You can record the restaurant name you entered.','没有搜索结果，可直接使用填写的店名记录。','該当する店がありません。入力した店名のまま記録できます。')}</p>`:'');
}
function setRating(value){
  if(!S.draft)return;
  S.draft.rating=Number(value);const input=$('rating');
  if(input){input.value=value;input.setAttribute('aria-valuetext',Number(value).toFixed(1)+' / 5');RatingControl.paint(input.closest('.rating-control'),value);}
  if($('rating-value'))$('rating-value').textContent=Number(value).toFixed(1)+' / 5';
  const save=document.querySelector('[data-action="save-record"]');if(save)save.disabled=!readyDraft();
}
function readyDraft(){const d=S.draft;return !!(d&&(d.file||S.state?.records.find(r=>r.slot===S.slot)?.image_url)&&d.consent&&d.store_name.trim()&&d.rating>=.5&&(d.food_id!=='sanseong-makgeolli'||(S.answers.adult&&S.state?.profile?.age_band!=='14_18'))&&(!d.food_id.startsWith('custom-')||d.custom_name.trim()));}
function proofPage(){
  const d=S.draft,f=food(d?.food_id);if(!f)return['',''];
  const old=S.state?.records.find(r=>r.slot===S.slot),locked=!!S.state?.submission;
  if(locked)return [`<h2>${esc(title(d.food_id))}</h2><div class="warning">${t('집계 제출을 시작한 식탁은 변경할 수 없어요. 실패한 제출은 다시 시도해주세요.','This table is locked for submission. Retry if counting was not confirmed.')}</div>`,button(t('내 식탁으로','My table'),'table')];
  const custom=d.food_id.startsWith('custom-');
  let body=`<h2>${esc(custom?t('직접 입력 음식','Custom food','自选美食','自分で追加した料理'):tr(f.name))}</h2>`;
  if(custom)body+=`<label class="field" for="custom-name">${t('먹은 음식 이름 · 필수','Food name · required','美食名称 · 必填','食べた料理名・必須')}</label><input id="custom-name" data-draft="custom_name" maxlength="80" value="${esc(d.custom_name)}" placeholder="${t('예: 떡볶이, 해물칼국수','e.g. tteokbokki or seafood noodles','例如：辣炒年糕、海鲜刀切面','例：トッポッキ、海鮮カルグクス')}">`;
  body+=DietInfo.panel(f,t,esc,true);
  body+=`<div class="up">${d.preview||old?.image_url?`<img class="upload-preview" src="${esc(d.preview||old.image_url)}" alt="${t('이 기기의 사진','Photo on this device')}">`:`📷 ${t('사진을 올려주세요','Add a photo')}`}</div><input id="camera-input" type="file" accept="image/*" capture="environment" hidden><input id="album-input" type="file" accept="image/*" hidden><div class="two">${button(t('사진 찍기','Take a photo'),'camera','','')}${button(t('앨범에서 선택','Choose a photo'),'album','','')}</div>${button(t('기기에 사진 저장','Save photo to device'),'save-device','','text-link',!d.file&&!old?.image_url)}<p class="tiny muted">${t('사진은 이 브라우저에만 보관됩니다. 갤러리 자동 저장이 아니며, 브라우저 데이터를 지우면 사라질 수 있어요. 위 버튼으로 별도 저장할 수 있어요.','Photos stay only in this browser, not automatically in your gallery. Clearing browser data may remove them. Use the button above to download a copy.')}</p>`;
  body+=`<section class="rating-section"><label class="field" for="rating">${t('이 음식은 어땠나요?','How was this food?','这道美食怎么样？','この料理はいかがでしたか？')}</label><div class="rating-control"><span class="rating-stars" id="rating-stars" aria-hidden="true">${RatingControl.stars(d.rating)}</span><input id="rating" type="range" min="0" max="5" step="0.5" value="${d.rating||0}" aria-label="${t('별점','Food rating','美食评分','料理の評価')}" aria-valuetext="${d.rating||0} / 5"></div><output id="rating-value" for="rating">${d.rating?d.rating.toFixed(1)+' / 5':t('별점을 선택해주세요','Choose a rating','请选择评分','評価を選んでください')}</output><p class="tiny muted">${t('별 위에서 좌우로 밀어주세요. 0.5점씩, 5점 만점이에요.','Slide across the stars. Half-star steps, out of five.','在星星上左右滑动，每次半星，满分5分。','星の上を左右にスライド。0.5刻み、5点満点です。')}</p></section>`;
  body+=`<label class="field" for="store-name">${t('먹은 가게 · 필수','Restaurant name · required','店名 · 必填','食べた店名・必須')}</label><input id="store-name" data-draft="store_name" maxlength="120" value="${esc(d.store_name)}" placeholder="${t('가게명·시장명을 검색하거나 직접 입력','Search a restaurant or market, or type a name','搜索店名或市场名，或直接填写','店名・市場名を検索、または直接入力')}">${button(t('매장 검색','Search restaurants','搜索店铺','お店を検索'),'search-merchant','','btn secondary')}<p class="tiny muted">${t('검색 결과에서 매장을 선택하세요. 없으면 가게명만 입력해도 기록을 완료할 수 있어요.','Choose a search result, or just enter a name to finish your record.','可以选择搜索结果；找不到时，填写店名也可完成记录。','検索結果から選択できます。見つからなければ店名の入力だけで記録できます。')}</p><div>${merchantResult()}</div>`;
  if(d.merchant)body+=`<div class="success"><b>${esc(d.merchant.name)}</b><br>${esc(d.merchant.address||'')}<br>${d.merchant.small_business_status==='verified'?t('운영팀이 확인한 참여 매장이에요.','Operator-verified participating restaurant.','运营团队已核实的参与店铺。','運営確認済みの参加店です。'):t('선택 완료 · 소상공인 여부는 아직 확인되지 않았어요.','Selected · small-business status has not been verified.','已选择 · 小商户资格尚未核实。','選択済み・小規模事業者の資格は未確認です。')}</div>`;
  else if(d.store_name.trim())body+=`<p class="small muted">${t('목록에 없어도 이 가게명으로 저장됩니다. 소상공인 여부는 미확인으로 기록해요.','This name can be saved without a listing. Small-business status will remain unverified.','不在列表中也可保存该店名，小商户资格将标为未核实。','一覧にない店名でも保存できます。小規模店の資格は未確認として記録します。')}</p>`;
  if(d.market_code)body+=`<label class="field" for="market-stall">${t('시장 안 가게명·노점번호 · 선택','Shop name or stall number · optional','市场内店名或摊位号 · 选填','市場内の店名・屋台番号・任意')}</label><input id="market-stall" data-draft="market_stall" maxlength="80" value="${esc(d.market_stall||'')}" placeholder="${t('예: 부산분식, 12번 노점','e.g. Busan snacks, stall 12','例如：釜山小吃、12号摊位','例：釜山軽食、12番屋台')}"><p class="tiny muted">${t('모르면 비워도 돼요. 선택한 시장에서 먹은 기록으로 남겨요.','You may leave this blank. The visit will still be recorded under this market.','不知道时可留空，仍会记录在所选市场下。','不明なら空欄でも大丈夫です。選んだ市場での記録として保存します。')}</p>`;
  if(d.food_id==='sanseong-makgeolli')body+=`<label class="check"><input type="checkbox" data-bind="adult" ${checked(S.answers.adult)}>${t('법정 음주 가능 연령에 해당하는 성인입니다.','I am of legal drinking age.')}</label>`;
  body+=`<div class="row"><div><label class="field" for="purchase-date">${t('먹은 날짜 · 선택','Visit date · optional')}</label><input id="purchase-date" type="date" data-draft="purchase_date" value="${esc(d.purchase_date)}"></div><div><label class="field" for="amount">${t('금액 · 원 · 선택','Amount · KRW · optional')}</label><input id="amount" inputmode="numeric" type="number" min="0" max="10000000" data-draft="amount_krw" value="${esc(d.amount_krw)}"></div></div><label class="check"><input id="record-consent" type="checkbox" data-draft="consent" ${checked(d.consent)}>${t('사진과 방문 정보는 이 기기에 보관해요. 동의한 정보는 보상받기를 누를 때만 전송합니다.','Photos and visits stay on this device. Consented data is sent only when collecting the reward.','照片与到店信息保存在设备中，仅在点击领取奖励时发送同意提供的信息。','写真と訪問情報は端末に保存。特典を受け取る時だけ同意した情報を送ります。')}</label>`;
  if(old)body+=button(t('이 자리 기록 삭제','Delete this record'),'delete-record',String(S.slot),'text-link danger');
  return [body,button(t('밥상에 올리기','Add to my table'),'save-record','','btn',!readyDraft())];
}
function sharingPage(){
  if(S.state?.completed!==5)return [`<h2>${t('먼저 다섯 가지 맛을 모아주세요','First, collect five tastes','请先集齐五种美食','まず5つの味を集めましょう')}</h2>`,button(t('내 식탁으로','My table'),'table')];
  const image=S.tableImage,valid=image&&image.key===DeviceTable.tableKey(S.state),native=valid&&TableImage.canShare(image.file)&&!S.nativeShareFailed;
  let body=`<h2>${t('부산의 맛을 나누는 한 상','A Busan table to share','分享釜山美味的一桌','釜山の味を分かち合う食卓')}</h2><p class="m">${t('이 맛을 함께 먹고 싶은 사람이 있나요?<br>나만의 밥상으로 부산에서 느낀 정을 나눠요.','Who would you like to share this meal with?<br>Send a little of the warmth you found in Busan.','想和谁一起吃这顿饭呢？<br>用自己的食桌，分享在釜山感受到的温暖。','この味を一緒に楽しみたい人はいますか？<br>釜山で感じた温かさを、あなたの食卓で届けましょう。')}</p><label class="field" for="image-mode">${t('밥상 이미지에 담을 것','What goes in the image','图片内容','画像に使うもの')}</label><select id="image-mode"><option value="illustrations" ${S.imageMode==='illustrations'?'selected':''}>${t('부산 음식 그림','Busan food illustrations','釜山美食插画','釜山料理のイラスト')}</option><option value="photos" ${S.imageMode==='photos'?'selected':''}>${t('내 음식 사진 · 없는 곳은 그림','My food photos · drawings if missing','我的美食照片 · 缺少时用插画','自分の料理写真・ない場合はイラスト')}</option></select>`;
  if(S.imageMode==='photos')body+=`<label class="check"><input id="photo-share-consent" type="checkbox" ${checked(S.photoShareConsent)}>${t('내 사진이 공유 이미지에 포함되는 것을 확인했어요. 얼굴·영수증·개인정보가 없는 음식 사진을 사용해요.','I understand my photos will be included. I am using food photos without faces, receipts or personal information.','我了解自己的照片将出现在分享图片中，使用不含人脸、收据及个人信息的美食照片。','自分の写真が共有画像に含まれることを確認しました。顔・レシート・個人情報のない料理写真を使います。')}</label>`;
  body+=`<p class="tiny muted">${t('이미지는 이 기기에서 만들어요. 원본 사진은 서버나 구글 시트로 업로드하지 않으며, 선택한 이미지의 외부 공유만 직접 허용해요.','The image is made on this device. Original photos are not uploaded to our server or Google Sheet. You choose whether to share the composed image externally.','图片在本设备生成，原始照片不会上传到服务器或 Google 表格，由你决定是否对外分享合成图片。','画像はこの端末で生成します。元の写真はサーバーやGoogleシートにアップロードせず、合成画像の外部共有は自分で選びます。')}</p>`;
  if(valid)body+=`<figure class="table-image-preview"><img src="${esc(image.url)}" width="1080" height="1440" alt="${t('다섯 음식이 담긴 공유용 부산 밥상','Your shareable Busan table with five foods','包含五道美食的釜山食桌分享图片','料理5品を盛り付けた共有用の釜山の食卓')}"><figcaption class="tiny muted">PNG · 1080 × 1440</figcaption></figure>`;
  else body+=`<div class="callout small" role="status">${S.imageError?esc(S.imageError):t('밥상 이미지를 준비하고 있어요.','Preparing your table image…','正在生成食桌图片…','食卓画像を準備しています…')}</div>`;
  let actions='';
  if(!valid)actions+=button(t('이미지 만들기','Create image','生成图片','画像を作成'),'prepare-image','','btn',S.imageMode==='photos'&&!S.photoShareConsent);
  if(valid){
    actions+=button(t('밥상 이미지 다운로드','Download table image','下载食桌图片','食卓画像をダウンロード'),'download-image','','btn secondary');
    if(native)actions+=button(t('카카오톡·SNS로 공유','Share to KakaoTalk / SNS','分享到 KakaoTalk、社交平台','カカオトーク・SNSで共有'),'native-share','','btn',S.nativePending);
    body+=`<p class="small muted">${native?t('공유창에서 설치된 카카오톡·SNS 앱을 고르세요. 선택 가능한 앱은 휴대폰과 브라우저에 따라 달라요.','Choose an installed app in your phone’s share sheet. Available apps depend on your device and browser.','请在手机分享菜单中选择已安装的应用，可选应用因设备和浏览器而异。','端末の共有メニューでインストール済みのアプリを選びます。選べるアプリは端末・ブラウザによって異なります。'):t('이 브라우저는 이미지 직접 공유를 지원하지 않아요. 이미지를 다운로드한 뒤 카카오톡·SNS 앱에서 직접 보내주세요.','This browser cannot share image files directly. Download the image, then send it from KakaoTalk or your SNS app.','此浏览器不支持直接分享图片文件，请下载后在 KakaoTalk 或社交应用中发送。','このブラウザは画像ファイルの直接共有に対応していません。画像を保存してカカオトーク・SNSから送ってください。')}</p>`;
    if(S.downloaded&&!S.state?.shared){body+=`<label class="check"><input id="manual-share-done" type="checkbox" ${checked(S.manualShareDone)}>${t('다운로드한 밥상 이미지를 카카오톡이나 SNS에서 직접 공유했어요.','I shared the downloaded table image in KakaoTalk or an SNS app.','我已在 KakaoTalk 或社交应用中分享下载的食桌图片。','保存した食卓画像をカカオトークやSNSで共有しました。')}</label><p class="tiny muted">${t('직접 공유는 본인 확인으로 처리되며, 게시 여부를 자동 확인하지 않아요.','Manual sharing uses your confirmation; we cannot verify an external post.','手动分享根据你的确认记录，无法自动验证外部发布。','手動共有は自己申告です。外部への投稿は自動確認できません。')}</p>`;actions+=button(t('직접 공유 완료 확인','Confirm manual sharing','确认手动分享完成','手動共有の完了を確認'),'confirm-manual-share','','btn secondary',!S.manualShareDone);}
  }
  if(S.state?.shared){body+=`<div class="success">${t('맛을 나눠주셔서 고마워요. 굿즈 수령 안내가 열렸어요!','Thank you for sharing a taste of Busan. Pickup is unlocked!','感谢分享釜山美味，周边领取说明已解锁！','釜山の味を分かち合ってくれてありがとう。受取案内が開きました！')}</div>`;actions+=button(t('굿즈 수령 장소 보기','View pickup locations','查看领取地点','受取場所を見る'),'goods');}
  return [body,actions+link(t('내 식탁으로','My table'),'table')];
}
async function prepareTableImage(){
  if(S.state?.completed!==5)throw Error('FIVE_FOODS_REQUIRED');
  if(S.imageMode==='photos'&&!S.photoShareConsent)throw Error('PHOTO_SHARE_CONSENT');
  if(S.tableImage)URL.revokeObjectURL(S.tableImage.url);S.tableImage=null;S.downloaded=false;S.manualShareDone=false;S.nativeShareFailed=false;S.imageError='';
  const key=DeviceTable.tableKey(S.state),job=++S.imageJob,mode=S.imageMode,lang=S.lang;render();
  try{const result=await TableImage.create({records:S.state.records,foods:S.foods,lang,message:S.shareMessage,mode,labels:{title:t('나의 부산 한 상','My Busan Table','我的釜山一桌','私の釜山の食卓'),tagline:t('부산의 맛과 정을 나눠요.','A taste of Busan, shared with you.','分享釜山的美味与情。','釜山の味と情を分かち合おう。')}});if(job!==S.imageJob){URL.revokeObjectURL(result.url);return;}if(mode==='photos'&&!S.photoShareConsent){URL.revokeObjectURL(result.url);throw Error('PHOTO_SHARE_CONSENT');}if(key!==DeviceTable.tableKey(await api('/api/state'))){URL.revokeObjectURL(result.url);throw Error('TABLE_CHANGED');}S.tableImage={...result,key};}
  catch(error){if(job!==S.imageJob)return;S.imageError=errorText(error);throw error;}finally{if(job===S.imageJob)render();}
}
function rewardDesignPreview(){
  const records=S.state?.records||[];
  return `<div class="reward-design"><b>${t('부산 음식 아크릴 자석 + 미니 밥상 세트','Busan food acrylic magnets + a mini table','釜山美食亚克力磁贴＋迷你食桌套装','釜山料理のアクリルマグネット＋ミニ食卓セット')}</b><div class="magnet-preview">${records.map(r=>{const f=food(r.food_id);return f?`<div class="magnet-item">${foodImage(f,'food-image',true)}<span>${esc(tr(f.name))}</span></div>`:'';}).join('')}</div><p class="tiny muted">${t('여행에서 먹은 맛을 기념해요. 음식 그림은 굿즈 디자인 예시입니다.','Keep a memory of the foods you tried. Illustrations show the proposed magnet designs.','把旅途中吃过的美味留下来，插画为周边设计示意。','旅で食べた味を思い出に。イラストはグッズのデザイン例です。')}</p></div>`;
}
function goodsPage(){
  if(!S.state?.reward_eligible)return [`<h2>${t('굿즈 수령 안내','Reward pickup','周边领取说明','グッズ受取案内')}</h2><div class="callout">${t('음식 다섯 가지를 기록하고 밥상 이미지를 공유하면 수령 안내가 열려요.','Record five foods and share the table image to unlock pickup.','记录五道美食并分享食桌图片后即可解锁。','料理5品を記録し、食卓画像を共有すると案内が開きます。')}</div>`,button(t('내 식탁으로','My table'),'table')];
  const claim=S.state.claim;
  let body=`<h2>${t('맛을 나눈 뒤, 부산을 간직해요','A little Busan to take home','分享美味，留住釜山','味を分かち合い、釜山を持ち帰ろう')}</h2>${rewardDesignPreview()}<div class="warning small">${t('프로토타입 보상 수령 시연입니다. 실제 물품 신청·수령은 진행되지 않아요.','Prototype reward collection demo. No real goods request or pickup is processed.','这是奖励领取原型演示，不处理实际物品申请或领取。','特典受取のプロトタイプです。実際の物品申込・受取は行いません。')}</div>`;
  if(S.pickups)body+=PickupMap.html(S.pickups,S.lang);else body+=`<div class="callout small">${S.pickupError?t('장소 정보를 불러오지 못했어요. 잠시 후 다시 시도해주세요.','Could not load locations. Please try again.','未能加载地点，请重试。','場所を読み込めません。再度お試しください。'):t('수령 장소 지도를 준비하고 있어요.','Loading pickup locations…','正在加载领取地点…','受取場所を読み込んでいます…')}${S.pickupError?button(t('다시 불러오기','Reload locations','重新加载','再読み込み'),'load-pickups','','text-link'):''}</div>`;
  if(claim)body+=`<p class="receipt-code">${esc(claim.code)}</p><p class="small">${t('집계·시연 완료 · 실제 수령번호가 아닙니다.','Counted and demo complete · this is not a real collection code.','统计及演示完成 · 不是实际领取编号。','集計・デモ完了・実際の受取番号ではありません。')}</p>`;
  else body+=`<p class="small muted">${t('보상받기를 누르면 동의한 국적·성별·연령대와 음식·매장·별점을 구글 시트에 저장해요. 사진은 보내지 않아요.','Collecting your reward saves your consented country, gender, age band, foods, stores and ratings to Google Sheets. Photos are not sent.','点击领取奖励，将把同意提供的国籍、性别、年龄段及美食、店铺、评分保存到 Google 表格，不发送照片。','特典を受け取ると、同意した国籍・性別・年代と料理・店・評価をGoogleシートに保存します。写真は送りません。')}</p>`;
  return [body,(claim?'':button(t('보상받기 · 시연','Collect reward · demo','领取奖励 · 演示','特典を受け取る・デモ'),'submit-reward'))+link(t('내 식탁으로','My table'),'table')];
}
async function loadPickupLocations(){try{S.pickups=await api('/api/pickups');S.pickupError=false;}catch{S.pickupError=true;}if(S.screen==='goods')render();}
function shopSearchResults(){
  const r=shopLookup.snapshot();
  if(r.status==='idle')return `<p class="small muted">${t('가게명·주소·시장명을 두 글자 이상 입력하세요.','Enter at least two characters of a restaurant, address or market.','请输入至少两个字符的店名、地址或市场名。','店名・住所・市場名を2文字以上入力してください。')}</p>`;
  if(['waiting','loading'].includes(r.status))return `<p class="small muted" role="status">${t('가게와 전통시장을 찾고 있어요…','Searching restaurants and traditional markets…','正在查找店铺与传统市场…','お店と伝統市場を検索しています…')}</p>`;
  if(r.status==='error')return `<p class="small muted" role="alert">${t('검색에 연결하지 못했어요. 검색 버튼으로 다시 시도해주세요.','Could not connect to search. Use the search button to try again.','未能连接搜索，请点击搜索按钮重试。','検索に接続できません。検索ボタンで再度お試しください。')}</p>`;
  if(r.status==='empty')return `<p class="small muted">${t('검색 결과가 없어요. 내 한 상에서는 가게명을 직접 입력해 기록할 수 있어요.','No matches. You can still enter the restaurant name directly in My table.','没有搜索结果，仍可在我的食桌中直接填写店名记录。','該当する店がありません。私の食卓では店名を直接入力して記録できます。')}</p>`;
  const card=(m,label)=>`<article class="shop-result"><b>${esc(m.name)}</b><small>${esc(m.address)}</small><span class="shop-status">${label}</span>${m.market_code?`<small>${t('시장 코드','Market code','市场代码','市場コード')}: ${esc(m.market_code)}</small>`:''}</article>`;
  return `<p class="small shop-count">${t('검색 결과','Matches','搜索结果','検索結果')} ${r.items.length+r.candidates.length+r.markets.length}</p>${r.items.map(m=>card(m,t('운영팀 확인 · 참여 소상공인','Operator-verified participating small business','运营团队已核实的参与小商户','運営確認済みの参加小規模店'))).join('')}${r.markets.map(m=>card(m,t('전통시장 · 개별 점포 자격은 별도 확인','Traditional market · individual shops need separate verification','传统市场 · 各店资格需另行确认','伝統市場・個別店の資格は別途確認'))).join('')}${r.candidates.map(m=>card(m,t('공공데이터 등록 · 소상공인 자격 미확인','Public listing · small-business status unverified','公共数据登记 · 小商户资格未核实','公的データ登録・小規模店の資格は未確認'))).join('')}<p class="tiny muted">${t('등록 정보만으로 소상공인 자격이나 현재 영업을 보장하지 않아요.','A listing alone does not confirm small-business eligibility or current opening status.','登记信息本身不保证小商户资格或当前营业状态。','登録情報だけでは小規模店の資格や現在の営業を保証しません。')}</p>`;
}
function paintShopResults(){const root=$('shop-results');if(root){root.innerHTML=shopSearchResults();root.setAttribute('aria-busy',String(['waiting','loading'].includes(shopLookup.snapshot().status)));}}
function shopCheckPanel(){
 return `<section class="callout shop-search"><b>${t('방문 전 가게 확인','Check a restaurant before visiting','到店前查询店铺','訪問前にお店を確認')}</b><label class="field" for="shop-query">${t('가게명 또는 주소','Restaurant name or address','店名或地址','店名または住所')}</label><input id="shop-query" type="search" data-bind="shop-query" value="${esc(S.shopQuery)}" maxlength="100" aria-controls="shop-results" autocomplete="off" placeholder="${t('예: 부평깡통시장, 중앙대로','e.g. Bupyeong market, 중앙대로','例如：富平罐头市场、중앙대로','例：富平市場、중앙대로')}">${button(t('가게·시장 검색','Search restaurants / markets','搜索店铺、市场','お店・市場を検索'),'check-shop','','text-link')}<div id="shop-results" aria-live="polite" aria-busy="${['waiting','loading'].includes(shopLookup.snapshot().status)}">${shopSearchResults()}</div></section>`;
}
function projectStory(){
 return `<details class="project-story"><summary>${t('마따부산을 만든 이유','Why we made Mattabusan','为什么制作马따釜山','マッタ釜山を作った理由')}</summary><p>${t('부산에 사는 우리도 음식 고르기가 어려웠어요. 그래서 낯선 여행자의 취향과 식사 조건부터 살피기로 했습니다.','Even living in Busan, we found choosing food difficult. We decided to start with a visitor’s tastes and dietary needs.','即使住在釜山，我们也常为吃什么而烦恼。因此，我们决定先了解旅客的口味与饮食需求。','釜山に住む私たちも、料理選びに迷いました。だから旅行者の好みや食事条件から考えました。')}</p><p>${t('부산 음식에는 피란과 노동, 항구와 마을의 이야기가 담겨 있어요. 음식의 배경을 알고 스스로 골라보세요.','Busan’s foods carry stories of wartime journeys, work, its port and its villages. Learn a little, then choose for yourself.','釜山美食记录着避难、劳动、港口与村庄的故事。了解一点背景，再自己选择。','釜山の料理には、避難や労働、港や村の物語があります。背景を知って、自分で選んでください。')}</p><p>${t('맛있는 음식을 먹을 때 떠오르는 사람이 있나요? 부산에서 느낀 따뜻함을 나만의 밥상으로 나누는 일에, 한국의 정이라는 의미를 담았습니다.','Does a good meal make you think of someone? Sharing that warmth through your table is our way of expressing jeong.','吃到美味时，会想起某个人吗？把温暖装进自己的食桌并分享，是我们理解的韩国之“情”。','おいしい料理を食べて、誰かを思い浮かべることはありませんか。その温かさを食卓で分かち合うことに、韓国の情を込めました。')}</p></details>`;
}
function guidePage(){
 const steps=[
 [t('취향부터 알아봐요','Start with your tastes','先了解口味','好みから始める'),t('매운맛과 식사 조건을 살펴 첫 음식을 추천해요. 재료는 가게에서 다시 확인하세요.','Find a first food based on your tastes and needs. Check ingredients with the restaurant.','按口味与饮食需求推荐第一道美食，食材请再向店家确认。','好みや食事条件から最初の料理を探します。材料はお店に確認してください。')],
 [t('음식에 담긴 부산을 읽어요','Read a little Busan history','读懂美食里的釜山','料理の中の釜山を知る'),t('맛 사전에서 12가지 음식의 역사와 주의사항을 짧게 살펴보세요.','The food guide offers short local stories and ingredient notes for 12 foods.','美食指南简要介绍12种美食的地方故事及食材注意事项。','料理ガイドで12品の地域の物語と材料の注意を短く紹介します。')],
 [t('내 한 상을 채워요','Fill your own table','填满自己的食桌','自分の食卓を作る'),t('자유롭게 먹은 음식 5개에 사진과 별점을 남겨요. 가게는 검색하거나 직접 입력할 수 있어요.','Record photos and ratings for five foods you choose. Search for a restaurant or enter its name.','自由选择五道美食，记录照片与评分，可搜索或直接填写店名。','自由に選んだ5品に写真と評価を残します。店名は検索・直接入力できます。')],
 [t('생각나는 사람과 나눠요','Share with someone you miss','分享给想念的人','大切な人と分かち合う'),t('가족, 친구, 연인에게 밥상 이미지를 보내요. 함께 먹고 싶은 마음을 나누는 순간입니다.','Send the table image to family, a friend or a partner. Share the wish to enjoy a meal together.','把食桌图片发给家人、朋友或伴侣，分享想一起吃饭的心意。','家族や友だち、恋人へ食卓画像を届けます。一緒に食べたい気持ちを分かち合う時間です。')],
 [t('여행의 맛을 간직해요','Keep a taste of your trip','留住旅行的美味','旅の味を思い出に'),t('공유 후 아크릴 음식 자석과 밥상 세트를 안내해요. 보상받기를 누를 때 동의한 정보만 집계합니다.','After sharing, see the food magnets and mini table set. Consented information is counted when you collect the reward.','分享后查看美食磁贴与迷你食桌套装，点击领取奖励时才统计同意提供的信息。','共有後に料理マグネットとミニ食卓セットを案内。特典を受け取る時に、同意した情報だけを集計します。')]
 ];
 return [`<h2 class="page-title">${t('한 상 이용 가이드','A guide to your table','食桌使用指南','食卓の使い方ガイド')}</h2>${shopCheckPanel()}${projectStory()}${steps.map(([heading,text])=>`<div class="guide-step"><b>${heading}</b>${text}</div>`).join('')}<p class="small muted">${t('사진은 이 브라우저에 보관돼요. 기기를 바꾸거나 브라우저 데이터를 지우면 복원할 수 없어요.','Photos stay in this browser. Changing devices or clearing browser data will remove access.','照片保存在此浏览器中，更换设备或清除浏览器数据后无法恢复。','写真はこのブラウザに保存します。端末変更やブラウザデータ削除後は復元できません。')}</p><div class="settings">${button(t('기본 정보·동의 확인','Review profile and consent','查看基本信息与同意','基本情報と同意を確認'),'edit-profile','','text-link')}<p class="small muted">${t('집계한 정보의 삭제는 제출번호와 함께 운영팀에 문의해주세요.','For deletion of counted information, contact the team with your submission ID.','如需删除已统计的信息，请将提交编号告知运营团队。','集計情報の削除は、送信番号を添えて運営チームにお問い合わせください。')} ${esc(S.config?.privacy?.contact||'')}</p>${button(t('내 기록 전체 삭제','Delete all my data'),'delete-me','','text-link danger')}</div>`,button(t('내 식탁으로','My table'),'table')];
}
function sharedPage(){
  if(!S.share)return [`<h2>${t('공유된 식탁을 찾지 못했어요','Shared table not found')}</h2><p class="small">${t('링크 내용이 손상되었거나 지원하지 않는 형식이에요.','The link may be damaged or unsupported.')}</p>`,button(t('나의 식탁 시작','Start my own table'),'my-start')];
  return [`<h2>${t('친구가 나눈 부산의 맛','A taste of Busan, shared')}</h2>${emptyPlate(S.share.foods,false,false)}<div class="card">${esc(S.share.message||t('내가 고른 부산의 맛을 나눠요.','A few tastes of Busan I would like to share.'))}</div><div class="food-grid">${S.share.foods.map(r=>{const f=food(r.food_id);return f?`<button class="food-card" data-action="detail" data-value="${f.id}">${picture(f,'food-art')}<b>${esc(tr(f.name))}</b></button>`:'';}).join('')}</div>`,button(t('나도 부산 한 상 차리기','Start my own Busan table'),'my-start')];
}
const countryCodes=['KR','CN','JP','TW','HK','US','CA','GB','DE','FR','ES','IT','AU','NZ','VN','TH','PH','ID','MY','SG','IN','NP','PK','BD','LK','SA','AE','TR','RU','UA','BR','MX','AR','CL','ZA','EG','NG','KE','MA'];
function profilePage(){
 const d=S.profileDraft||{},privacy=S.config.privacy;
 let names;try{names=new Intl.DisplayNames([S.lang],{type:'region'});}catch{names={of:x=>x};}
 const option=(v,label)=>`<option value="${v}">${esc(label)}</option>`;
 let body=`<h2 class="page-title">${t('부산의 맛을 만나기 전에','Before your first taste','品尝釜山之前','釜山の味に出会う前に')}</h2><p class="m">${t('어떤 여행자가 어떤 맛을 좋아하는지 알아보고 싶어요.','Help us learn which visitors enjoy which tastes.','帮助我们了解不同游客喜欢的味道。','どんな旅行者がどんな味を好むか教えてください。')}</p><label class="field" for="profile-country">${t('국적 · 국가/지역','Nationality · country/region','国籍 · 国家或地区','国籍・国や地域')}</label><select id="profile-country" data-profile="country">${option('',t('선택해주세요','Please choose','请选择','選んでください'))}${countryCodes.map(c=>`<option value="${c}" ${d.country===c?'selected':''}>${esc(names.of(c))}</option>`).join('')}<option value="OTHER" ${d.country==='OTHER'?'selected':''}>${t('직접 입력','Type here')}</option></select>`;
 if(d.country==='OTHER')body+=`<label class="field" for="profile-country-other">${t('국적 직접 입력','Enter your nationality','手动填写国籍','国籍を入力')}</label><input id="profile-country-other" data-profile="country_other" maxlength="70" value="${esc(d.country_other||'')}">`;
 body+=`<label class="field" for="profile-gender">${t('성별','Gender','性别','性別')}</label><select id="profile-gender" data-profile="gender">${option('',t('선택해주세요','Please choose','请选择','選んでください'))}${[['female',t('여성','Woman','女性','女性')],['male',t('남성','Man','男性','男性')],['non_binary',t('논바이너리 · 제3의 성별','Non-binary / third gender','非二元性别 / 第三性别','ノンバイナリー・第三の性別')],['other',t('그 밖의 성별','Another gender','其他性别','その他の性別')],['prefer_not',t('응답하지 않음','Prefer not to say','不愿回答','回答しない')]].map(([v,label])=>`<option value="${v}" ${d.gender===v?'selected':''}>${label}</option>`).join('')}</select>`;
 body+=`<label class="field" for="profile-age">${t('연령대 · 만 나이 기준','Age band · age in years','年龄段 · 周岁','年代・満年齢')}</label><select id="profile-age" data-profile="age_band">${option('',t('선택해주세요','Please choose','请选择','選んでください'))}${[['under14',t('14세 미만','Under 14','未满14岁','14歳未満')],['14_18','14–18'],['19_24','19–24'],['25_34','25–34'],['35_44','35–44'],['45_54','45–54'],['55_64','55–64'],['65_plus','65+'],['prefer_not',t('응답하지 않음','Prefer not to say','不愿回答','回答しない')]].map(([v,label])=>`<option value="${v}" ${d.age_band===v?'selected':''}>${label}</option>`).join('')}</select>`;
 body+=`<section class="privacy-notice card"><h3>${t('개인정보 수집·이용 안내','Personal data notice','个人信息收集与使用说明','個人情報の収集・利用について')}</h3><p>${t('운영팀','Operator','运营团队','運営者')}: ${esc(privacy.operator)}<br>${t('문의','Contact','联系方式','連絡先')}: <a href="mailto:${esc(privacy.contact)}">${esc(privacy.contact)}</a></p><p>${t('목적: 부산 음식 취향과 지역 소상공인 방문 경험 분석.','Purpose: analyse Busan food preferences and visits to local small businesses.','目的：分析釜山美食偏好与当地小商户到访体验。','目的：釜山の食の好みと地域の小規模店への訪問体験の分析。')}</p><p>${t('항목: 국적, 성별, 연령대, 언어, 음식명, 매장 ID·이름, 별점, 제출번호·시각, 동의 버전·시각. 사진·이메일·이름·정확한 생년월일은 수집하지 않습니다.','Items: nationality, gender, age band, language, food, store ID/name, rating, submission ID/time and consent version/time. No photos, email, name or exact birth date.','项目：国籍、性别、年龄段、语言、美食名称、店铺编号和名称、评分、提交编号和时间及同意版本和时间。不收集照片、邮箱、姓名或完整出生日期。','項目：国籍・性別・年代・言語・料理名・店舗IDと店名・評価・送信番号と時刻・同意の版と時刻。写真・メール・氏名・正確な生年月日は収集しません。')}</p><p>${t('보관 기간 표시','Retention label','保管期限标示','保管期間の表示')}: ${esc(privacy.retention_label)} (${t('프로토타입','Prototype','原型','プロトタイプ')})<br>${t('실제 테스트 보관:','Actual test retention:','实际测试保管期限：','実際のテスト保管期間：')} ${privacy.retention_days} ${t('일. 이후 개인정보·자유입력 원문을 지우고 음식·별점 통계만 남깁니다.','days. Personal and free-text fields are then removed; food/rating statistics remain.','天。之后删除个人信息和自由输入原文，仅保留美食和评分统计。','日。その後、個人情報・自由入力の原文を削除し、料理・評価の統計を残します。')}</p><p>${t('동의를 거부해도 사전·추천·기기 내 기록은 이용할 수 있습니다. 연구 데이터 제출에는 동의가 필요합니다. 14세 미만은 개인정보를 제출하지 않고 둘러보기를 이용해주세요.','You may refuse and still use the guide, recommendations and local records. Research submission requires consent. Visitors under 14 should browse without submitting personal data.','不同意仍可使用指南、推荐和本地记录；提交研究数据需要同意。未满14岁者请使用不提交个人信息的浏览模式。','同意しなくてもガイド・おすすめ・端末内記録を利用できます。研究データの送信には同意が必要です。14歳未満の方は個人情報を送らず閲覧してください。')}</p></section><label class="check"><input type="checkbox" id="profile-consent" data-profile="consent" ${checked(d.consent)}>${t('위 개인정보 수집·이용에 동의합니다.','I agree to the collection and use described above.','我同意以上个人信息收集与使用说明。','上記の個人情報の収集・利用に同意します。')}</label>`;
 return [body,button(t('동의하고 계속하기','Agree and continue','同意并继续','同意して続ける'),'save-profile')+link(t('정보 제공 없이 둘러보기','Continue without sharing details','不提供信息，继续浏览','情報を提供せずに続ける'),'skip-profile')];
}
function beginProfile(next='quiz'){
 S.afterProfile=next;const p=S.state?.profile;
 S.profileDraft={country:p?.country?.length===2?p.country:p?'OTHER':'',country_other:p?.country?.length===2?'':p?.country||'',gender:p?.gender||'',age_band:p?.age_band||'',consent:false};go('profile');
}
function errorText(error){if(error.code==='SHEETS_UPDATE_REQUIRED'||error.message==='SHEETS_UPDATE_REQUIRED')return t('가게 기록은 기기에 저장됐어요. 식탁 제출을 위해 운영팀의 구글 시트 연동 코드 업데이트가 필요합니다.','Your records are saved on this device. The operator needs to update the Google Sheets script before table submission.','记录已保存在本设备。提交食桌前，运营团队需要更新 Google 表格脚本。','記録はこの端末に保存されています。食卓の送信には運営側のGoogleスプレッドシート連携コードの更新が必要です。');
 const code=error.code||error.message;
 const messages={
 SHARE_FIRST:four('음식 5개가 담긴 밥상 이미지를 먼저 공유해주세요.','Share your table image with five foods first.','请先分享含五道美食的食桌图片。','料理5品の食卓画像を先に共有してください。'),
 TABLE_CHANGED:four('식탁이 바뀌었어요. 이미지를 다시 만들어주세요.','Your table changed. Create a fresh image.','食桌已更改，请重新生成图片。','食卓が変わりました。画像を作り直してください。'),
 PHOTO_SHARE_CONSENT:four('내 사진이 이미지에 포함되는 것에 먼저 확인해주세요.','Confirm that your photos can be included.','请先确认将照片加入图片。','写真を画像に含めることを確認してください。'),
 FIVE_FOODS_REQUIRED:four('서로 다른 음식 다섯 가지를 먼저 기록해주세요.','Record five different foods first.','请先记录五道不同的美食。','異なる料理を5品記録してください。'),
 IMAGE_LOAD_FAILED:four('음식 그림을 불러오지 못했어요. 연결을 확인하고 다시 만들어주세요.','Could not load food images. Check the connection and try again.','未能加载美食图片，请检查网络后重试。','料理画像を読み込めません。接続を確認して再度作成してください。'),
 IMAGE_CREATE_FAILED:four('이미지를 만들지 못했어요. 다시 시도해주세요.','Could not create the image. Please try again.','未能生成图片，请重试。','画像を作成できません。再度お試しください。'),
 CONSENT_REQUIRED:four('먼저 기본 정보와 개인정보 수집 동의를 확인해주세요.','Review your profile and consent first.','请先确认基本信息和个人信息收集同意。','先に基本情報と同意を確認してください。'),
 MERCHANT_INELIGIBLE:four('확인된 참여 소상공인 매장을 선택해주세요.','Choose a verified participating small business.','请选择已核实的参与小商户。','確認済みの参加小規模店を選んでください。'),
 RATING_REQUIRED:four('별점을 선택해주세요.','Choose a rating.','请选择评分。','評価を選んでください。'),
 CUSTOM_NAME_REQUIRED:four('직접 입력한 음식의 이름이 필요해요.','Your custom food needs a name.','请填写自选美食名称。','追加した料理の名前を入力してください。'),
 SHEETS_RETRY:four('전송 확인에 실패했어요. 같은 제출번호로 다시 시도해주세요.','Confirmation failed. Retry with the same submission ID.','未确认提交，请使用同一提交编号重试。','送信を確認できません。同じ送信番号で再試行してください。'),
 TABLE_LOCKED:four('제출한 식탁은 변경할 수 없어요.','A submitted table cannot be changed.','已提交的食桌无法修改。','送信済みの食卓は変更できません。'),
 SHEETS_NOT_CONFIGURED:four('운영팀의 시트 연결 설정이 필요해요.','The operator needs to configure the sheet connection.','运营团队需要设置表格连接。','運営チームによるシート接続設定が必要です。'),
 DIFFERENT_FOODS_REQUIRED:four('서로 다른 음식으로 채워주세요.','Choose different foods.','请选择不同的美食。','異なる料理を選んでください。'),
 STORE_NAME_REQUIRED:four('먹은 가게명을 입력해주세요.','Enter the restaurant name.','请填写店名。','食べた店名を入力してください。'),
 REVIEW_RECORDS:four('별점과 참여 매장 선택을 다시 확인해주세요.','Review the ratings and participating stores.','请检查评分和参与店铺。','評価と参加店を確認してください。')};
 return tr(messages[code])||t('입력 내용과 연결을 확인해주세요.','Please check your inputs and connection.','请检查输入内容和网络连接。','入力内容と接続を確認してください。');
}
function render(){
  PickupMap.destroy();
  const sidebarCredit=document.querySelector('.nav small');
  if(sidebarCredit)sidebarCredit.textContent=COPYRIGHT;
  document.documentElement.lang=S.lang==='zh'?'zh-Hans':S.lang;
  $('lang').setAttribute('aria-label',t('언어 선택','Language','选择语言','言語を選択'));
  $('bk').setAttribute('aria-label',t('뒤로','Back','返回','戻る'));
  $('lang').innerHTML=[['ko','한국어'],['en','English'],['zh','中文'],['ja','日本語']].map(([id,label])=>`<option value="${id}" ${S.lang===id?'selected':''}>${label}</option>`).join('');
  let body='',footer='';
  if(S.loadError){body=`<div class="error-screen"><h2>${t('잠시 연결을 확인해주세요','Let’s check the connection')}</h2><p>${esc(S.loadError)}</p><p class="small">${t('음식 목록과 집계를 위해 서버 연결이 필요해요.','The server is needed to load foods and submit counts.')}</p></div>`;footer=button(t('다시 연결','Try again'),'retry');}
  else if(S.screen==='start'){
    body=`<h1>${t('나의 부산 한 상','My Busan Table')}</h1><p class="m">${t('부산에서 먹은 맛으로<br>나만의 한 상을 차려요.','Discover Busan through its food.<br>Fill a table with your own tastes.')}</p>${emptyPlate()}<div class="callout small">${t('음식보다 먼저, 당신의 취향을 생각해요.<br>부산의 맛을 만나고, 생각나는 사람과 정을 나눠요.','Start with your tastes and dietary needs.<br>Discover Busan’s food, then share its warmth with someone you love.','先了解你的口味与饮食需求。<br>遇见釜山的美味，再与想念的人分享温暖。','まず、あなたの好みや食事条件から。<br>釜山の味に出会い、大切な人と温かさを分かち合おう。')}</div><p class="prototype-note small">${t('프로토타입: 사진은 기기에 보관해요. 동의한 기본 정보·음식·별점은 보상받기를 누를 때만 전송해요.','Prototype: photos stay on your device. Consented profile details, foods and ratings are sent only when you collect the reward.','原型说明：照片保存在设备中，仅在点击领取奖励时发送同意提供的基本信息、美食及评分。','プロトタイプ：写真は端末に保存。特典を受け取る時だけ、同意した基本情報・料理・評価を送ります。')}</p>`;
    footer=button(t('첫 음식 추천받기','Find my first food'),'quiz-start')+link(t('음식 사전 먼저 보기','Explore the food guide'),'dictionary')+(S.state?.completed?link(t('내 식탁 이어가기','Continue my table'),'table'):'');
  } else if(S.screen==='profile') [body,footer]=profilePage();
  else if(S.screen==='quiz') [body,footer]=quizPage();
  else if(S.screen==='recommendation') [body,footer]=recommendationPage();
  else if(S.screen==='dictionary') [body,footer]=dictionaryPage();
  else if(S.screen==='detail') [body,footer]=detailPage();
  else if(S.screen==='table') [body,footer]=tablePage();
  else if(S.screen==='proof') [body,footer]=proofPage();
  else if(S.screen==='share-image') [body,footer]=sharingPage();
  else if(S.screen==='goods') [body,footer]=goodsPage();
  else if(S.screen==='guide') [body,footer]=guidePage();
  else if(S.screen==='shared') [body,footer]=sharedPage();
  $('bd').innerHTML=`<div class="page-content">${body}${footer?`<div class="page-actions">${footer}</div>`:''}<p class="site-credit">${esc(COPYRIGHT)}</p></div>`;$('ft').innerHTML='';$('ft').hidden=true;
  if(S.screen==='goods'&&S.state?.reward_eligible&&S.pickups)PickupMap.mount(S.pickups,S.lang);
  const ratingControl=document.querySelector('.rating-control');if(ratingControl)RatingControl.bind(ratingControl,setRating);
  $('bk').style.visibility=S.history.length||S.quiz>0&&S.screen==='quiz'||S.modal?'visible':'hidden';
  const nav=[['table',t('내 한 상','My table')],['dictionary',t('맛 사전','Food guide')],['guide',t('가이드','Guide')]];
  $('bottom').innerHTML=nav.map(([id,label])=>button(label,id,'',S.screen===id?'active':'')).join('');
  $('nv').innerHTML=[['my-start',t('시작','Start')],['quiz-start',t('취향 질문','Preferences')],['dictionary',t('음식 사전','Food guide')],['table',t('나의 한 상','My table')],['goods',t('굿즈 신청','Rewards')],['guide',t('이용 가이드','Guide')]].map(([id,label])=>button(label,id,'',S.screen===id?'on':'')).join('');
  $('sh').hidden=!S.modal;
  document.querySelectorAll('.hd,#bd,#ft,#bottom,.nav').forEach(el=>{el.inert=S.modal;});
  if(S.modal){$('shb').innerHTML=`<div class="sheet-head"><h2 id="sheet-title">${t('기록할 음식 고르기','Choose a food to record')}</h2>${button('×','close-modal','','icon-button')}</div><p class="small muted">${t('음식 선택을 기록하면 식탁이 채워져요. 사진은 기기에만 보관돼요.','Record your food choice to fill a place. Photos stay only on your device.')}</p>${filters()}${foodCards(true)}${button(t('다른 음식 직접 입력','Add another food','手动添加其他美食','別の料理を追加'),'pick-custom','','btn secondary')}`;}
  else $('shb').innerHTML='';
  if(S.busy)document.querySelectorAll('.btn').forEach(el=>el.disabled=true);
}
function setDraft(fid,slot){
  if(S.draft?.preview)URL.revokeObjectURL(S.draft.preview);
  const old=S.state?.records.find(r=>r.slot===slot);
  S.slot=slot;S.selected=fid;S.merchants=[];S.merchantCandidates=[];S.merchantMarkets=[];S.merchantSearched=false;
  S.draft={food_id:fid,custom_name:old?.custom_name||S.share?.foods?.find(r=>r.food_id===fid)?.custom_name||'',market_code:old?.market_code||'',market_stall:old?.market_stall||'',rating:old?.rating||null,file:null,preview:'',file_kind:old?.file_kind||'photo',store_name:old?.store_name||'',store_address:old?.store_address||'',store_id:old?.store_id||'',merchant:old?.merchant||null,purchase_date:old?.purchase_date||'',amount_krw:String(old?.amount_krw??''),consent:false};
}
async function openSlot(slot){await ensureSession();S.slot=slot;const old=S.state.records.find(r=>r.slot===slot);if(old){setDraft(old.food_id,slot);go('proof');}else{S.filter='all';S.search='';S.modal=true;render();document.querySelector('.sheet').focus();}}
async function copyText(text){
  if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(text);return true;}
  const input=document.createElement('textarea');input.value=text;input.style.position='fixed';input.style.opacity='0';document.body.append(input);input.select();const ok=document.execCommand('copy');input.remove();return ok;
}
async function compressImage(input){
  if(!input.type.startsWith('image/')&&!/\.(heic|heif|jpe?g|png|webp)$/i.test(input.name))throw new Error(t('이미지 파일을 선택해주세요.','Please choose an image file.'));
  if(input.size>32*1024*1024)throw new Error(t('원본 사진은 32MB 이하로 선택해주세요.','Choose an original image under 32 MB.'));
  const url=URL.createObjectURL(input);
  try{
    const image=new Image();image.src=url;await image.decode();
    if(image.naturalWidth*image.naturalHeight>50_000_000)throw new Error('size');
    const scale=Math.min(1,1800/Math.max(image.naturalWidth,image.naturalHeight));
    const canvas=document.createElement('canvas');canvas.width=Math.round(image.naturalWidth*scale);canvas.height=Math.round(image.naturalHeight*scale);
    const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.88));if(!blob)throw new Error('decode');
    return blob;
  }catch{throw new Error(t('사진을 열 수 없어요. HEIC 사진은 JPEG로 변환하거나 다른 사진을 선택해주세요.','This image cannot be opened. Convert HEIC to JPEG or choose another photo.'));}
  finally{URL.revokeObjectURL(url);}
}
async function nextQuestion(){
  const q=questions()[S.quiz], value=q.key==='condition'?S.condition:S.answers[q.key];if(value===null)return;
  if(S.quiz===0&&S.condition!=='none'&&!S.answers.restrictions.length&&!S.answers.allergies.length&&!S.answers.other.trim()){toast(t('챙길 재료나 조건을 하나 이상 골라주세요.','Please select or enter at least one requirement.'));return;}
  if(S.quiz<5){S.quiz++;render();$('bd').scrollTop=0;return;}
  if(S.answers.drink==='yes'&&(!S.answers.adult||S.state?.profile?.age_band==='14_18')){toast(t('성인 확인이 필요해요. 음식만 고르는 선택도 있어요.','Please confirm legal drinking age, or choose a food-only option.'));return;}
  await ensureSession();S.recommendation=await api('/api/recommend',{method:'POST',body:JSON.stringify({...S.answers,language:S.lang})});S.state=await api('/api/state');await hydrateLocalPhotos();go('recommendation');
}
const photoURLs=new Map();
async function hydrateLocalPhotos(){
  if(!S.state)return;
  const ids=new Set(S.state.records.map(r=>r.id));
  for(const [id,url] of photoURLs){if(!ids.has(id)){URL.revokeObjectURL(url);photoURLs.delete(id);}}
  for(const r of S.state.records){
    try{const photo=await LocalPhotos.get(r.id);if(photo?.blob&&!photoURLs.has(r.id))photoURLs.set(r.id,URL.createObjectURL(photo.blob));r.image_url=photoURLs.get(r.id)||null;}
    catch{r.image_url=null;}
  }
}
async function saveRecord(){
 const d=S.draft;if(!readyDraft()){toast(t('사진·음식 이름·별점·가게명·동의를 확인해주세요.','Check the photo, food name, rating, restaurant name and consent.','请检查照片、美食名称、评分、参与店铺和同意选项。','写真・料理名・評価・参加店・同意を確認してください。'));return;}
 const previous=S.state.records.find(r=>r.slot===S.slot),rid=d.file?crypto.randomUUID():previous.id;
 if(d.file)await LocalPhotos.put(rid,d.file);
 const merchant=d.merchant||{store_id:d.store_id||'manual-'+crypto.randomUUID(),name:d.store_name.trim(),address:'',small_business_status:'unconfirmed',participating:false,source:'manual'};
 const payload={id:rid,slot:S.slot,food_id:d.food_id,custom_name:d.food_id.startsWith('custom-')?d.custom_name.trim():'',rating:d.rating,adult_confirmed:d.food_id==='sanseong-makgeolli'&&S.answers.adult,market_code:d.market_code||'',market_stall:d.market_stall?.trim()||'',store_id:merchant.store_id,store_name:d.market_code?merchant.name+' · '+(d.market_stall?.trim()||'점포명 미상'):merchant.name,store_address:merchant.address,store_source:merchant.source||(merchant.small_business_status==='verified'?'verified':'manual'),merchant,file_kind:'photo',purchase_date:d.purchase_date,amount_krw:d.amount_krw.trim()?Number(d.amount_krw):null,consent:true};
 try{S.state=await api('/api/records',{method:'POST',body:JSON.stringify(payload)});}catch(error){if(d.file)await LocalPhotos.remove(rid).catch(()=>{});throw error;}
 if(previous&&previous.id!==rid)await LocalPhotos.remove(previous.id).catch(()=>{});
 await hydrateLocalPhotos();if(d.preview)URL.revokeObjectURL(d.preview);S.draft=null;S.history=S.history.filter(x=>x!=='proof');S.screen='table';render();$('bd').scrollTop=0;
 toast(t('이 기기에 저장했어요. 공유 후 보상받기를 누르면 집계돼요.','Saved on this device. Share, then collect the reward to count your foods.','已保存在设备中，分享后点击领取奖励即可统计。','端末に保存しました。共有後に特典を受け取ると集計されます。'));
}
async function action(action,value){
  switch(action){
    case 'retry':location.reload();return;
    case 'back':back();return;
    case 'language':S.lang=S.lang==='ko'?'en':'ko';localStorage.setItem('matta-language',S.lang);render();return;
    case 'my-start':history.replaceState(null,'',location.pathname);go('start');return;
    case 'quiz-start':await ensureSession();S.quiz=0;if(!S.state.profilePrompted){beginProfile('quiz');return;}go('quiz');return;
    case 'edit-profile':if(S.state?.submission){toast(errorText({code:'TABLE_LOCKED'}));return;}await ensureSession();beginProfile('table');return;
    case 'skip-profile':S.state=await api('/api/profile',{method:'POST',body:JSON.stringify({profile:null,consent:null})});go(S.afterProfile);return;
    case 'save-profile':{const d=S.profileDraft;if(!d.consent||!d.country||!d.gender||!d.age_band||(d.country==='OTHER'&&!d.country_other.trim())){toast(t('정보와 동의 항목을 확인해주세요.','Complete the fields and consent.','请填写信息并确认同意。','項目と同意を確認してください。'));return;}if(d.age_band==='under14'){toast(t('14세 미만은 정보 제공 없이 둘러보기를 이용해주세요.','Visitors under 14 should continue without sharing details.','未满14岁者请使用不提供信息的浏览模式。','14歳未満の方は情報を提供せずに続けてください。'));return;}S.state=await api('/api/profile',{method:'POST',body:JSON.stringify({profile:{country:d.country==='OTHER'?d.country_other.trim():d.country,gender:d.gender,age_band:d.age_band},consent:{agreed:true,version:S.config.privacy.version,agreed_at:new Date().toISOString()}})});go(S.afterProfile);return;}
    case 'pick-custom':setDraft('custom-'+crypto.randomUUID(),S.slot);go('proof');return;
    case 'answer':{
      const q=questions()[S.quiz];if(q.key==='condition'){S.condition=value;if(value==='none'){S.answers.restrictions=[];S.answers.allergies=[];S.answers.other='';}}
      else S.answers[q.key]=q.key==='spice'&&value!=='any'?Number(value):value;
      if(q.key==='drink'&&value!=='yes')S.answers.adult=false;
      render();return;}
    case 'broaden-tastes':{
      const answers={...S.answers,base:'any',texture:'any'};
      const result=await api('/api/recommend',{method:'POST',body:JSON.stringify({...answers,language:S.lang})});
      Object.assign(S.answers,{base:'any',texture:'any'});S.recommendation=result;render();return;
    }
    case 'next':await nextQuestion();return;
    case 'dictionary':S.filter='all';S.search='';go('dictionary');return;
    case 'table':await ensureSession();S.state=await api('/api/state');await hydrateLocalPhotos();go('table');return;
    case 'guide':go('guide');return;
    case 'check-shop':await shopLookup.search(S.shopQuery);return;
    case 'goods':await ensureSession();S.state=await api('/api/state');await hydrateLocalPhotos();if(!S.state.reward_eligible){toast(errorText({code:'SHARE_FIRST'}));go('table');return;}go('goods');if(!S.pickups)await loadPickupLocations();return;
    case 'load-pickups':await loadPickupLocations();return;
    case 'detail':S.detail=value;log('food_view',value);go('detail');return;
    case 'copy-order':await copyText(food(value).order.ko);toast(t('주문 문장을 복사했어요.','Ordering phrase copied.'));return;
    case 'filter':S.filter=value;render();return;
    case 'slot':await openSlot(Number(value));return;
    case 'add-record':await ensureSession();await openSlot(Array.from({length:5},(_,i)=>i).find(i=>!S.state.records.some(r=>r.slot===i))??0);return;
    case 'close-modal':closeModal();return;
    case 'pick-food':setDraft(value,S.slot);go('proof');return;
    case 'record-food':await ensureSession();{
      const old=S.state.records.find(r=>r.food_id===value),slot=old?.slot??Array.from({length:5},(_,i)=>i).find(i=>!S.state.records.some(r=>r.slot===i));
      if(slot===undefined){toast(t('다섯 자리가 모두 찼어요. 수정할 자리를 골라주세요.','Your table is full. Choose a place to edit.'));go('table');return;}setDraft(value,slot);go('proof');return;}
    case 'save-device':{
      const current=S.state?.records.find(r=>r.slot===S.slot);
      const blob=S.draft?.file||(current?(await LocalPhotos.get(current.id))?.blob:null);
      if(!blob){toast(t('이 브라우저에 저장된 사진이 없어요.','This browser has no saved photo.'));return;}
      const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='mattabusan-'+S.draft.food_id+'.jpg';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);return;}
    case 'camera':$('camera-input')?.click();return;
    case 'album':$('album-input')?.click();return;
    case 'save-record':await saveRecord();return;
    case 'search-merchant':{
      if(S.draft.store_name.trim().length<2){toast(t('가게명을 두 글자 이상 입력해주세요.','Enter at least two characters of the restaurant name.'));return;}
      const result=await api('/api/merchants?q='+encodeURIComponent(S.draft.store_name.trim())+(S.draft.food_id.startsWith('custom-')?'':'&food_id='+encodeURIComponent(S.draft.food_id)));S.merchants=result.items;S.merchantCandidates=result.candidates||[];S.merchantMarkets=result.markets||[];S.merchantSearched=true;render();return;}
    case 'merchant-market':{const c=S.merchantMarkets.find(x=>x.market_code===value);if(!c)return;const m={store_id:'manual-market-'+c.market_code,name:c.name,address:c.address,small_business_status:'unconfirmed',participating:false,source:'manual'};S.draft.store_name=m.name;S.draft.store_address=m.address;S.draft.store_id=m.store_id;S.draft.merchant=m;S.draft.market_code=c.market_code;S.draft.market_stall='';S.merchantSearched=false;render();return;}
    case 'merchant-candidate':{S.draft.market_code='';S.draft.market_stall='';const c=S.merchantCandidates.find(x=>x.candidate_id===value);if(!c)return;const m={store_id:'public-'+c.candidate_id,name:c.name,address:c.address,small_business_status:'unconfirmed',participating:false,source:'public_data'};S.draft.store_name=m.name;S.draft.store_address=m.address;S.draft.store_id=m.store_id;S.draft.merchant=m;S.merchantSearched=false;render();return;}
    case 'merchant':{S.draft.market_code='';S.draft.market_stall='';const m=S.merchants[Number(value)];S.draft.store_name=m.name;S.draft.store_address=m.address;S.draft.store_id=m.store_id;S.draft.merchant=m;S.merchantSearched=false;render();return;}
    case 'delete-record':if(confirm(t('이 자리의 사진과 기록을 삭제할까요?','Delete this photo and food record?'))){const deleted=S.state.records.find(r=>r.slot===Number(value));S.state=await api('/api/records/'+value,{method:'DELETE'});if(deleted)await LocalPhotos.remove(deleted.id);await hydrateLocalPhotos();go('table');}return;
    case 'submit-table':if(!S.state.profile||!S.state.consent){beginProfile(S.screen==='goods'?'goods':'table');return;}S.state=await DeviceTable.submit(networkApi,S.lang,S.answers.adult);await hydrateLocalPhotos();toast(t('음식 5개의 집계를 제출했어요.','Your five food choices have been counted.'));return;
    case 'submit-reward':if(!S.state?.reward_eligible)throw Error('SHARE_FIRST');if(!S.state.profile||!S.state.consent?.agreed){beginProfile('goods');return;}S.state=await DeviceTable.claimReward(networkApi,S.lang,S.answers.adult);await hydrateLocalPhotos();render();return;
    case 'share':await ensureSession();S.state=await api('/api/state');await hydrateLocalPhotos();go('share-image');await prepareTableImage();return;
    case 'prepare-image':await prepareTableImage();return;
    case 'download-image':if(S.imageMode==='photos'&&!S.photoShareConsent)throw Error('PHOTO_SHARE_CONSENT');if(!S.tableImage||S.tableImage.key!==DeviceTable.tableKey(S.state))throw Error('TABLE_CHANGED');TableImage.download(S.tableImage);S.downloaded=true;render();return;
    case 'native-share':{
      if(S.imageMode==='photos'&&!S.photoShareConsent)throw Error('PHOTO_SHARE_CONSENT');
      if(!S.tableImage||S.tableImage.key!==DeviceTable.tableKey(S.state))throw Error('TABLE_CHANGED');
      if(S.nativePending)return;const snapshot=S.tableImage.key;
      try{const sharing=TableImage.nativeSend(S.tableImage.file,t('나의 부산 한 상','My Busan Table','我的釜山一桌','私の釜山の食卓'),S.shareMessage);S.nativePending=true;render();await sharing;S.state=DeviceTable.markShared('native',snapshot);await hydrateLocalPhotos();toast(t('공유창으로 이미지를 전달했어요. 굿즈 안내가 열렸어요.','Image handed to the share sheet. Pickup is unlocked.','图片已交给分享菜单，领取说明已解锁。','共有メニューに画像を渡しました。受取案内が開きました。'));}
      catch(error){if(error.name==='AbortError')toast(t('공유를 취소했어요. 준비한 이미지는 그대로 있어요.','Sharing cancelled. Your image is still ready.','已取消分享，图片仍已准备好。','共有を取り消しました。画像はそのまま使えます。'));else if(error.message==='TABLE_CHANGED')throw error;else{S.nativeShareFailed=true;toast(t('직접 공유를 열지 못했어요. 다운로드 후 앱에서 보내주세요.','Could not open sharing. Download and send the image from your app.','未能打开分享，请下载后在应用中发送。','共有を開けません。保存してアプリから送ってください。'));}}finally{S.nativePending=false;}render();return;}
    case 'confirm-manual-share':if(!S.downloaded||!S.manualShareDone||!S.tableImage)throw Error('SHARE_FIRST');S.state=DeviceTable.markShared('manual',S.tableImage.key);await hydrateLocalPhotos();render();return;
    case 'delete-me':if(!S.state){toast(t('이 브라우저에 저장한 기록이 없어요.','There are no saved records in this browser.'));return;}if(confirm(t('사진·식탁·굿즈 신청 정보를 모두 삭제할까요? 되돌릴 수 없어요.','Delete all your images, table and reward request? This cannot be undone.'))){await api('/api/me',{method:'DELETE'});await LocalPhotos.clear();location.href='/';}return;
  }
}
document.addEventListener('click',async e=>{
  if(e.target===$('sh')){closeModal();return;}
  const el=e.target.closest('[data-action]');if(!el||el.disabled||S.busy)return;
  // Keep camera, native share and clipboard calls directly tied to user gestures.
  const immediate=['camera','album','save-device','answer','filter','language','back','close-modal','copy-order','check-shop','native-share','download-image'];
  const showBusy=!immediate.includes(el.dataset.action);
  try{if(showBusy){S.busy=true;document.querySelectorAll('.btn').forEach(b=>b.disabled=true);}await action(el.dataset.action,el.dataset.value);}
  catch(error){toast(errorText(error));if(error.status===401){S.state=null;}}
  finally{if(showBusy){S.busy=false;render();}}
});
document.addEventListener('input',e=>{
  const el=e.target;
  if(el.dataset.profile&&S.profileDraft)S.profileDraft[el.dataset.profile]=el.type==='checkbox'?el.checked:el.value;
  if(el.id==='rating'&&S.draft)setRating(Number(el.value));
  if(el.dataset.bind==='other')S.answers.other=el.value;
  if(el.dataset.bind==='shareMessage')S.shareMessage=el.value;
  if(el.id==='manual-share-done'){S.manualShareDone=el.checked;const confirm=document.querySelector('[data-action="confirm-manual-share"]');if(confirm)confirm.disabled=!el.checked;}
  if(el.dataset.bind==='shop-query'){S.shopQuery=el.value;shopLookup.input(el.value,e.isComposing);}
  if(el.dataset.bind==='food-search'){S.search=el.value;$('food-results').innerHTML=foodCards();}
  if(el.dataset.draft&&S.draft){S.draft[el.dataset.draft]=el.type==='checkbox'?el.checked:el.value;if(['store_name','store_address'].includes(el.dataset.draft)){S.draft.store_id='';S.draft.merchant=null;S.draft.market_code='';S.draft.market_stall='';}const save=document.querySelector('[data-action="save-record"]');if(save)save.disabled=!readyDraft();}
  if(el.dataset.reward)S.reward[el.dataset.reward]=el.type==='checkbox'?el.checked:el.value;
});
document.addEventListener('change',async e=>{
  const el=e.target;
  if(el.id==='lang'){S.lang=el.value;localStorage.setItem('matta-language',S.lang);render();if(S.screen==='share-image'&&(S.imageMode!=='photos'||S.photoShareConsent)){try{await prepareTableImage();}catch(error){toast(errorText(error));}}return;}
  if(el.id==='image-mode'){S.imageJob++;S.imageMode=el.value;S.photoShareConsent=false;if(S.tableImage)URL.revokeObjectURL(S.tableImage.url);S.tableImage=null;S.imageError=t('이미지 만들기를 눌러 선택한 구성을 확인하세요.','Create the image to preview your choice.','点击生成图片预览。','画像を作成して内容を確認してください。');S.downloaded=false;S.manualShareDone=false;render();return;}
  if(el.id==='photo-share-consent'){S.photoShareConsent=el.checked;if(!el.checked){S.imageJob++;if(S.tableImage)URL.revokeObjectURL(S.tableImage.url);S.tableImage=null;S.downloaded=false;S.manualShareDone=false;S.imageError=errorText({code:'PHOTO_SHARE_CONSENT'});render();return;}const make=document.querySelector('[data-action="prepare-image"]');if(make)make.disabled=false;}
  if(el.dataset.profile&&S.profileDraft){S.profileDraft[el.dataset.profile]=el.type==='checkbox'?el.checked:el.value;if(el.dataset.profile==='country')render();}
  const toggle=(array,value,on)=>on?[...new Set([...array,value])]:array.filter(x=>x!==value);
  if(el.dataset.restriction)S.answers.restrictions=toggle(S.answers.restrictions,el.dataset.restriction,el.checked);
  if(el.dataset.allergy)S.answers.allergies=toggle(S.answers.allergies,el.dataset.allergy,el.checked);
  if(['adult','research_consent'].includes(el.dataset.bind)){S.answers[el.dataset.bind]=el.checked;const save=document.querySelector('[data-action="save-record"]');if(save)save.disabled=!readyDraft();}
  if(el.dataset.wish){if(el.checked&&S.reward.wishes.length>=2){el.checked=false;toast(t('최대 두 가지를 골라주세요.','Choose up to two designs.'));return;}S.reward.wishes=toggle(S.reward.wishes,el.dataset.wish,el.checked);}
  if(['camera-input','album-input'].includes(el.id)&&el.files?.[0]){
    try{S.busy=true;toast(t('사진을 준비하고 있어요.','Preparing your image…'));const blob=await compressImage(el.files[0]);if(S.draft.preview)URL.revokeObjectURL(S.draft.preview);S.draft.file=blob;S.draft.preview=URL.createObjectURL(blob);toast(t('사진을 선택했어요. 가게명과 동의를 확인하고 저장해주세요.','Photo selected. Add the restaurant and consent, then save.'));}
    catch(error){toast(errorText(error));}finally{S.busy=false;render();}
  }
});
document.addEventListener('compositionend',e=>{if(e.target.id==='shop-query')shopLookup.input(e.target.value);});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.id==='shop-query'&&!e.isComposing){e.preventDefault();void shopLookup.search(S.shopQuery);return;}if(e.key==='Escape'&&S.modal)closeModal();if(e.key==='Tab'&&S.modal){const items=[...$('sh').querySelectorAll('button:not(:disabled),input')];if(!items.length)return;const first=items[0],last=items[items.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}});
async function boot(){
  try{
    [S.foods,S.config]=await Promise.all([api('/api/foods'),api('/api/config')]);
    try{S.state=await api('/api/state');await hydrateLocalPhotos();}catch(error){if(error.status!==401)throw error;}
    const shareToken=new URLSearchParams(location.search).get('table');
    if(shareToken){try{S.share=await api('/api/share/'+encodeURIComponent(shareToken));}catch{S.share=null;}S.screen='shared';}
    else if(S.state?.completed)S.screen='table';
    render();
  }catch(error){S.loadError=error.message;render();}
}
boot();



