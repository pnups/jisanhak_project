/* One geometry for five drawn stars and ten half-star hit regions. */
'use strict';
window.RatingControl=(()=>{
  const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
  function valueAt(clientX,left,width){
    if(!Number.isFinite(clientX)||!Number.isFinite(left)||!Number.isFinite(width)||width<=0)return null;
    return clamp(Math.ceil(clamp((clientX-left)/width,0,1)*10)/2,.5,5);
  }
  const fillAt=(value,index)=>clamp((Number(value)||0)-index,0,1)*100;
  const path='M50 5 L63.2 32.3 L93.8 36.8 L71.5 58.4 L76.8 89 L50 74.6 L23.2 89 L28.5 58.4 L6.2 36.8 L36.8 32.3 Z';
  function stars(value){
    return Array.from({length:5},(_,i)=>`<svg class="rating-star" viewBox="0 0 100 100" aria-hidden="true" focusable="false"><defs><clipPath id="rating-clip-${i}"><rect data-rating-fill x="0" y="0" width="${fillAt(value,i)}" height="100"/></clipPath></defs><path class="rating-star-empty" d="${path}"/><path class="rating-star-full" d="${path}" clip-path="url(#rating-clip-${i})"/></svg>`).join('');
  }
  function paint(control,value){
    control.querySelectorAll('[data-rating-fill]').forEach((rect,i)=>rect.setAttribute('width',fillAt(value,i)));
  }
  function bind(control,onValue){
    if(control.dataset.ratingBound)return;
    control.dataset.ratingBound='true';let pointer=null;
    const update=e=>{const r=control.getBoundingClientRect();const value=valueAt(e.clientX,r.left,r.width);if(value!==null)onValue(value);};
    control.addEventListener('pointerdown',e=>{
      if(e.button!==0||pointer!==null)return;
      if(e.pointerType==='mouse')e.preventDefault();
      pointer=e.pointerId;control.setPointerCapture(pointer);
      control.querySelector('input')?.focus({preventScroll:true});update(e);
    });
    control.addEventListener('pointermove',e=>{if(e.pointerId===pointer)update(e);});
    control.addEventListener('pointerup',e=>{
      if(e.pointerId!==pointer)return;update(e);
      if(control.hasPointerCapture(pointer))control.releasePointerCapture(pointer);pointer=null;
    });
    control.addEventListener('pointercancel',()=>{pointer=null;});
    control.addEventListener('lostpointercapture',()=>{pointer=null;});
  }
  return {valueAt,fillAt,stars,paint,bind};
})();
