/* brand.ai.vn – landing: hologram, hiệu ứng, điều hướng; biểu mẫu dùng BAI trong site.js */
(()=>{const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches,$=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const once=(el,fn,th=.35)=>!el?undefined:!('IntersectionObserver' in window)?fn():new IntersectionObserver((es,o)=>{if(es[0].isIntersecting){o.disconnect();fn()}},{threshold:th}).observe(el);
if(window.BAI)BAI.leadForm(document.getElementById('leadForm'));
 const nav=$('#nav');const onS=()=>nav.classList.toggle('solid',scrollY>30);addEventListener('scroll',onS,{passive:true});onS();
$$('.menu a').forEach(a=>a.addEventListener('click',()=>a.closest('details').open=false));

/* Hero words are already in HTML, so late script execution cannot reflow the headline.
   Below-fold headings retain their viewport reveal effect. */
if(!reduce)$$('.title,.title-l h2,.cta-box h2').forEach(el=>{el.classList.add('rise');once(el,()=>el.classList.add('in'),.3)});
/* Radar: demo results only, not live AI requests. */
const HIT=[true,false,false,true,false,false];
const chips=[...document.querySelectorAll('.hero .engines span')], tagsEl=$('#tags'), tagEls=[...tagsEl.children];
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const visible=el=>!document.hidden&&el.getBoundingClientRect().bottom>0&&el.getBoundingClientRect().top<innerHeight;
function showResult(i){const v=HIT[i], cls=v?'hit':'miss';tagEls[i].classList.add(cls);tagEls[i].querySelector('b').textContent=v?'✓':'×';if(chips[i])chips[i].classList.add(cls);}
const sweep=document.querySelector('.radar-sweep'),stage=tagsEl.parentElement,angles=[310,50,90,270,230,130];let elapsed=0,last=null,frame=0,cycleId=-1;
let stageOn=false;
function tick(t){frame=0;if(!stageOn||document.hidden){last=null;return}if(last!==null)elapsed+=Math.min(t-last,100);last=t;const id=Math.floor(elapsed/5400),angle=(elapsed%5400)/15;
if(id!==cycleId){cycleId=id;tagEls.forEach(e=>{e.classList.remove('hit','miss');e.querySelector('b').textContent=''});chips.forEach(e=>e.classList.remove('hit','miss'))}
sweep.style.transform='rotate('+angle+'deg)';angles.forEach((a,i)=>{if(angle>=a&&!tagEls[i].classList.contains('hit')&&!tagEls[i].classList.contains('miss'))showResult(i)});frame=requestAnimationFrame(tick)}
function sync(){const on=stageOn&&!document.hidden;stage.classList.toggle('radar-paused',!on);if(on&&!frame)frame=requestAnimationFrame(tick);else if(!on&&frame){cancelAnimationFrame(frame);frame=0;last=null}}
if(reduce){HIT.forEach((_,i)=>showResult(i));}else{
  // IntersectionObserver owns visibility; do not force a layout read on each animation frame.
  if('IntersectionObserver'in window){stageOn=visible(stage);new IntersectionObserver(es=>{stageOn=es[0].isIntersecting;sync()}).observe(stage);}
  else{const update=()=>{stageOn=visible(stage);sync()};addEventListener('scroll',update,{passive:true});addEventListener('resize',update,{passive:true});update();}
  document.addEventListener('visibilitychange',sync);sync();
}

/* Minh họa thụ động: nội dung luôn hiện; một nhịp animation ngắn mỗi lần vào viewport. */
const demoChat=$('#aichat');
if(demoChat&&!reduce&&'IntersectionObserver'in window){
 let demoOn=false;
 const syncDemo=()=>{demoChat.dataset.motion=demoOn&&!document.hidden?'running':'paused'};
 new IntersectionObserver(es=>{demoOn=es[0].isIntersecting&&es[0].intersectionRatio>=.2;syncDemo()},{threshold:.2}).observe(demoChat);
 document.addEventListener('visibilitychange',syncDemo);
}
/* Về đầu trang: nút không xuất hiện khi đang ở đầu, không chiếm layout. */
const topButton=$('#back-to-top');
if(topButton){
 const syncTop=()=>{const hide=scrollY<Math.max(320,innerHeight*.65);topButton.inert=hide;topButton.hidden=hide};
 addEventListener('scroll',syncTop,{passive:true});addEventListener('resize',syncTop,{passive:true});syncTop();
 topButton.addEventListener('click',()=>{
  const top=$('#top');if(top){top.setAttribute('tabindex','-1');top.focus({preventScroll:true});}
  window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
 });
}

/* Vệt sáng đi theo con trỏ trên mọi khung; khung hiện lần lượt khi cuộn tới */
if(matchMedia('(pointer:fine)').matches&&!reduce)$$('.fx').forEach(el=>{el.addEventListener('pointermove',e=>{const r=el.getBoundingClientRect();el.style.setProperty('--mx',(e.clientX-r.left)+'px');el.style.setProperty('--my',(e.clientY-r.top)+'px')});el.addEventListener('pointerleave',()=>{el.style.setProperty('--mx','-400px');el.style.setProperty('--my','-400px')})});
/* Dự phòng: khung đã nằm trong hoặc phía trên màn hình (nhảy cóc qua menu, vuốt nhanh) luôn được hiện, không bao giờ bị ẩn mãi */
const reveal=()=>{let left=0;document.querySelectorAll('.stag:not(.in),.rise:not(.in)').forEach(el=>{if(el.getBoundingClientRect().top<innerHeight*.95)el.classList.add('in');else left++});if(!left)removeEventListener('scroll',reveal)};
addEventListener('scroll',reveal,{passive:true});addEventListener('hashchange',()=>setTimeout(reveal,50));setTimeout(reveal,400);
if(!reduce)['.cards .card','.journey .step','.tower-list li','.pillars .pillar','.dl li'].forEach(sel=>{const items=$$(sel);if(!items.length)return;items.forEach((el,i)=>{el.classList.add('stag');el.style.transitionDelay=(i*80)+'ms'});once(items[0].parentElement,()=>items.forEach(el=>el.classList.add('in')),.15);items.forEach(el=>el.addEventListener('transitionend',()=>{el.style.transitionDelay=''},{once:true}))});
/* Thanh so sánh chạy tới giá trị khi cuộn tới */
const why=document.querySelector('.why');if(why){if(reduce)why.classList.add('on');else once(why,()=>why.classList.add('on'),.4)}
/* Tháp 6 lớp: lắp từ dưới lên khi cuộn tới; hàng và tầng sáng cùng nhau */
const tower=document.querySelector('.tower');if(tower){if(reduce)tower.classList.add('on');else { once(tower,()=>tower.classList.add('on'),.25); tower.classList.add('anim-ready'); }
  const hl=(n,on)=>tower.querySelectorAll(`[data-l="${n}"]`).forEach(e=>e.classList.toggle('hl',on));
  tower.querySelectorAll('[data-l]').forEach(e=>{const n=e.dataset.l;e.addEventListener('pointerenter',()=>hl(n,true));e.addEventListener('pointerleave',()=>hl(n,false));if(e.tagName==='LI'){e.tabIndex=0;e.addEventListener('focus',()=>hl(n,true));e.addEventListener('blur',()=>hl(n,false));e.addEventListener('keydown',ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();e.click()}});}e.addEventListener('click',()=>{tower.querySelectorAll('.hl').forEach(x=>x.classList.remove('hl'));hl(n,true)})})}
