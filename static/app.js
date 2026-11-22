'use strict';
const $ = id => document.getElementById(id);
const COPYRIGHT = `© ${new Date().getFullYear()} jisanhak_mattabusan_team2`;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const S = {
  lang:localStorage.getItem('matta-language') || (navigator.language.startsWith('ko')?'ko':'en'),
  screen:'start', history:[], foods:[], state:null, quiz:0, condition:null,
  answers:{form:null,spice:null,base:null,texture:null,drink:null,adult:false,restrictions:[],allergies:[],other:'',research_consent:false},
  recommendation:null, detail:null, modal:false, slot:0, selected:null, draft:null,
  filter:'all', search:'', merchants:[], merchantSearched:false, busy:false,
  share:null, sharePath:'', shareMessage:'', reward:{email:'',nickname:'',wishes:[],consent:false}, loadError:'',
  shopQuery:'',shopItems:[],shopSearched:false
};
const t = (ko,en) => S.lang==='ko'?ko:en;
const tr = item => item?.[S.lang] ?? item?.en ?? '';
const food = id => S.foods.find(f=>f.id===id);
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
    const error=new Error(message);error.status=response.status;throw error;
  }
  return response.json();
}
const api=(path,options={})=>DeviceTable.route(path,options,networkApi);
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
  const list=S.foods.filter(f=>(S.filter==='all'||f.category===S.filter)&&(!query||f.name.ko.includes(query)||f.name.en.toLowerCase().includes(query)));
  return list.length?`<div class="food-grid">${list.map(f=>{
    const used=choose&&S.state?.records.some(r=>r.food_id===f.id&&r.slot!==S.slot);
    return `<button class="food-card" data-action="${choose?'pick-food':'detail'}" data-value="${f.id}" ${used?'disabled':''}>${picture(f,'food-art')}<b>${esc(tr(f.name))}</b><small>${esc(S.lang==='en'?f.name.ko:categoryLabel(f.category))}</small>${dietaryNote(f)?`<span class="pill">${dietaryNote(f)}</span>`:''}${used?`<span class="pill">${t('이미 기록한 음식','Already recorded')}</span>`:''}</button>`;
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
  {key:'spice',title:t('매운맛은 어느 정도가 편하세요?','How much chilli heat do you enjoy?'),options:[['0',t('고추의 매운맛 없이','No chilli heat')],['1',t('살짝 칼칼하게','A little chilli heat')],['2',t('확실하게 매콤하게','Definitely spicy')]]},
  {key:'base',title:t('어떤 재료의 음식이 끌리나요?','Which ingredients sound most appealing?'),options:[['meat',t('고기 중심','Meat')],['seafood',t('생선·조개·해산물 중심','Fish, shellfish and other seafood')],['wheat',t('밀가루 면이나 얇은 만두피','Wheat noodles or thin dumpling wrappers')],['starch',t('떡·당면 같은 쌀·전분 음식','Rice cakes or glass noodles')],['any',t('골고루 좋아요','I enjoy a bit of everything')]]},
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
  let body=`<h2>${confirmed.length?t('첫 맛을 추천해요','Your first taste of Busan'):t('재료 확인이 먼저 필요해요','Let’s check the ingredients first')}</h2>`;
  if(r.dietary_check_required) body+=`<div class="warning">${t('음식 이름만으로 식사 조건에 맞는지 보장할 수 없어요. 아래는 재료 확인이 필요한 탐색 후보이며, 안전·할랄 인증 추천이 아닙니다.','A dish name cannot confirm your dietary requirements. These are ideas to explore after checking the ingredients, not certified dietary or halal recommendations.')}</div>`;
  if(!list.length)body+=`<p class="empty">${t('현재 자료로는 조건에 맞는 메뉴를 확인하지 못했어요. 조건을 유지한 채 사전에서 재료 안내를 확인할 수 있어요.','We cannot confirm a suitable menu with the information available. You can keep your requirements and explore the ingredient notes in the food guide.')}</p>`;
  list.forEach((item,i)=>{const f=food(item.food_id);if(!f)return;body+=i===0?`${picture(f)}<h2>${esc(tr(f.name))}</h2><p class="m left">${esc(tr(f.subtitle))}</p><p class="small muted">${esc(reasonLabels(item.reasons))}</p>${button(t('이 음식 이야기 보기','Read its story'),'detail',f.id,'btn secondary')}`:`<button class="result-option" data-action="detail" data-value="${f.id}">${foodImage(f,'food-thumb',true)}<span><b>${esc(tr(f.name))}</b><br><small>${esc(reasonLabels(item.reasons))}</small></span></button>`;});
  body+=`<p class="tiny muted">${t('일반적인 조리 형태를 기준으로 한 프로토타입 추천입니다. 가게별 재료와 매운맛은 달라질 수 있어요.','Prototype matching uses typical preparations. Ingredients and chilli levels vary by restaurant.')}</p>`;
  return [body,button(t('다른 12가지 음식 둘러보기','Explore all 12 foods'),'dictionary')+link(t('취향 다시 고르기','Change my preferences'),'quiz-start')];
}
function detailPage(){
  const f=food(S.detail);if(!f)return ['',link(t('음식 사전으로','Open food guide'),'dictionary')];
  return [`<h2>${esc(tr(f.name))}</h2>${S.lang==='en'?`<p class="small muted">${esc(f.name.ko)}</p>`:''}${picture(f)}<b>${t('부산에서 만나는 이야기','Its Busan story')}</b><ol class="story">${tr(f.story).map(line=>`<li>${esc(line)}</li>`).join('')}</ol><div class="warning">${esc(tr(f.notice))}</div>${f.guide_image?`<img class="upload-preview" src="${esc(f.guide_image)}" alt="${t('음식 가이드','Food guide')}">`:''}<p class="field">${t('이 음식과 연결된 지역','An area associated with this food')}</p><p class="small">${esc(tr(f.area))}</p><p class="tiny muted">${t('특정 매장의 참여·영업·소상공인 여부를 보장하는 안내는 아니에요.','This does not confirm any restaurant’s participation, opening status or small-business eligibility.')}</p><div class="card"><b>${t('이렇게 물어보세요','A phrase to show the restaurant')}</b><p class="order-ko">${esc(f.order.ko)}</p><small>${esc(f.order.en)}</small>${button(t('한국어 문장 복사','Copy the Korean phrase'),'copy-order',f.id,'text-link')}</div><details><summary class="small">${t('이야기 참고 자료','Story references')}</summary>${f.sources.map(s=>`<a class="source" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a>`).join('')}</details>`,button(t('먹은 뒤 이 음식 기록하기','Record this after eating'),'record-food',f.id)+link(t('음식 사전 보기','Back to food guide'),'dictionary')];
}
function dictionaryPage(){return [`<h2>${t('부산 맛 사전','Busan food guide')}</h2><p class="m left">${t('12가지 음식, 12개의 이야기. 마음에 드는 음식을 자유롭게 골라보세요.','12 foods and their stories. Explore freely and choose what appeals to you.')}</p><label class="field" for="food-search">${t('음식 검색','Find a food')}</label><input id="food-search" data-bind="food-search" value="${esc(S.search)}" placeholder="${t('예: 밀면, 국수','e.g. noodles, hotteok')}">${filters()}<div id="food-results">${foodCards()}</div>`,''];}
function tablePage(){
  const records=S.state?.records||[],count=records.length,claim=S.state?.claim;
  let body=`<h1>${t('나의 부산 한 상','My Busan Table')}</h1><p class="m">${count} / 5</p><span class="tip">${t('서로 다른 부산 음식 다섯 가지','Five different Busan foods')}</span>${emptyPlate(records,true)}<p class="small muted">${t('빈 자리에 먹은 음식을 기록해요. 메뉴 구분 없이 자유롭게 채울 수 있고, 술은 선택이에요.','Fill each place with a food you have tried. Any category is welcome, and alcohol is optional.')}</p><ul class="mission-list">${Array.from({length:5},(_,i)=>{const r=records.find(x=>x.slot===i);return `<li><span class="num">${r?'✓':i+1}</span><button data-action="slot" data-value="${i}"><strong>${r?esc(title(r.food_id)):t('아직 비어 있어요','An empty place')}</strong>${r?`<br><span class="muted">${esc(r.store_name)} · ${t('음식 기록 완료','Food choice recorded')}</span>`:''}</button></li>`;}).join('')}</ul>`;
  if(count===5)body+=`<div class="success">${t('다섯 미션을 완료했어요! 식탁을 공유하거나 굿즈를 신청할 수 있어요.','All five missions are complete! Share your table or request a reward.')}</div><label class="field" for="share-message">${t('친구에게 전할 한마디 · 선택','A note for a friend · optional')}</label><input id="share-message" data-bind="shareMessage" maxlength="160" value="${esc(S.shareMessage)}" placeholder="${t('내가 고른 부산의 맛을 나눠요.','A taste of Busan I would like to share.')}"><p class="tiny muted">${t('공유되는 내용은 음식 구성과 이 메시지뿐이에요. 영수증·가게명·연락처는 공개하지 않아요.','Only food choices and this note are shared. Receipts, restaurant names and contact details stay private.')}</p>`;
  if(S.sharePath)body+=`<label class="field" for="shared-url">${t('내 식탁 공유 링크','My table link')}</label><input id="shared-url" class="share-link" readonly value="${esc(S.sharePath)}"><p class="tiny muted">${t('공유 링크에는 음식 구성과 메시지가 포함됩니다. 전달된 링크는 회수할 수 없어요.','The link contains food choices and your note. Sent links cannot be revoked.')}</p>`;
  if(count===5)body+=`<div class="callout small">${S.state?.submission?.confirmed?t('집계 제출 완료 · 같은 제출은 중복 집계하지 않아요.','Counted · retries do not count twice.'):t('아래 제출 버튼을 누르면 음식 5개가 각각 1회 집계돼요. 사진·가게명은 전송하지 않아요.','Submit to count each of your five foods once. Photos and restaurant names stay local.')}</div>`;
  // Table actions live in the scrolling page, leaving only bottom navigation fixed.
  // Food recording remains available through each plate slot and food detail page.
  let actions='';
  if(count===5&&!S.state?.submission?.confirmed)actions+=button(t('식탁 제출 · 음식 집계하기','Submit table · count foods'),'submit-table');
  if(count===5)actions+=button(t('내 식탁 공유하기','Share my table'),'share','','btn secondary');
  actions+=button(claim?t('굿즈 신청 내역','My reward request'):t('굿즈 신청하기','Request a reward'),'goods','','btn secondary',count<5);
  if(count<5)actions+=`<p class="tiny muted" style="text-align:center;margin-bottom:0">${t('다섯 자리를 기록하면 굿즈 신청이 열려요.','Reward requests open after all five places are recorded.')}</p>`;
  body+=`<section class="settings" aria-label="${t('식탁 제출 및 굿즈','Table submission and rewards')}">${actions}</section><p class="debug-banner">${esc(COPYRIGHT)}</p>`;
  return [body,''];

}
function merchantResult(){
  if(!S.merchantSearched)return '';
  if(!S.merchants.length)return `<p class="small muted">${t('등록된 매장 목록에서 찾지 못했어요. 소상공인이 아니라는 뜻은 아닙니다. 가게명을 직접 입력해 기록할 수 있어요.','Not found in our registered list. This does not mean it is ineligible. You can still enter the restaurant manually.')}</p>`;
  return S.merchants.map((m,i)=>`<button class="merchant-option" data-action="merchant" data-value="${i}"><b>${esc(m.name)}</b><small>${esc(m.address)}</small><small>${m.small_business_status==='verified'?t('소상공인 확인 자료 등록','Small-business evidence registered'):m.small_business_status==='ineligible'?t('운영자 확인: 대상 조건 미충족','Operator review: eligibility requirements not met'):t('소상공인 여부 미확인','Small-business status unconfirmed')}${m.participating?' · '+t('참여 매장','Participating restaurant'):''}</small></button>`).join('');
}
function proofPage(){
  const d=S.draft, f=food(d?.food_id);if(!f)return['',''];
  const old=S.state?.records.find(r=>r.slot===S.slot),locked=!!S.state?.submission;
  if(locked&&old)return [`<h2>${esc(title(old.food_id))}</h2>${old.image_url?`<img class="upload-preview" src="${old.image_url}" alt="${t('이 기기의 사진','Photo on this device')}">`:`<p class="small">${t('이 브라우저에는 사진이 없어요. 음식 기록은 남아 있어요.','No photo in this browser. The food choice is still saved.')}</p>`}${button(t('기기에 사진 저장','Save photo to device'),'save-device','','text-link',!old.image_url)}<p>${esc(old.store_name)}</p><div class="success">${t('집계 제출을 시작한 식탁은 변경할 수 없어요. 실패한 제출은 다시 시도해주세요.','This table is locked for submission. Retry if counting was not confirmed.')}</div>`,button(t('내 식탁으로','My table'),'table')];
  let body=`<h2>${esc(tr(f.name))} ${t('기록하기','record')}</h2><p class="small muted">${t('먹은 뒤 사진이나 영수증을 선택해 기기에 보관해요.','Choose a photo or receipt to keep on this device after trying the food.')}</p><div class="up">${d.preview?`<img class="upload-preview" src="${esc(d.preview)}" alt="${t('첨부할 이미지 미리보기','Selected image preview')}">`:old?.image_url?`<img class="upload-preview" src="${old.image_url}" alt="${t('기존 기록 사진','Existing record photo')}"><p class="small">${t('수정하려면 사진을 다시 선택해주세요.','Choose a photo again to update this record.')}</p>`:`📷 ${t('사진을 올려주세요','Add a photo')}`}</div>${button(t('기기에 사진 저장','Save photo to device'),'save-device','','text-link',!d.file&&!old?.image_url)}<p class="tiny muted">${t('사진은 이 브라우저에만 보관됩니다. 갤러리 자동 저장이 아니며, 브라우저 데이터를 지우면 사라질 수 있어요. 위 버튼으로 별도 저장할 수 있어요.','Photos stay only in this browser, not automatically in your gallery. Clearing browser data may remove them. Use the button above to download a copy.')}</p><input id="camera-input" type="file" accept="image/*" capture="environment" hidden><input id="album-input" type="file" accept="image/*" hidden><div class="two">${button(t('사진 찍기','Take a photo'),'camera','','')}${button(t('앨범에서 선택','Choose a photo'),'album','','')}</div><p class="tiny muted">${t('모바일에서는 기기의 카메라 또는 사진 선택창이 열려요. 사진은 서버에 전송되지 않아요.','On mobile, your device opens its camera or photo picker. Images are never uploaded to the server.')}</p><label class="field" for="file-kind">${t('첨부한 사진의 종류','What did you upload?')}</label><select id="file-kind" data-draft="file_kind"><option value="photo" ${d.file_kind==='photo'?'selected':''}>${t('음식 사진','Food photo')}</option><option value="receipt" ${d.file_kind==='receipt'?'selected':''}>${t('영수증 사진','Receipt photo')}</option></select><p class="receipt-note muted">${t('사진·영수증 이미지는 서버로 전송하지 않아요. 음식 선택 기록이며 구매 인증은 아닙니다.','Photo and receipt images are not sent to the server. This is a self-reported food choice, not proof of purchase.')}</p><label class="field" for="store-name">${t('먹은 가게','Restaurant name')} <span class="required">*</span></label><input id="store-name" data-draft="store_name" maxlength="120" value="${esc(d.store_name)}" placeholder="${t('가게명을 직접 입력','Type the restaurant name')}" autocomplete="organization"><label class="field" for="store-address">${t('가게 주소 또는 동네 · 선택','Address or neighbourhood · optional')}</label><input id="store-address" data-draft="store_address" maxlength="240" value="${esc(d.store_address)}" placeholder="${t('예: 부산 금정구…','e.g. Geumjeong-gu, Busan')}">${button(t('등록 매장과 확인 상태 찾아보기','Search our registered restaurants'),'search-merchant','','text-link')}<div id="merchant-results">${merchantResult()}</div>${d.merchant?`<div class="success">${esc(d.merchant.name)}<br>${d.merchant.small_business_status==='verified'?t('소상공인 확인 자료가 등록된 매장입니다.','Small-business evidence is registered for this restaurant.'):t('선택한 매장입니다. 소상공인 여부는 별도 확인이 필요해요.','Restaurant selected. Small-business eligibility still needs confirmation.')}</div>`:''}<div class="row"><div><label class="field" for="purchase-date">${t('먹은 날짜 · 선택','Visit date · optional')}</label><input id="purchase-date" type="date" data-draft="purchase_date" value="${esc(d.purchase_date)}"></div><div><label class="field" for="amount">${t('금액 · 원 · 선택','Amount · KRW · optional')}</label><input id="amount" inputmode="numeric" type="number" min="0" max="10000000" data-draft="amount_krw" value="${esc(d.amount_krw)}" placeholder="10000"></div></div><label class="check"><input id="record-consent" type="checkbox" data-draft="consent" ${checked(d.consent)}>${t('사진과 방문 정보를 이 브라우저에 저장합니다. 식탁 제출 시 음식 종류 5개만 집계용으로 전송하는 데 동의합니다.','Keep photos and visit details in this browser. I agree to sending only the five food choices when I submit the table.')}</label>`;
  if(old)body+=button(t('이 자리 기록 삭제','Delete this record'),'delete-record',String(S.slot),'text-link danger');
  return [body,button(S.busy?t('기록 저장 중…','Saving record…'):t('밥상에 올리기','Add to my table'),'save-record','','btn',S.busy||!d.file||!d.consent||!d.store_name.trim())];
}
function goodsPage(){
  const ready=S.state?.submission?.confirmed, claim=S.state?.claim;
  const body=`<h2>${t('부산 음식 참 굿즈','Busan food charm reward')}</h2><div class="reward-art">${foodImage(food('ssiat-hotteok'))}${foodImage(food('busan-eomuk'))}</div><div class="warning">${t('굿즈 신청 시연입니다. 실제 신청을 접수하거나 연락처를 수집하지 않아요. 현장 운영 방식은 추후 안내합니다.','Reward demonstration only. No real request or contact information is collected. Collection arrangements will be announced later.')}</div>${claim?`<p class="receipt-code">${esc(claim.code)}</p><p>${t('시연 완료 · 실제 접수번호가 아닙니다.','Demo complete · this is not a real request code.')}</p>`:`<p>${t('서로 다른 음식 다섯 개를 기록하고 식탁을 제출하면 신청 시연이 열려요.','Record five different foods and submit your table to unlock the demo.')}</p>`}`;
  return [body,claim?button(t('내 식탁으로','My table'),'table'):button(t('굿즈 신청 시연','Try reward request'),'submit-reward','','btn',!ready)];
}
function shopCheckPanel(){
  let result='';
  if(S.shopSearched){result=S.shopItems.length?S.shopItems.map(m=>`<div class="card"><b>${esc(m.name)}</b><small>${esc(m.address)}</small><p class="small">${m.small_business_status==='verified'?t('소상공인 확인 자료 등록','Small-business evidence registered'):m.small_business_status==='ineligible'?t('운영자 확인: 대상 조건 미충족','Operator review: eligibility requirements not met'):t('소상공인 여부 미확인','Small-business status unconfirmed')}${m.participating?' · '+t('참여 매장','Participating restaurant'):''}</p></div>`).join(''):`<p class="small muted">${t('등록 목록에서 찾지 못했어요. 소상공인이 아니라는 뜻은 아니에요. 실제 매장 자료를 등록하면 검색할 수 있습니다.','Not found in the registered list. This does not mean the restaurant is ineligible. Results will appear as real restaurant data is added.')}</p>`;}
  return `<section class="callout"><b>${t('방문 전 가게 확인','Check a restaurant before visiting')}</b><label class="field" for="shop-query">${t('가게명 또는 주소','Restaurant name or address')}</label><input id="shop-query" data-bind="shop-query" value="${esc(S.shopQuery)}" placeholder="${t('지도에서 복사한 가게명도 좋아요.','You can paste the name from a map.')}" maxlength="100">${button(t('확인 상태 찾아보기','Check registered status'),'check-shop','','text-link')}<p class="tiny muted">${t('운영자가 등록한 목록을 조회해요. 상가정보 등재와 소상공인 자격 확인은 다릅니다.','Searches the operator’s registry. A business listing is different from confirmed small-business eligibility.')}</p>${result}</section>`;
}
function guidePage(){
  return [`<h2>${t('한 상 이용 가이드','A guide to your table')}</h2>${shopCheckPanel()}<div class="guide-step"><b>① ${t('취향으로 시작해요','Start with your preferences')}</b>${t('간단한 질문으로 첫 음식을 추천받아요. 추천은 출발점일 뿐, 다른 음식도 자유롭게 볼 수 있어요.','Answer a few questions for a first food suggestion. It is a starting point; you can explore every food freely.')}</div><div class="guide-step"><b>② ${t('이야기를 읽고 골라요','Read a story and choose')}</b>${t('사전에서 12가지 음식의 이야기와 주문 문장을 확인해요. 재료·육수·소스는 가게에 다시 확인해주세요.','Explore 12 food stories and ordering phrases. Confirm ingredients, stock and sauces with the restaurant.')}</div><div class="guide-step"><b>③ ${t('먹고 사진을 남겨요','Try it and add a photo')}</b>${t('사진·음식 선택·가게명은 이 브라우저에 보관해요. 다섯 자리는 다른 음식으로 채워주세요.','Keep your photo, food choice and restaurant in this browser. Choose five different foods.')}</div><div class="guide-step"><b>④ ${t('식탁을 나누고 굿즈를 신청해요','Share your table and request a reward')}</b>${t('다섯 미션을 완료하면 공유와 굿즈 신청이 열려요. 공유는 선택이며 굿즈 조건이 아닙니다.','Sharing and reward requests open after five records. Sharing is optional and is not a reward requirement.')}</div><div class="warning">${t('매장 확인: 운영자가 등록한 자료만 조회합니다. 검색 결과가 없으면 미확인 상태이며, 소상공인이 아니라는 판정이 아닙니다. 영수증 사진은 자동 인증하지 않습니다.','Restaurant checks use the operator’s registered list. No search result means unconfirmed, not ineligible. Receipt images are not automatically verified.')}</div><p class="small">${t('식탁은 이 브라우저에 저장됩니다. 브라우저 데이터를 지우거나 기기를 바꾸면 복원되지 않아요.','Your table is stored in this browser. Clearing browser data or changing devices will not restore it.')}</p><div class="settings"><b>${t('내 데이터','My data')}</b><p class="small muted">${t('이 기기의 사진과 식탁을 삭제합니다. 이미 제출한 집계와 전달한 공유 링크는 삭제되지 않아요.','Delete this device’s photos and table. Submitted counts and sent share links remain.')}</p>${button(t('내 기록 전체 삭제','Delete all my data'),'delete-me','','text-link danger')}</div><p class="debug-banner">${esc(COPYRIGHT)}</p>`,button(t('내 식탁으로','My table'),'table')];
}
function sharedPage(){
  if(!S.share)return [`<h2>${t('공유된 식탁을 찾지 못했어요','Shared table not found')}</h2><p class="small">${t('링크 내용이 손상되었거나 지원하지 않는 형식이에요.','The link may be damaged or unsupported.')}</p>`,button(t('나의 식탁 시작','Start my own table'),'my-start')];
  return [`<h2>${t('친구가 나눈 부산의 맛','A taste of Busan, shared')}</h2>${emptyPlate(S.share.foods,false,false)}<div class="card">${esc(S.share.message||t('내가 고른 부산의 맛을 나눠요.','A few tastes of Busan I would like to share.'))}</div><div class="food-grid">${S.share.foods.map(r=>{const f=food(r.food_id);return f?`<button class="food-card" data-action="detail" data-value="${f.id}">${picture(f,'food-art')}<b>${esc(tr(f.name))}</b></button>`:'';}).join('')}</div>`,button(t('나도 부산 한 상 차리기','Start my own Busan table'),'my-start')];
}
function render(){
  const sidebarCredit=document.querySelector('.nav small');
  if(sidebarCredit)sidebarCredit.textContent=COPYRIGHT;
  document.documentElement.lang=S.lang;$('lang').textContent=S.lang==='ko'?'English':'한국어';
  let body='',footer='';
  if(S.loadError){body=`<div class="error-screen"><h2>${t('잠시 연결을 확인해주세요','Let’s check the connection')}</h2><p>${esc(S.loadError)}</p><p class="small">${t('음식 목록과 집계를 위해 서버 연결이 필요해요.','The server is needed to load foods and submit counts.')}</p></div>`;footer=button(t('다시 연결','Try again'),'retry');}
  else if(S.screen==='start'){
    body=`<h1>${t('나의 부산 한 상','My Busan Table')}</h1><p class="m">${t('부산에서 먹은 맛으로<br>나만의 한 상을 차려요.','Discover Busan through its food.<br>Fill a table with your own tastes.')}</p>${emptyPlate()}<div class="callout small">${t('내 취향에 맞는 첫 음식부터 시작해요.<br>먹고, 기록하고, 친구와 나누는 부산의 맛과 정.','Start with a food that fits your preferences.<br>Try it, record it and share a taste of Busan.')}</div><p class="debug-banner">${esc(COPYRIGHT)}</p>`;
    footer=button(t('첫 음식 추천받기','Find my first food'),'quiz-start')+link(t('음식 사전 먼저 보기','Explore the food guide'),'dictionary')+(S.state?.completed?link(t('내 식탁 이어가기','Continue my table'),'table'):'');
  } else if(S.screen==='quiz') [body,footer]=quizPage();
  else if(S.screen==='recommendation') [body,footer]=recommendationPage();
  else if(S.screen==='dictionary') [body,footer]=dictionaryPage();
  else if(S.screen==='detail') [body,footer]=detailPage();
  else if(S.screen==='table') [body,footer]=tablePage();
  else if(S.screen==='proof') [body,footer]=proofPage();
  else if(S.screen==='goods') [body,footer]=goodsPage();
  else if(S.screen==='guide') [body,footer]=guidePage();
  else if(S.screen==='shared') [body,footer]=sharedPage();
  $('bd').innerHTML=body;$('ft').innerHTML=footer;
  $('bk').style.visibility=S.history.length||S.quiz>0&&S.screen==='quiz'||S.modal?'visible':'hidden';
  const nav=[['table',t('내 한 상','My table')],['dictionary',t('맛 사전','Food guide')],['guide',t('가이드','Guide')]];
  $('bottom').innerHTML=nav.map(([id,label])=>button(label,id,'',S.screen===id?'active':'')).join('');
  $('nv').innerHTML=[['my-start',t('시작','Start')],['quiz-start',t('취향 질문','Preferences')],['dictionary',t('음식 사전','Food guide')],['table',t('나의 한 상','My table')],['goods',t('굿즈 신청','Rewards')],['guide',t('이용 가이드','Guide')]].map(([id,label])=>button(label,id,'',S.screen===id?'on':'')).join('');
  $('sh').hidden=!S.modal;
  document.querySelectorAll('.hd,#bd,#ft,#bottom,.nav').forEach(el=>{el.inert=S.modal;});
  if(S.modal){$('shb').innerHTML=`<div class="sheet-head"><h2 id="sheet-title">${t('기록할 음식 고르기','Choose a food to record')}</h2>${button('×','close-modal','','icon-button')}</div><p class="small muted">${t('음식 선택을 기록하면 식탁이 채워져요. 사진은 기기에만 보관돼요.','Record your food choice to fill a place. Photos stay only on your device.')}</p>${filters()}${foodCards(true)}`;}
  else $('shb').innerHTML='';
  if(S.busy)document.querySelectorAll('.btn').forEach(el=>el.disabled=true);
}
function setDraft(fid,slot){
  if(S.draft?.preview)URL.revokeObjectURL(S.draft.preview);
  const old=S.state?.records.find(r=>r.slot===slot);
  S.slot=slot;S.selected=fid;S.merchants=[];S.merchantSearched=false;
  S.draft={food_id:fid,file:null,preview:'',file_kind:old?.file_kind||'photo',store_name:old?.store_name||'',store_address:old?.store_address||'',store_id:old?.store_id||'',merchant:old?.merchant||null,purchase_date:old?.purchase_date||'',amount_krw:String(old?.amount_krw??''),consent:false};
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
  if(S.answers.drink==='yes'&&!S.answers.adult){toast(t('성인 확인이 필요해요. 음식만 고르는 선택도 있어요.','Please confirm legal drinking age, or choose a food-only option.'));return;}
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
  const d=S.draft;if(!d.file||!d.consent||!d.store_name.trim()){toast(t('사진·가게명·저장 동의를 확인해주세요.','Add a local photo, restaurant name and consent.'));return;}
  const previous=S.state.records.find(r=>r.slot===S.slot);
  const rid=crypto.randomUUID();
  await LocalPhotos.put(rid,d.file);
  const payload={slot:S.slot,food_id:d.food_id,store_name:d.store_name,store_address:d.store_address,store_id:d.store_id,file_kind:d.file_kind,purchase_date:d.purchase_date,amount_krw:d.amount_krw.trim()?Number(d.amount_krw):null,consent:true};
  try{
    // The local adapter accepts our pre-saved photo ID; no request leaves this browser.
    payload.id=rid;
    S.state=await api('/api/records',{method:'POST',body:JSON.stringify(payload)});
  }catch(error){await LocalPhotos.remove(rid).catch(()=>{});throw error;}
  if(previous)await LocalPhotos.remove(previous.id).catch(()=>{});
  await hydrateLocalPhotos();
  URL.revokeObjectURL(d.preview);S.draft=null;S.history=S.history.filter(screen=>screen!=='proof');S.screen='table';S.modal=false;render();$('bd').scrollTop=0;
  toast(t('사진과 식탁을 이 기기에 저장했어요. 제출 전에는 집계되지 않아요.','Photo and table saved on this device. Submit your table to count it.'));
}
async function action(action,value){
  switch(action){
    case 'retry':location.reload();return;
    case 'back':back();return;
    case 'language':S.lang=S.lang==='ko'?'en':'ko';localStorage.setItem('matta-language',S.lang);render();return;
    case 'my-start':history.replaceState(null,'',location.pathname);go('start');return;
    case 'quiz-start':await ensureSession();S.quiz=0;go('quiz');return;
    case 'answer':{
      const q=questions()[S.quiz];if(q.key==='condition'){S.condition=value;if(value==='none'){S.answers.restrictions=[];S.answers.allergies=[];S.answers.other='';}}
      else S.answers[q.key]=q.key==='spice'?Number(value):value;
      if(q.key==='drink'&&value!=='yes')S.answers.adult=false;
      render();return;}
    case 'next':await nextQuestion();return;
    case 'dictionary':S.filter='all';S.search='';go('dictionary');return;
    case 'table':await ensureSession();S.state=await api('/api/state');await hydrateLocalPhotos();go('table');return;
    case 'guide':go('guide');return;
    case 'check-shop':if(S.shopQuery.trim().length<2){toast(t('가게명이나 주소를 두 글자 이상 입력해주세요.','Enter at least two characters of the restaurant name or address.'));return;}S.shopItems=(await api('/api/merchants?q='+encodeURIComponent(S.shopQuery.trim()))).items;S.shopSearched=true;render();return;
    case 'goods':await ensureSession();S.state=await api('/api/state');await hydrateLocalPhotos();go('goods');return;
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
      const result=await api('/api/merchants?q='+encodeURIComponent(S.draft.store_name.trim()));S.merchants=result.items;S.merchantSearched=true;render();return;}
    case 'merchant':{const m=S.merchants[Number(value)];S.draft.store_name=m.name;S.draft.store_address=m.address;S.draft.store_id=m.store_id;S.draft.merchant=m;S.merchantSearched=false;render();return;}
    case 'delete-record':if(confirm(t('이 자리의 사진과 기록을 삭제할까요?','Delete this photo and food record?'))){const deleted=S.state.records.find(r=>r.slot===Number(value));S.state=await api('/api/records/'+value,{method:'DELETE'});if(deleted)await LocalPhotos.remove(deleted.id);await hydrateLocalPhotos();go('table');}return;
    case 'submit-table':S.state=await DeviceTable.submit(networkApi);await hydrateLocalPhotos();toast(t('음식 5개의 집계를 제출했어요.','Your five food choices have been counted.'));return;
    case 'submit-reward':S.state=DeviceTable.demoReward();await hydrateLocalPhotos();render();return;
    case 'share':{
      const result=await api('/api/share',{method:'POST',body:JSON.stringify({message:S.shareMessage})});S.sharePath=new URL(result.path,location.origin).href;render();
      if(navigator.share){try{await navigator.share({title:t('나의 부산 한 상','My Busan Table'),text:S.shareMessage,url:S.sharePath});}catch(e){if(e.name!=='AbortError')toast(t('아래 링크를 복사해서 나눠주세요.','Copy the link below to share.'));}}
      else{const ok=await copyText(S.sharePath);toast(ok?t('식탁 링크를 복사했어요.','Table link copied.'):t('아래 링크를 복사해주세요.','Copy the link below.'));}return;}
    case 'delete-me':if(!S.state){toast(t('이 브라우저에 저장한 기록이 없어요.','There are no saved records in this browser.'));return;}if(confirm(t('사진·식탁·굿즈 신청 정보를 모두 삭제할까요? 되돌릴 수 없어요.','Delete all your images, table and reward request? This cannot be undone.'))){await api('/api/me',{method:'DELETE'});await LocalPhotos.clear();location.href='/';}return;
  }
}
document.addEventListener('click',async e=>{
  if(e.target===$('sh')){closeModal();return;}
  const el=e.target.closest('[data-action]');if(!el||el.disabled||S.busy)return;
  // Keep camera, native share and clipboard calls directly tied to user gestures.
  const immediate=['camera','album','save-device','answer','filter','language','back','close-modal','copy-order','share'];
  const showBusy=!immediate.includes(el.dataset.action);
  try{if(showBusy){S.busy=true;document.querySelectorAll('.btn').forEach(b=>b.disabled=true);}await action(el.dataset.action,el.dataset.value);}
  catch(error){toast(error.message);if(error.status===401){S.state=null;}}
  finally{if(showBusy){S.busy=false;render();}}
});
document.addEventListener('input',e=>{
  const el=e.target;
  if(el.dataset.bind==='other')S.answers.other=el.value;
  if(el.dataset.bind==='shareMessage')S.shareMessage=el.value;
  if(el.dataset.bind==='shop-query')S.shopQuery=el.value;
  if(el.dataset.bind==='food-search'){S.search=el.value;$('food-results').innerHTML=foodCards();}
  if(el.dataset.draft&&S.draft){S.draft[el.dataset.draft]=el.type==='checkbox'?el.checked:el.value;if(['store_name','store_address'].includes(el.dataset.draft)){S.draft.store_id='';S.draft.merchant=null;}const save=document.querySelector('[data-action="save-record"]');if(save)save.disabled=!S.draft.file||!S.draft.consent||!S.draft.store_name.trim();}
  if(el.dataset.reward)S.reward[el.dataset.reward]=el.type==='checkbox'?el.checked:el.value;
});
document.addEventListener('change',async e=>{
  const el=e.target;
  const toggle=(array,value,on)=>on?[...new Set([...array,value])]:array.filter(x=>x!==value);
  if(el.dataset.restriction)S.answers.restrictions=toggle(S.answers.restrictions,el.dataset.restriction,el.checked);
  if(el.dataset.allergy)S.answers.allergies=toggle(S.answers.allergies,el.dataset.allergy,el.checked);
  if(['adult','research_consent'].includes(el.dataset.bind))S.answers[el.dataset.bind]=el.checked;
  if(el.dataset.wish){if(el.checked&&S.reward.wishes.length>=2){el.checked=false;toast(t('최대 두 가지를 골라주세요.','Choose up to two designs.'));return;}S.reward.wishes=toggle(S.reward.wishes,el.dataset.wish,el.checked);}
  if(['camera-input','album-input'].includes(el.id)&&el.files?.[0]){
    try{S.busy=true;toast(t('사진을 준비하고 있어요.','Preparing your image…'));const blob=await compressImage(el.files[0]);if(S.draft.preview)URL.revokeObjectURL(S.draft.preview);S.draft.file=blob;S.draft.preview=URL.createObjectURL(blob);toast(t('사진을 선택했어요. 가게명과 동의를 확인하고 저장해주세요.','Photo selected. Add the restaurant and consent, then save.'));}
    catch(error){toast(error.message);}finally{S.busy=false;render();}
  }
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&S.modal)closeModal();if(e.key==='Tab'&&S.modal){const items=[...$('sh').querySelectorAll('button:not(:disabled),input')];if(!items.length)return;const first=items[0],last=items[items.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}});
async function boot(){
  try{
    S.foods=await api('/api/foods');
    try{S.state=await api('/api/state');await hydrateLocalPhotos();}catch(error){if(error.status!==401)throw error;}
    const shareToken=new URLSearchParams(location.search).get('table');
    if(shareToken){try{S.share=await api('/api/share/'+encodeURIComponent(shareToken));}catch{S.share=null;}S.screen='shared';}
    else if(S.state?.completed)S.screen='table';
    render();
  }catch(error){S.loadError=error.message;render();}
}
boot();
