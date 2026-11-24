/* Composes five foods on-device. No DOM capture, upload, or personal profile fields. */
'use strict';
window.TableImage=(()=>{
  const positions=[[.3301,.2637],[.6299,.2637],[.2375,.5488],[.7225,.5488],[.48,.725]];
  const dimensions={width:1080,height:1440};
  function validate(records){
    if(records.length!==5||new Set(records.map(r=>r.slot)).size!==5||records.some(r=>!Number.isInteger(r.slot)||r.slot<0||r.slot>4))throw Error('FIVE_FOODS_REQUIRED');
  }
  function loadImage(src){
    if(!src||!(src.startsWith('/static/images/')||src.startsWith('blob:')))return Promise.resolve(null);
    return new Promise((resolve,reject)=>{const img=new Image(),timer=setTimeout(()=>reject(Error('IMAGE_LOAD_FAILED')),12000);img.onload=()=>{clearTimeout(timer);resolve(img);};img.onerror=()=>{clearTimeout(timer);reject(Error('IMAGE_LOAD_FAILED'));};img.src=src;});
  }
  function lines(ctx,value,x,y,maxWidth,lineHeight,maxLines=2){
    const chars=Array.from(String(value)),out=[];let line='';
    for(const c of chars){if(ctx.measureText(line+c).width>maxWidth&&line){out.push(line);line=c;}else line+=c;}
    if(line)out.push(line);
    out.slice(0,maxLines).forEach((text,i)=>{if(i===maxLines-1&&out.length>maxLines){while(text&&ctx.measureText(text+'…').width>maxWidth)text=text.slice(0,-1);text+='…';}ctx.fillText(text,x,y+i*lineHeight);});
  }
  function drawPhoto(ctx,img,x,y,size){
    const side=Math.min(img.naturalWidth,img.naturalHeight),sx=(img.naturalWidth-side)/2,sy=(img.naturalHeight-side)/2;
    ctx.save();ctx.beginPath();ctx.arc(x,y,size/2,0,Math.PI*2);ctx.clip();ctx.drawImage(img,sx,sy,side,side,x-size/2,y-size/2,size,size);ctx.restore();
    ctx.strokeStyle='#F9F8F4';ctx.lineWidth=7;ctx.beginPath();ctx.arc(x,y,size/2,0,Math.PI*2);ctx.stroke();
  }
  function bowl(ctx,x,y,name){
    ctx.fillStyle='#E7F0F3';ctx.beginPath();ctx.ellipse(x,y,103,77,0,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#4F7992';ctx.lineWidth=5;ctx.stroke();
    ctx.fillStyle='#A9C3D1';ctx.beginPath();ctx.ellipse(x,y-12,84,48,0,0,Math.PI*2);ctx.fill();ctx.fillStyle='#4F7992';ctx.font='600 24px sans-serif';lines(ctx,name,x,y,160,28,2);
  }
  async function create({records,foods,lang='en',message='',mode='illustrations',labels={}}){
    validate(records);
    if(document.fonts?.ready)await Promise.race([document.fonts.ready,new Promise(resolve=>setTimeout(resolve,2500))]);
    const catalog=new Map(foods.map(f=>[f.id,f])),sorted=records.slice().sort((a,b)=>a.slot-b.slot);
    const entries=sorted.map(r=>{const f=catalog.get(r.food_id),photo=mode==='photos'&&r.file_kind!=='receipt'&&r.image_url;return {r,f,photo,src:photo||f?.image||null,name:r.custom_name||f?.name?.[lang]||f?.name?.en||r.food_id};});
    const images=await Promise.all([loadImage('/static/images/table.png'),...entries.map(e=>loadImage(e.src))]);
    const canvas=document.createElement('canvas');Object.assign(canvas,dimensions);const ctx=canvas.getContext('2d');if(!ctx)throw Error('IMAGE_CREATE_FAILED');
    ctx.fillStyle='#F9F8F4';ctx.fillRect(0,0,1080,1440);
    ctx.fillStyle='#E7F0F3';ctx.beginPath();ctx.moveTo(0,1310);ctx.bezierCurveTo(320,1240,640,1410,1080,1300);ctx.lineTo(1080,1440);ctx.lineTo(0,1440);ctx.fill();
    ctx.textAlign='center';ctx.fillStyle='#4F7992';ctx.font='600 28px sans-serif';ctx.fillText('마따부산 · MATTABUSAN',540,65);
    ctx.fillStyle='#332C28';ctx.font='bold 60px "Noto Serif KR",serif';lines(ctx,labels.title||'My Busan Table',540,143,960,65,1);
    ctx.font='28px sans-serif';ctx.fillStyle='#4F7992';lines(ctx,message.trim()||labels.tagline||'A taste of Busan, shared with you.',540,194,920,36,2);
    const x=50,y=252,size=980;
    ctx.save();ctx.beginPath();ctx.arc(x+size*.492,y+size*.498,size*.455,0,Math.PI*2);ctx.clip();ctx.drawImage(images[0],x,y,size,size);ctx.restore();
    entries.forEach((e,index)=>{const p=positions[e.r.slot],cx=x+p[0]*size,cy=y+p[1]*size,img=images[index+1];
      if(img){if(e.photo)drawPhoto(ctx,img,cx,cy,245);else ctx.drawImage(img,cx-138,cy-138,276,276);}else bowl(ctx,cx,cy,e.name);
      ctx.fillStyle='#4F7992';ctx.beginPath();ctx.arc(cx-95,cy+88,20,0,Math.PI*2);ctx.fill();ctx.fillStyle='#fff';ctx.font='bold 24px sans-serif';ctx.fillText(String(e.r.slot+1),cx-95,cy+97);
    });
    ctx.fillStyle='#332C28';ctx.font='600 27px sans-serif';
    entries.forEach((e,i)=>{const x=i===4?540:(i%2?795:285),y=1231+Math.floor(i/2)*52;lines(ctx,`${i+1}. ${e.name}`,x,y,455,30,1);});
    ctx.font='22px sans-serif';ctx.fillStyle='#4F7992';ctx.fillText(`© ${new Date().getFullYear()} jisanhak_mattabusan_team2`,540,1400);
    const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('IMAGE_CREATE_FAILED')),'image/png'));
    return {blob,file:new File([blob],'my-busan-table.png',{type:'image/png'}),url:URL.createObjectURL(blob),...dimensions};
  }
  function canShare(file,nav=navigator){try{return !!(file&&nav.share&&nav.canShare?.({files:[file]}));}catch{return false;}}
  function nativeSend(file,title,text,nav=navigator){
    if(!canShare(file,nav))throw Error('IMAGE_SHARE_UNSUPPORTED');
    // Invoke immediately in the click task; assets and the File are already prepared.
    return nav.share({files:[file],title,text});
  }
  function download(result){const a=document.createElement('a');a.href=result.url;a.download='my-busan-table.png';document.body.append(a);a.click();a.remove();}
  return {create,canShare,nativeSend,download,validate,dimensions};
})();