/* "Yêu cầu tư vấn ngay": cuộn mượt tới biểu mẫu rồi đặt con trỏ vào ô Họ tên */
$$('[data-focus]').forEach(a=>a.addEventListener('click',e=>{const f=document.querySelector('#dat-lich form');if(!f)return;e.preventDefault();
  f.scrollIntoView({behavior:reduce?'auto':'smooth',block:'center'});const inp=f.querySelector(`[name="${a.dataset.focus}"]`);setTimeout(()=>inp&&inp.focus({preventScroll:true}),reduce?0:700)}));
/* Mũi tên lướt thẻ trên điện thoại */
const cards=$('#cards');$$('.arrow').forEach(b=>b.addEventListener('click',()=>cards.scrollBy({left:(b.classList.contains('r')?1:-1)*cards.clientWidth*.82,behavior:'smooth'})));

/* "Nhận báo giá": cuộn tới biểu mẫu và chọn sẵn đúng gói */
$$('[data-package]').forEach(a=>a.addEventListener('click',e=>{const f=document.getElementById('leadForm');if(!f)return;e.preventDefault();
  const sel=f.elements.package;if(sel)sel.value=a.dataset.package;f.scrollIntoView({behavior:reduce?'auto':'smooth',block:'center'});
  setTimeout(()=>{const n=f.elements.name;n&&n.focus({preventScroll:true})},reduce?0:700)}));
/* Video giới thiệu: bấm khung nổi cạnh radar → trang tối nhẹ, popup YouTube (chỉ tải YouTube khi bấm; đóng là dừng video) */
{const btn=$('#vidOpen'),dlg=$('#vidDlg'),box=$('#vidFrame'),VID='3mWc29NqxW0';
 if(btn&&dlg&&box){
  const stop=()=>{box.innerHTML='';document.documentElement.classList.remove('vid-lock')}; // gỡ video ngay để tiếng dừng tức thì
  const close=()=>{stop();if(dlg.open)dlg.close()};
  btn.addEventListener('click',()=>{
    if(typeof dlg.showModal!=='function'){window.open('https://www.youtube.com/watch?v='+VID,'_blank','noopener');return}
    box.innerHTML='<iframe src="https://www.youtube-nocookie.com/embed/'+VID+'?autoplay=1&rel=0&playsinline=1" title="Video giới thiệu giải pháp AI Brand Readiness" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>';
    dlg.showModal();document.documentElement.classList.add('vid-lock')});
  $('#vidClose').addEventListener('click',close);
  dlg.addEventListener('click',e=>{if(e.target===dlg)close()});          // bấm vùng tối bên ngoài để đóng
  dlg.addEventListener('cancel',stop);                                    // phím Esc
  dlg.addEventListener('close',stop);
 }}
/* Biểu mẫu tư vấn: Turnstile + gửi về Khách tiềm năng (site.js) */

})();
