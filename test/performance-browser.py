from playwright.sync_api import sync_playwright
import json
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
    browser.close()
