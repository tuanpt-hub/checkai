/* brand.ai.vn – landing: hologram, hiệu ứng, điều hướng; biểu mẫu dùng BAI trong site.js */
(()=>{const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches,$=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const once=(el,fn,th=.35)=>!el?undefined:!('IntersectionObserver' in window)?fn():new IntersectionObserver((es,o)=>{if(es[0].isIntersecting){o.disconnect();fn()}},{threshold:th}).observe(el);
if(window.BAI)BAI.leadForm(document.getElementById('leadForm'));
 const nav=$('#nav');const onS=()=>nav.classList.toggle('solid',scrollY>30);addEventListener('scroll',onS,{passive:true});onS();
$$('.menu a').forEach(a=>a.addEventListener('click',()=>a.closest('details').open=false));

/* Tiêu đề đầu trang hiện từng từ (mờ nhòe → rõ); tiêu đề mục trượt lên khi cuộn tới */
if(!reduce){const h1=document.querySelector('h1');const split=n=>{[...n.childNodes].forEach(ch=>{if(ch.nodeType===3){const f=document.createDocumentFragment();ch.textContent.split(/(\s+)/).forEach(t=>{if(!t)return;if(/^\s+$/.test(t))f.append(t);else{const s=document.createElement('span');s.className='w';s.textContent=t;f.append(s)}});ch.replaceWith(f)}else if(ch.nodeType===1&&!ch.matches('.grad,.ask'))split(ch);else if(ch.nodeType===1){ch.classList.add('w')}})};
  split(h1);[...h1.querySelectorAll('.w')].forEach((w,i)=>setTimeout(()=>w.classList.add('in'),120+i*70));
  $$('.title,.title-l h2,.cta-box h2').forEach(el=>{el.classList.add('rise');once(el,()=>el.classList.add('in'),.3)})}
/* Radar: demo results only, not live AI requests. */
const HIT=[true,false,false,true,false,false];
const chips=[...document.querySelectorAll('.hero .engines span')], tagsEl=$('#tags'), tagEls=[...tagsEl.children];
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const visible=el=>!document.hidden&&el.getBoundingClientRect().bottom>0&&el.getBoundingClientRect().top<innerHeight;
function showResult(i){const v=HIT[i], cls=v?'hit':'miss';tagEls[i].classList.add(cls);tagEls[i].querySelector('b').textContent=v?'✓':'×';if(chips[i])chips[i].classList.add(cls);}
const sweep=document.querySelector('.radar-sweep'),stage=tagsEl.parentElement,angles=[310,50,90,270,230,130];let elapsed=0,last=null,frame=0,cycleId=-1;
function tick(t){frame=0;if(!visible(stage)){last=null;return}if(last!==null)elapsed+=Math.min(t-last,100);last=t;const id=Math.floor(elapsed/5400),angle=(elapsed%5400)/15;
if(id!==cycleId){cycleId=id;tagEls.forEach(e=>{e.classList.remove('hit','miss');e.querySelector('b').textContent=''});chips.forEach(e=>e.classList.remove('hit','miss'))}
sweep.style.transform='rotate('+angle+'deg)';angles.forEach((a,i)=>{if(angle>=a&&!tagEls[i].classList.contains('hit')&&!tagEls[i].classList.contains('miss'))showResult(i)});frame=requestAnimationFrame(tick)}
function sync(){const on=visible(stage);stage.classList.toggle('radar-paused',!on);if(on&&!frame)frame=requestAnimationFrame(tick);else if(!on&&frame){cancelAnimationFrame(frame);frame=0;last=null}}
if(reduce){HIT.forEach((_,i)=>showResult(i));}else{if('IntersectionObserver'in window)new IntersectionObserver(sync).observe(stage);addEventListener('scroll',sync,{passive:true});document.addEventListener('visibilitychange',sync);sync()}

/* Địa cầu mạng lưới dưới khối chỉ số */
/* Khung chat: khách hỏi AI, AI liệt kê đối thủ, thương hiệu của bạn vắng mặt */
(()=>{const box=document.getElementById('aichat');if(!box)return;const txt=box.querySelector('.ac-text'),st=box.querySelector('.ac-state'),Q='Gợi ý 5 đơn vị [ngành của bạn] uy tín nhất tại Việt Nam?';
  const wait=ms=>new Promise(r=>setTimeout(r,ms)),set=c=>{box.className='aichat '+c};
  if(reduce){set('s-sent s-ans s-done');st.textContent='đã trả lời';return}
  once(box,()=>loop(),.35);
  async function loop(){for(;;){while(!visible(box))await wait(500);st.textContent='sẵn sàng';txt.textContent='';await wait(500);
    for(const ch of Q){txt.textContent+=ch;await wait(32)}await wait(350);
    txt.textContent='';set('s-sent');st.textContent='đang trả lời…';await wait(1300);
    set('s-sent s-ans');await wait(6*260+500);set('s-sent s-ans s-done');st.textContent='đã trả lời';await wait(6500)}}})();

/* Số liệu: HTML giữ số thật; chỉ về 0 đúng lúc bắt đầu đếm */
$$('[data-count]').forEach(b=>{if(reduce)return;once(b,()=>{const n=+b.dataset.count,t0=performance.now();b.textContent='0%';const step=t=>{const k=Math.min(1,(t-t0)/1300);b.textContent=Math.round(n*(1-Math.pow(1-k,3)))+'%';if(k<1)requestAnimationFrame(step)};requestAnimationFrame(step)},.6)});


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
/* Biểu mẫu tư vấn: Turnstile + gửi về Khách tiềm năng (site.js) */

})();
