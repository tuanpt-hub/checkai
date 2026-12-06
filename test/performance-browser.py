from playwright.sync_api import sync_playwright
import json, time
# Lab measurements, not field Core Web Vitals. Event Timing is a sampled interaction proxy.
with sync_playwright() as p:
    browser = p.chromium.launch()
    for path in ("/site/home.html", "/site/kiem-tra.html"):
        page = browser.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=1, is_mobile=True, has_touch=True)
        page.add_init_script("""window.lab={lcp:null,shifts:[],events:[]};
        for(const [type,fn] of [
        ['largest-contentful-paint',e=>window.lab.lcp=e.startTime],
        ['layout-shift',e=>{if(!e.hadRecentInput)window.lab.shifts.push({t:e.startTime,v:e.value})}],
        ['event',e=>{if(e.interactionId)window.lab.events.push({id:e.interactionId,duration:e.duration})}]]){
          try{new PerformanceObserver(l=>l.getEntries().forEach(fn)).observe({type,buffered:true,...(type==='event'?{durationThreshold:16}:{})})}catch{}
        }""")
        page.goto("http://localhost:3100"+path,wait_until="load")
        page.wait_for_timeout(2500)
        page.keyboard.press("Tab")
        page.keyboard.press("Enter")
        page.wait_for_timeout(700)
        data=page.evaluate("""()=>{let max=0,sum=0,first=-1,last=-1;
        for(const s of lab.shifts){if(first<0||s.t-last>1000||s.t-first>5000){first=s.t;sum=0}sum+=s.v;last=s.t;max=Math.max(max,sum)}
        return {lcpMs:lab.lcp,cls:max,interactionMaxMs:lab.events.length?Math.max(...lab.events.map(e=>e.duration)):null,interactionSamples:lab.events.length}}""")
        data["path"]=path
        data["targets"]={"lcpMs":2500,"cls":0.1,"interactionMaxMs":200}
        print(json.dumps(data))
        page.close()
    # Deterministic slow-JS case: block third-party fonts to isolate layout changes due to
    # script activation. Keep the regular lab samples above for overall performance.
    page=browser.new_page(viewport={"width":390,"height":844},device_scale_factor=1,is_mobile=True,has_touch=True)
    page.add_init_script("""window.heroLab={shifts:[],mutations:0};
    new PerformanceObserver(list=>list.getEntries().forEach(e=>{if(!e.hadRecentInput)heroLab.shifts.push({t:e.startTime,v:e.value,nodes:e.sources.map(s=>s.node?.className?.baseVal||String(s.node?.className||s.node?.nodeName||''))})})).observe({type:'layout-shift',buffered:true});
    document.addEventListener('DOMContentLoaded',()=>{const h=document.querySelector('.hero h1');if(h)new MutationObserver(records=>{heroLab.mutations+=records.filter(r=>r.type==='childList').length}).observe(h,{subtree:true,childList:true})});
    """)
    page.route("https://fonts.googleapis.com/**",lambda route:route.abort())
    page.route("https://fonts.gstatic.com/**",lambda route:route.abort())
    # Snapshot HTML before scripts run, then check the same headline after late execution.
    page.route("**/site/home.js*",lambda route:(time.sleep(1.5),route.continue_()))
    page.goto("http://localhost:3100/site/home.html",wait_until="load")
    page.wait_for_timeout(5600)
    data=page.evaluate("""()=>{let max=0,sum=0,first=-1,last=-1;for(const s of heroLab.shifts){if(first<0||s.t-last>1000||s.t-first>5000){first=s.t;sum=0}sum+=s.v;last=s.t;max=Math.max(max,sum)}
    const h=document.querySelector('.hero h1');return {cls:max,shifts:heroLab.shifts,words:h.querySelectorAll('.w').length,text:h.textContent.replace(/\\s+/g,' ').trim(),overflow:document.documentElement.scrollWidth>innerWidth}}""")
    print(json.dumps({"case":"delayed-landing-js-fonts-blocked",**data},ensure_ascii=False))
    assert data["words"]==11 and data["text"]=="Khi khách hàng hỏi AI, thương hiệu của bạn có được nhắc tên?"
    assert not data["overflow"]
    assert data["cls"]<=.1, data
    page.close()
    browser.close()
