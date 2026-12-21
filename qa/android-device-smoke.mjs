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
const evaluate = async (expression) => {
  const tabs = await (await fetch('http://127.0.0.1:9222/json/list', {signal:AbortSignal.timeout(2500)})).json();
  const tab = tabs.find(t => t.type==='page' && t.url.startsWith(origin));
  if (!tab) throw Error('bundled WebView page not yet available');
  return await new Promise((resolve,reject) => {
    const ws = new WebSocket(tab.webSocketDebuggerUrl);
    const timer = setTimeout(() => { ws.close(); reject(Error('renderer timed out')); }, 3500);
    const end = (f,v) => { clearTimeout(timer); ws.close(); f(v); };
    ws.onopen = () => ws.send(JSON.stringify({id:1,method:'Runtime.evaluate',params:{expression,returnByValue:true}}));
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
const openApp = () => shell('am','start','-W','-n',component);
const expectHome = () => poll('Today view',async()=>await evaluate("!!document.querySelector('[data-prayer=fajr]')"));
mkdirSync(evidence, {recursive:true});
assert.equal(shell('getprop','ro.build.version.sdk'),'36');
// This is a disposable Google APIs emulator. Radios can be off while the
// virtual Ethernet stays connected. Block guest egress but keep loopback
// and adb's host-side WebView inspection usable.
adb('root');
adb('wait-for-device');
assert.equal(shell('id','-u'),'0');
adb('install','-r','qa/input/app-debug.apk');
shell('wm','size','1080x1920');
shell('wm','density','360');
shell('input','keyevent','82');
shell('svc','wifi','disable');
shell('svc','data','disable');
shell('cmd','connectivity','airplane-mode','enable');
assert.equal(shell('settings','get','global','airplane_mode_on'),'1');
for (const table of ['iptables','ip6tables']) {
  shell(table,'-w','-I','OUTPUT','1','!','-o','lo','-j','REJECT');
  shell(table,'-w','-C','OUTPUT','!','-o','lo','-j','REJECT');
}
openApp();
await connect();
await expectHome();
const webViewOnlineHint = await evaluate('navigator.onLine');
assert.equal(await evaluate("(()=>{const el=document.querySelector('[data-prayer=fajr]');el.value='jamaat';el.dispatchEvent(new Event('change',{bubbles:true}));return document.querySelector('[data-prayer=fajr]').value})()"),'jamaat');
assert.equal(await evaluate("JSON.parse(localStorage.getItem('fursan-al-ibadah-v1')).days[document.querySelector('#day').value].prayers.fajr"),'jamaat');
// The separate immediate-kill run measured abrupt termination before
// WebView's asynchronous disk flush. Test an ordinary Home/close first.
shell('input','keyevent','3');
await wait(6500);
shell('am','force-stop',pkg);
await poll('app process closed', () => {try{shell('pidof',pkg);return false;}catch{return true;}});
openApp();
await connect();
await expectHome();
assert.equal(await evaluate("document.querySelector('[data-prayer=fajr]').value"),'jamaat');
snap('01-today');
assert.equal(await evaluate("(()=>{document.querySelector('[data-tab=report]').click();return !!document.querySelector('[data-period]')})()"),true);
snap('02-report');
await evaluate("document.querySelector('[data-tab=today]').click()");
await expectHome();
assert.equal(await evaluate("(()=>{document.querySelector('a[href=\"./privacy.html\"]').click();return true})()"),true);
await expectPath('privacy.html');
try { shell('cmd','overlay','enable-exclusive','--category','com.android.internal.systemui.navbar.gestural'); } catch {}
const gesture = shell('settings','get','secure','navigation_mode')==='2';
if(gesture){
  shell('input','swipe','0','820','23','820','450');
  assert.equal(await evaluate('location.pathname'),'/assets/privacy.html','short cancelled gesture should leave privacy open');
  shell('input','swipe','0','820','350','820','350');
}else shell('input','keyevent','4');
await expectPath('index.html');
await expectHome();
if(gesture) shell('input','swipe','0','820','350','820','350');
else shell('input','keyevent','4');
await poll('Android root Back returned focus away from the app',()=>{
  const focus = shell('dumpsys','window').split('\n').find(l=>l.includes('mCurrentFocus'));
  return Boolean(focus && !focus.includes(pkg) && !focus.includes('=null'));
});
const result={api:36,airplaneMode:true,guestIPv4AndIPv6EgressBlocked:true,webViewOnlineHint,coldLaunch:true,syntheticSaveAndRestartAfterHome:true,immediateForceStopNotCovered:true,privacyBack:true,rootBack:true,backInput:gesture?'edge swipe, with short cancel check':'KEYCODE_BACK; gesture overlay unavailable',apkSourceRun:50714443462};
writeFileSync(evidence+'/smoke-result.json', JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result));
