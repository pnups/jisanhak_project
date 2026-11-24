'use strict';
window.PickupMap=(()=>{
  let map=null,markers=new Map();
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const words={
    title:['굿즈 수령 장소','Reward pickup locations','周边领取地点','グッズ受取場所'],
    candidate:['협의 전 후보','Proposed · not confirmed','候选 · 尚未确认','候補・未確定'],
    active:['수령처 확정','Confirmed location','已确认领取点','確定した受取場所'],
    warning:['현재 지도는 수령처 제안입니다. 기관과의 협의·운영 확정 전에는 이곳에서 굿즈를 받을 수 없어요.','This map shows proposed venues. Goods are not available here until the operators confirm the arrangements.','地图显示的是建议地点。与相关机构协商并确认运营前，无法在这些地点领取周边。','地図は受取候補地の提案です。各施設との協議・運営が確定するまで、ここでグッズを受け取ることはできません。'],
    filter:['장소 유형','Location type','地点类型','場所の種類'],all:['전체 장소','All locations','全部地点','すべての場所'],
    airport:['공항','Airport','机场','空港'],bus_terminal:['버스터미널','Bus terminals','客运站','バスターミナル'],ferry_terminal:['여객선 터미널','Ferry terminal','客轮码头','旅客船ターミナル'],public_office:['시청·구청','City / district offices','市政府、区政府','市役所・区役所'],metro:['주요 지하철역','Metro stations','主要地铁站','主な地下鉄駅'],
    focus:['지도에서 보기','Show on map','在地图上查看','地図で表示'],source:['장소 정보·출처','Venue information / source','地点信息及来源','施設情報・出典'],
    fallback:['지도를 불러오지 못했어요. 아래 장소 목록과 주소를 확인해주세요.','The map could not load. The list and addresses below are still available.','地图未能加载，请查看下方地点列表及地址。','地図を読み込めませんでした。下の一覧と住所をご確認ください。'],
    tiles:['지도 배경을 불러오지 못했어요. 장소 핀과 아래 주소로 확인해주세요.','Map tiles could not load. Venue pins and the addresses below are still available.','地图背景未能加载，仍可查看地点标记及下方地址。','背景地図を読み込めません。場所のピンと下の住所は確認できます。'],
    help:['핀이나 장소 이름을 누르면 위치가 표시돼요. 핀은 시설 대표 위치이며 세부 수령 부스는 미정이에요. 현재 위치나 길찾기는 사용하지 않아요.','Tap a pin or venue name to see its location. Pins mark facilities, not confirmed pickup booths. No geolocation or route search is used.','点击标记或地点名称查看位置，标记为设施代表位置，尚未确定领取柜台。不使用定位或路线搜索。','ピンや場所名を押すと位置を表示します。ピンは施設の代表位置で、受取ブースは未定です。現在地取得や経路検索は使いません。']
  };
  const label=(key,lang)=>words[key]?.[Math.max(0,['ko','en','zh','ja'].indexOf(lang))]||key;
  const name=(p,lang)=>p.name[lang]||p.name.en;
  function html(data,lang){
    return `<section class="pickup-section"><h3>${label('title',lang)}</h3>${data?.locations?.some(p=>p.status==='candidate')?`<div class="warning small">${label('warning',lang)}</div>`:''}<p class="tiny muted">${label('help',lang)}</p><label class="field" for="pickup-filter">${label('filter',lang)}</label><select id="pickup-filter">${['all','airport','bus_terminal','ferry_terminal','public_office','metro'].map(v=>`<option value="${v}">${label(v,lang)}</option>`).join('')}</select><p id="pickup-map-status" class="tiny muted" role="status"></p><div id="pickup-map" role="region" aria-label="${label('title',lang)}"></div><div id="pickup-list" class="pickup-list"></div></section>`;
  }
  function destroy(){if(map){map.remove();map=null;}markers.clear();}
  function mount(data,lang){
    const root=document.getElementById('pickup-map'),list=document.getElementById('pickup-list'),filter=document.getElementById('pickup-filter'),status=document.getElementById('pickup-map-status');if(!root||!list||!data?.locations)return;
    destroy();
    if(window.L){
      map=L.map(root,{scrollWheelZoom:false,attributionControl:true}).setView([35.19,129.025],11);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors'}).on('tileerror',()=>{status.textContent=label('tiles',lang);}).addTo(map);
    }else{root.hidden=true;status.textContent=label('fallback',lang);}
    function focus(id){const marker=markers.get(id);if(marker&&map){map.setView(marker.getLatLng(),14,{animate:false});marker.openPopup();root.scrollIntoView({block:'nearest',behavior:'smooth'});}list.querySelectorAll('.pickup-card').forEach(el=>{el.classList.toggle('selected',el.dataset.pickupId===id);});}
    function paint(){
      for(const m of markers.values())m.remove();markers.clear();
      const items=data.locations.filter(p=>filter.value==='all'||p.category===filter.value);
      list.innerHTML=items.map((p,i)=>`<article class="pickup-card" data-pickup-id="${escape(p.id)}"><button type="button" class="pickup-focus" data-pickup-focus="${escape(p.id)}" aria-label="${escape(label('focus',lang)+': '+name(p,lang))}"><span class="pickup-number">${i+1}</span><span><b>${escape(name(p,lang))}</b><small>${escape(p.address)}</small></span></button><span class="pickup-status ${p.status==='active'?'active':''}">${label(p.status==='active'?'active':'candidate',lang)}</span><a class="source" target="_blank" rel="noopener noreferrer" href="${escape(p.source_url)}">${label('source',lang)} ↗</a></article>`).join('');
      if(map){items.forEach((p,i)=>{const marker=L.marker([p.latitude,p.longitude],{icon:L.divIcon({className:'pickup-pin',html:`<span><b>${i+1}</b></span>`,iconSize:[30,38],iconAnchor:[15,38],popupAnchor:[0,-35]})}).addTo(map);marker.bindPopup(`<b>${escape(name(p,lang))}</b><p>${escape(p.address)}</p><small>${label(p.status==='active'?'active':'candidate',lang)}</small>`);marker.on('click',()=>list.querySelectorAll('.pickup-card').forEach(el=>el.classList.toggle('selected',el.dataset.pickupId===p.id)));markers.set(p.id,marker);});if(items.length)map.fitBounds(items.map(p=>[p.latitude,p.longitude]),{padding:[28,28],maxZoom:13,animate:false});}
    }
    filter.addEventListener('change',paint);list.addEventListener('click',event=>{const button=event.target.closest('[data-pickup-focus]');if(button)focus(button.dataset.pickupFocus);});
    paint();requestAnimationFrame(()=>{if(map&&root.isConnected)map.invalidateSize();});
  }
  return {html,mount,destroy};
})();
