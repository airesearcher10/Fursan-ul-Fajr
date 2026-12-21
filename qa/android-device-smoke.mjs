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
  const tabs = await (await fetch('http://127.0.0.1:9222/json/list', {signal:AbortSignal.timeout(2500),headers:{connection:'close'}})).json();
  const tab = tabs.find(t => t.type==='page' && t.url.startsWith(origin));
  if (!tab) throw Error('bundled WebView page not yet available');
  return await new Promise((resolve,reject) => {
    const ws = new WebSocket(tab.webSocketDebuggerUrl);
    const timer = setTimeout(() => { ws.close(); reject(Error('renderer timed out')); }, 3500);
    const end = (f,v) => { clearTimeout(timer); ws.close(); f(v); };
    ws.onopen = () => ws.send(JSON.stringify({id:1,method:'Runtime.evaluate',params:{expression,returnByValue:true,awaitPromise:true}}));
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
await poll('disposable emulator rooted and responsive',()=>{
 try { if(shell('id','-u')==='0')return true; adb('root'); } catch (_) {}
 return false;
});
adb('install','-r','qa/input/app-debug.apk');
shell('wm','size','1080x1920');
shell('wm','density','360');
shell('input','keyevent','82');
try { shell('cmd','overlay','enable-exclusive','--category','com.android.internal.systemui.navbar.gestural'); } catch {}
const gesture = shell('settings','get','secure','navigation_mode')==='2';
shell('svc','wifi','disable');
shell('svc','data','disable');
shell('cmd','connectivity','airplane-mode','enable');
assert.equal(shell('settings','get','global','airplane_mode_on'),'1');
for (const table of ['iptables','ip6tables']) {
  shell(table,'-w','-I','OUTPUT','1','!','-o','lo','-j','REJECT');
  shell(table,'-w','-C','OUTPUT','!','-o','lo','-j','REJECT');
}
const nativeFile='no_backup/worship-record-v1.json';
const disk = () => JSON.parse(shell('run-as',pkg,'cat',nativeFile));
const stopAndRelaunch = async () => {
  shell('am','force-stop',pkg);
  await poll('app process closed', () => {try{shell('pidof',pkg);return false;}catch{return true;}});
  openApp();await connect();await expectHome();
};
const prayer=(p,value)=>evaluate("(()=>{const e=document.querySelector('[data-prayer="+p+"]');e.value="+JSON.stringify(value)+";e.dispatchEvent(new Event('change',{bubbles:true}));return document.querySelector('[data-prayer="+p+"]').value})()");
const stateContains=text=>poll(text,async()=>String(await evaluate("document.querySelector('#record-status')?.textContent")).includes(text));
const legacyKey='fursan-al-ibadah-v1';
openApp();
await connect();
await expectHome();
assert.equal(await evaluate("typeof FursanRecords.postMessage"),'function');
const dt=await evaluate("document.querySelector('#day').value");
const legacy={version:1,days:{[dt]:{note:'آزمائشی پرانا ریکارڈ',prayers:{fajr:'onTime'}}}};
await evaluate('localStorage.setItem('+JSON.stringify(legacyKey)+','+JSON.stringify(JSON.stringify(legacy))+')');
shell('input','keyevent','3');
// Wait for the legacy Chromium store to flush as ordinary backgrounding would.
await wait(6500);
await stopAndRelaunch();
await stateContains('ڈیوائس پر محفوظ');
assert.equal(await evaluate("document.querySelector('[data-prayer=fajr]').value"),'onTime');
assert.equal(await evaluate('localStorage.getItem('+JSON.stringify(legacyKey)+')'),null);
assert.equal(disk().days[dt].note,'آزمائشی پرانا ریکارڈ');

assert.equal(await prayer('fajr','jamaat'),'jamaat');
await stateContains('ڈیوائس پر محفوظ');
// Important: no Home press or sleep after acknowledgement here.
await stopAndRelaunch();
assert.equal(await evaluate("document.querySelector('[data-prayer=fajr]').value"),'jamaat');
assert.equal(disk().days[dt].prayers.fajr,'jamaat');

shell('run-as',pkg,'chmod','500','no_backup');
try{
  assert.equal(await prayer('asr','onTime'),'onTime');
  await stateContains('تصدیق نہیں ہوئی');
  assert.equal(disk().days[dt].prayers.asr,undefined);
}finally{shell('run-as',pkg,'chmod','700','no_backup')}
await stopAndRelaunch();
assert.equal(await evaluate("document.querySelector('[data-prayer=asr]').value"),'');

const backup={version:1,days:{[dt]:{prayers:{fajr:'jamaat',dhuhr:'onTime'},note:'آزمائشی'} }};
const coded=Buffer.from(JSON.stringify(backup),'utf8').toString('base64');
assert.equal(await evaluate("(async()=>{const original=window.confirm;window.confirm=()=>true;try{window.fursanImportStart();window.fursanImportPart("+JSON.stringify(coded)+");await window.fursanImportFinish();return document.querySelector('[data-prayer=dhuhr]').value}finally{window.confirm=original}})()"),'onTime');
await stateContains('ڈیوائس پر محفوظ');
shell('input','keyevent','3');
await stopAndRelaunch();
assert.equal(await evaluate("document.querySelector('[data-prayer=dhuhr]').value"),'onTime');
console.log('Offline native migration, acknowledged-save abrupt kill, injected native save failure, and imported data restart passed.');
writeFileSync(evidence+'/durability-passed.json',JSON.stringify({api:36,apkSourceRun:50715988419,nativeLegacyMigration:true,acknowledgedSaveSurvivesImmediateKill:true,normalBackgroundAndRestart:true,failedSaveKeepsLastCommit:true,nativeImportBridgeRoundTrip:true},null,2)+'\n');
snap('01-today');
assert.equal(await evaluate("(()=>{document.querySelector('[data-tab=report]').click();return !!document.querySelector('[data-period]')})()"),true);
snap('02-report');
await evaluate("document.querySelector('[data-tab=today]').click()");
await expectHome();
assert.equal(await evaluate("(()=>{document.querySelector('a[href=\"./privacy.html\"]').click();return true})()"),true);
await expectPath('privacy.html');
console.log('Privacy opened; gesture mode: '+gesture);
if(gesture){
  shell('input','swipe','0','820','23','820','450');
  assert.equal(await evaluate('location.pathname'),'/assets/privacy.html','short cancelled gesture should leave privacy open');
  shell('input','swipe','0','820','350','820','350');
}else shell('input','keyevent','4');
try { await expectPath('index.html');await expectHome(); }
catch(e){
  const focus=shell('dumpsys','window').split('\n').filter(l=>l.includes('mCurrentFocus'));
  let pid='';try{pid=shell('pidof',pkg)}catch{}
  console.log(JSON.stringify({afterBackFocus:focus,appPid:pid}));
  throw e;
}
if(gesture) shell('input','swipe','0','820','350','820','350');
else shell('input','keyevent','4');
await poll('Android root Back returned focus away from the app',()=>{
  const focus = shell('dumpsys','window').split('\n').find(l=>l.includes('mCurrentFocus'));
  return Boolean(focus && !focus.includes(pkg) && !focus.includes('=null'));
});
const result={api:36,airplaneMode:true,guestIPv4AndIPv6EgressBlocked:true,coldLaunch:true,nativeLegacyMigration:true,acknowledgedSaveSurvivesImmediateKill:true,normalBackgroundAndRestart:true,failedSaveKeepsLastCommit:true,nativeImportBridgeRoundTrip:true,privacyBack:true,rootBack:true,backInput:gesture?'edge swipe, with short cancel check':'KEYCODE_BACK; gesture overlay unavailable',apkSourceRun:50715988419};
writeFileSync(evidence+'/smoke-result.json', JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result));
