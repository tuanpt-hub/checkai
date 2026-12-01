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
/* ===== Hologram 3D vẽ bằng canvas: khối điểm sáng xoay trên bệ chiếu ===== */
function hologram(cv,opt){const cx=cv.getContext('2d');if(!cx)return {};let W,H,D,run=true,t0=performance.now(),mx=0,my=0;
  const N=opt.points,pts=[];for(let i=0;i<N;i++){const y=1-2*(i+.5)/N,r=Math.sqrt(1-y*y),a=i*2.39996;let x=Math.cos(a)*r,z=Math.sin(a)*r,yy=y;
    if(opt.shape==='brain'){yy=-Math.max(-.15,y)*.85;x*=1.12+.08*Math.sin(a*3);z*=.92}pts.push([x,yy,z])}
  const links=[];for(let i=0;i<N;i+=3)for(let j=i+1;j<Math.min(N,i+40);j++){const a=pts[i],b=pts[j];if((a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2<.045)links.push([i,j])}
  const size=()=>{D=Math.min(devicePixelRatio||1,2);W=cv.clientWidth;H=cv.clientHeight;cv.width=W*D;cv.height=H*D;cx.setTransform(D,0,0,D,0,0)};size();addEventListener('resize',()=>{size();schedule()});
  cv.parentElement.addEventListener('pointermove',e=>{const r=cv.getBoundingClientRect();if(!r.width||!r.height)return;mx=(e.clientX-r.left)/r.width-.5;my=(e.clientY-r.top)/r.height-.5});
  let raf=0;const schedule=()=>{if(!raf&&run&&!document.hidden)raf=requestAnimationFrame(draw)};
   if('IntersectionObserver' in window)new IntersectionObserver(es=>{run=es[0].isIntersecting;if(run)schedule();else if(raf){cancelAnimationFrame(raf);raf=0}}).observe(cv);
   document.addEventListener('visibilitychange',()=>{if(document.hidden&&raf){cancelAnimationFrame(raf);raf=0}else schedule()});
  const img=cv.parentElement.querySelector('.holo-img');
  function draw(now){raf=0;if(!run||document.hidden||!W||!H)return;const t=reduce?0:(now-t0)/1000,c={x:W/2,y:H*opt.cy},R=Math.min(W,H)*opt.r;cx.clearRect(0,0,W,H);
    if(img&&img.isConnected&&img.complete&&img.naturalWidth){opt.after&&opt.after(cx,c,R,t);if(!reduce)schedule();return}
    // cột sáng từ bệ chiếu
    const bx=c.x,by=c.y+R*opt.base;const beam=cx.createLinearGradient(0,by,0,c.y-R);beam.addColorStop(0,'rgba(63,208,255,.32)');beam.addColorStop(1,'rgba(63,208,255,0)');
    cx.fillStyle=beam;cx.beginPath();cx.moveTo(bx-R*.9,by);cx.lineTo(bx+R*.9,by);cx.lineTo(bx+R*.35,c.y-R*1.1);cx.lineTo(bx-R*.35,c.y-R*1.1);cx.fill();
    // bệ chiếu: các vòng elip sáng
    for(let k=4;k>=0;k--){const rx=R*(1.05+k*.17),ry=rx*.2;cx.strokeStyle=`rgba(${k%2?'63,208,255':'30,107,255'},${.75-k*.13})`;cx.lineWidth=k===0?2.5:1.2;cx.shadowBlur=k===0?22:0;cx.shadowColor='#3FD0FF';
      cx.beginPath();cx.ellipse(bx,by+k*4,rx,ry,0,0,7);cx.stroke()}cx.shadowBlur=0;
    const plate=cx.createRadialGradient(bx,by,0,bx,by,R*1.1);plate.addColorStop(0,'rgba(63,208,255,.45)');plate.addColorStop(1,'rgba(30,107,255,0)');cx.fillStyle=plate;cx.beginPath();cx.ellipse(bx,by,R*1.1,R*.22,0,0,7);cx.fill();
    // hào quang lõi
    const glow=cx.createRadialGradient(c.x,c.y,0,c.x,c.y,R*1.6);glow.addColorStop(0,'rgba(80,140,255,.45)');glow.addColorStop(.5,'rgba(30,90,255,.12)');glow.addColorStop(1,'rgba(30,90,255,0)');cx.fillStyle=glow;cx.fillRect(0,0,W,H);
    // khối điểm xoay 3D
    const ay=t*.35+mx*.8,ax=-.25+my*.5,cs=Math.cos(ay),sn=Math.sin(ay),ca=Math.cos(ax),sa=Math.sin(ax),P=pts.map(p=>{let x=p[0]*cs+p[2]*sn,z=-p[0]*sn+p[2]*cs,y=p[1];const y2=y*ca-z*sa,z2=y*sa+z*ca;const s=1/(1.9-z2*.6);return [c.x+x*R*s*1.5,c.y+y2*R*s*1.5,z2]});
    cx.lineWidth=.7;for(const [i,j] of links){const a=P[i],b=P[j],d=(a[2]+b[2])/2;cx.strokeStyle=`rgba(90,170,255,${.08+(d+1)*.14})`;cx.beginPath();cx.moveTo(a[0],a[1]);cx.lineTo(b[0],b[1]);cx.stroke()}
    for(let i=0;i<P.length;i++){const p=P[i],d=(p[2]+1)/2,hot=opt.hot&&i%37===0;cx.fillStyle=hot?`rgba(255,180,120,${.5+d*.5})`:`rgba(${140+d*100|0},${200+d*55|0},255,${.25+d*.7})`;
      const s=hot?2.6:1+d*1.4;cx.fillRect(p[0]-s/2,p[1]-s/2,s,s)}
    // vòng quỹ đạo
    cx.strokeStyle='rgba(63,208,255,.35)';cx.lineWidth=1;cx.setLineDash([2,6]);cx.beginPath();cx.ellipse(c.x,c.y,R*1.45,R*.42,-.18,0,7);cx.stroke();cx.setLineDash([]);
    opt.after&&opt.after(cx,c,R,t);
    if(!reduce)schedule()}
  schedule();return {}}

/* Hero: 6 AI quay quanh lõi; nhãn sáng xanh khi được nhắc, hồng khi vắng mặt */
const AI=['ChatGPT','Gemini','Claude','Grok','DeepSeek','Perplexity'],HIT=[true,false,false,true,false,false],res=AI.map(()=>null);
const chips=[...document.querySelectorAll('.hero .engines span')];const tagsEl=$('#tags');/* Logo chính thức của từng hãng (data URI); hãng chưa có logo thì hiện tên chữ */
const LOGO={ChatGPT:'/site/assets/ai/chatgpt.png',Gemini:'/site/assets/ai/gemini.png',Claude:'/site/assets/ai/claude.png',Grok:'/site/assets/ai/grok.png',DeepSeek:'/site/assets/ai/deepseek.png',Perplexity:'/site/assets/ai/perplexity.png'};
tagsEl.innerHTML=AI.map(n=>LOGO[n]?`<span class="tag logo" title="${n}"><img src="${LOGO[n]}" alt="${n}" width="26" height="26"><b></b></span>`:`<span class="tag">${n}<b></b></span>`).join('');const tagEls=[...tagsEl.children],tally=$('#tally');
hologram($('#hcv'),{points:1100,r:.235,cy:.335,base:1.45,shape:'sphere',hot:true,after:(cx,c,R,t)=>{
  AI.forEach((n,i)=>{const a=t*.25+i*Math.PI/3,x=c.x+Math.cos(a)*R*1.45,y=c.y+Math.sin(a)*R*.42*1+(-Math.sin(.18))*Math.cos(a)*R*1.45*.18;
    const front=Math.sin(a)>0,col=res[i]===true?'63,208,255':res[i]===false?'255,95,184':'160,190,255';
    cx.fillStyle=`rgba(${col},${front?1:.55})`;cx.shadowBlur=res[i]!=null?16:6;cx.shadowColor=`rgb(${col})`;cx.beginPath();cx.arc(x,y,front?5:3.5,0,7);cx.fill();cx.shadowBlur=0;
    const el=tagEls[i];el.style.left=(x/cx.canvas.clientWidth*100)+'%';el.style.top=(y/cx.canvas.clientHeight*100)+'%';el.style.transform=`translate(-50%,${front?'14px':'-140%'})`;el.style.opacity=front?1:.6;el.style.zIndex=front?2:1})}});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const visible=el=>!document.hidden&&el.getBoundingClientRect().bottom>0&&el.getBoundingClientRect().top<innerHeight;
async function cycle(){for(;;){while(!visible(tagsEl.parentElement))await wait(500);res.fill(null);tagEls.forEach(e=>{e.classList.remove('hit','miss');e.querySelector('b').textContent=''});chips.forEach(c=>c.className='');tally.textContent='0/6';await wait(1200);let h=0;
  for(let i=0;i<6;i++){await wait(900);res[i]=HIT[i];const e=tagEls[i];e.classList.add(HIT[i]?'hit':'miss');if(chips[i])chips[i].className=HIT[i]?'hit':'miss';e.querySelector('b').textContent=HIT[i]?'✓':'✕';if(HIT[i])h++;tally.textContent=`${h}/${i+1}`}
  tally.textContent=`${h}/6`;await wait(4500)}}
if(reduce){HIT.forEach((v,i)=>{res[i]=v;if(chips[i])chips[i].className=v?'hit':'miss';tagEls[i].classList.add(v?'hit':'miss');tagEls[i].querySelector('b').textContent=v?'✓':'✕'});tally.textContent='2/6'}else cycle();

/* Địa cầu mạng lưới dưới khối chỉ số */
/* Khung chat: khách hỏi AI, AI liệt kê đối thủ, thương hiệu của bạn vắng mặt */
(()=>{const box=document.getElementById('aichat');if(!box)return;const txt=box.querySelector('.ac-text'),st=box.querySelector('.ac-state'),Q='Gợi ý 5 đơn vị [ngành của bạn] uy tín nhất tại Việt Nam?';
  const wait=ms=>new Promise(r=>setTimeout(r,ms)),set=c=>{box.className='aichat '+c};
  if(reduce){set('s-sent s-ans s-done');return}
  once(box,()=>loop(),.35);
  async function loop(){for(;;){while(!visible(box))await wait(500);set('');st.textContent='sẵn sàng';txt.textContent='';await wait(500);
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
  tower.querySelectorAll('[data-l]').forEach(e=>{const n=e.dataset.l;e.addEventListener('pointerenter',()=>hl(n,true));e.addEventListener('pointerleave',()=>hl(n,false));e.addEventListener('click',()=>{tower.querySelectorAll('.hl').forEach(x=>x.classList.remove('hl'));hl(n,true)})})}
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
