import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import assert from 'node:assert/strict';

const pkg = 'pk.fursanulfajr.app';
const component = pkg + '/.MainActivity';
const origin = 'https://appassets.androidplatform.net/assets/';
const evidence = 'qa/evidence';
const adb = (...args) => execFileSync('adb', args, {timeout: 20000, maxBuffer: 15*1024*1024});
const shell = (...args) => adb('shell', ...args).toString('utf8').trim();
const poll = async (label, check) => {
  let recent;
  for (let i=0;i<30;i++) {
    try { const value = await check(); if(value) return value; } catch (e) { recent=e; }
    await wait(1000);
  }
  throw Error(label + ' not reached' + (recent ? ': ' + recent.message : ''));
};
const snap = (name) => writeFileSync(evidence + '/' + name + '.png', adb('exec-out','screencap','-p'));
const connect = async () => {
  const pid = await poll('WebView process', () => shell('pidof',pkg).split(/\s+/)[0]);
  adb('forward','tcp:9222','localabstract:webview_devtools_remote_'+pid);
};
const evaluate = async (expression, method='Runtime.evaluate', extra={}) => {
  const tabs = await (await fetch('http://127.0.0.1:9222/json/list', {signal:AbortSignal.timeout(2500),headers:{connection:'close'}})).json();
  const tab = tabs.find(t => t.type==='page' && t.url.startsWith(origin));
  if (!tab) throw Error('bundled WebView page not yet available');
  return await new Promise((resolve,reject) => {
    const ws = new WebSocket(tab.webSocketDebuggerUrl);
    const timer = setTimeout(() => { ws.close(); reject(Error('renderer timed out')); }, 3500);
    const end = (f,v) => { clearTimeout(timer); ws.close(); f(v); };
    ws.onopen = () => ws.send(JSON.stringify({id:1,method,params:method === 'Runtime.evaluate' ? {expression,returnByValue:true,awaitPromise:true} : extra}));
    ws.onerror = () => end(reject,Error('renderer socket failed'));
    ws.onmessage = (event) => {
      const response = JSON.parse(event.data);
      if(response.id!==1) return;
      const r=response.result;
      if(response.error || r?.exceptionDetails) end(reject,Error('renderer assertion failed'));
      else end(resolve,r?.result?.value);
    };
  });
};
const expectPath = name => poll(name, async()=>await evaluate('location.pathname')==='/assets/'+name);
const openApp = () => shell('am','start','-W','-a','android.intent.action.MAIN','-c','android.intent.category.LAUNCHER','-f','0x10200000','-n',component);
const expectHome = () => poll('Today view',async()=>await evaluate("!!document.querySelector('[data-prayer=fajr]')"));
const mode=process.argv[2], api=process.argv[3];
assert.equal(shell('getprop','ro.build.version.sdk'),api);
adb('install','-r','qa/input/app-debug.apk');
shell('wm','size','1080x1920');
shell('wm','density','360');
shell('input','keyevent','82');
const overlay=mode==='edge'?'com.android.internal.systemui.navbar.gestural':'com.android.internal.systemui.navbar.threebutton';
shell('cmd','overlay','enable-exclusive','--category',overlay);
const navigationMode=shell('settings','get','secure','navigation_mode');
if(mode==='edge')assert.equal(navigationMode,'2');
console.log('Actual system navigation mode '+navigationMode);
shell('input','keyevent','3');await wait(1000);openApp();await connect();await expectHome();
const privacyAnchor="document.querySelector('a[href=\"./privacy.html\"]')";
await evaluate(privacyAnchor+".scrollIntoView({block:'center'})");
const point=await evaluate("(()=>{const r="+privacyAnchor+".getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return {x,y,ratio:devicePixelRatio,hit:document.elementFromPoint(x,y)?.closest('a')?.getAttribute('href')}})()");
assert.equal(point.hit,'./privacy.html');
shell('uiautomator','dump','/sdcard/fursan-back-qa.xml');
const hierarchy=shell('cat','/sdcard/fursan-back-qa.xml');
const view=hierarchy.match(/class="android\.webkit\.WebView"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
if(!view) throw Error('No Android WebView rectangle in accessibility hierarchy');
const [,left,top,right,bottom]=view.map(Number);
const x=Math.round(left+point.x*point.ratio), y=Math.round(top+point.y*point.ratio);
assert(x>=left&&x<right&&y>=top&&y<bottom,'privacy coordinate inside the real Android WebView');
console.log('Privacy target taps Android display at '+x+','+y);
shell('input','tap',String(x),String(y));
await expectPath('privacy.html');
console.log('Privacy opened, API '+api+', mode '+mode+'.');
if(mode==='edge'){
 shell('input','swipe','1','820','23','820','450');
 assert.equal(await evaluate('location.pathname'),'/assets/privacy.html','short cancelled gesture should leave privacy open');
}
const systemBack=()=>mode==='edge'?shell('input','swipe','1','820','360','820','310'):shell('input','keyevent','4');
systemBack();
try {await expectPath('index.html');await expectHome()}
catch(e){
 try{console.log('Focus after Back: '+shell('dumpsys','window').split('\n').filter(l=>l.includes('mCurrentFocus')).join(' '))}catch(error){console.log('Emulator focus unavailable: '+error.message)}
 throw e;
}
console.log('Privacy Back returned to Today.');
const resumed=()=>shell('dumpsys','activity','activities').split('\n').filter(l=>/topResumedActivity|mResumedActivity/.test(l)).join(' ').trim();
await wait(1000);
console.log('Activity before root Back: '+resumed());
if(mode==='edge') shell('input','swipe','1078','820','720','820','310'); else systemBack();
await wait(1600);
console.log('Activity after root Back: '+resumed());
await poll('root Back leaves the foreground',()=>{
 const current=resumed();
 if(current && !/=null$/.test(current) && !current.includes(pkg)) return true;
 const focus=shell('dumpsys','window').split('\n').find(l=>l.includes('mCurrentFocus'));
 return Boolean(focus&&!focus.includes(pkg)&&!/=null/.test(focus));
});
console.log('Root Back returned to the system, API '+api+', mode '+mode+'.');
