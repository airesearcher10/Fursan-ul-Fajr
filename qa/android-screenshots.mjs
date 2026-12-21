import {execFileSync} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import assert from 'node:assert/strict';
const pkg='pk.fursanulfajr.app',origin='https://appassets.androidplatform.net/assets/index.html',output='qa/screens';
const adb=(...a)=>execFileSync('adb',a,{timeout:20000,maxBuffer:20*1024*1024}).toString().trim();
const shell=(...a)=>adb('shell',...a);
const poll=async(label,check)=>{
 let detail='';
 for(let i=0;i<30;i++){try{const v=await check();if(v)return v}catch(e){detail=e.message}await wait(500)}
 throw Error(label+' not ready: '+detail);
};
const call=async(method,params={})=>{
 const tabs=await(await fetch('http://127.0.0.1:9222/json/list',{signal:AbortSignal.timeout(2500),headers:{connection:'close'}})).json();
 const tab=tabs.find(t=>t.type==='page'&&t.url===origin);
 if(!tab)throw Error('app WebView page not ready');
 return await new Promise((resolve,reject)=>{
  const ws=new WebSocket(tab.webSocketDebuggerUrl);
  const done=(f,v)=>{clearTimeout(timer);ws.close();f(v)};
  const timer=setTimeout(()=>done(reject,Error('CDP timeout: '+method)),10000);
  ws.onopen=()=>ws.send(JSON.stringify({id:1,method,params}));
  ws.onerror=()=>done(reject,Error('WebView debugger error'));
  ws.onmessage=e=>{const r=JSON.parse(e.data);if(r.id===1){if(r.error||r.result?.exceptionDetails)done(reject,Error(r.error?.message||'page script error'));else done(resolve,r.result)}};
 });
};
const evaluate=async expression=>(await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true})).result.value;
const ensure=async title=>{
 const q=JSON.stringify(title);
 await poll(title,()=>evaluate("document.visibilityState==='visible' && Array.from(document.querySelectorAll('main h2')).some(x=>x.textContent.trim()==="+q+" && x.getBoundingClientRect().width>0 && getComputedStyle(x).visibility==='visible')"));
 await evaluate("(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return true})()");
 const actual=await evaluate("Array.from(document.querySelectorAll('main h2')).map(x=>x.textContent.trim())");
 assert.ok(actual.includes(title));
 return actual;
};
const shot=async(name,head)=>{
 const headings=await ensure(head);
 const packet=await call('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false});
 const bytes=Buffer.from(packet.data,'base64');
 assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);
 assert.ok(width>=320&&height>=320&&Math.max(width,height)<=2*Math.min(width,height));
 assert.ok(bytes.length>15000);
 writeFileSync(output+'/'+name+'.png',bytes);
 return {name,headings,width,height,sha256:createHash('sha256').update(bytes).digest('hex')};
};
mkdirSync(output,{recursive:true});
assert.equal(shell('getprop','ro.build.version.sdk'),'36');
adb('install','-r','qa/input/app-debug.apk');
shell('wm','size','1080x1920');
shell('wm','density','360');
shell('input','keyevent','82');
shell('am','start','-W','-n',pkg+'/.MainActivity');
const pid=await poll('app process',()=>shell('pidof',pkg).split(/\s+/)[0]);
adb('forward','tcp:9222','localabstract:webview_devtools_remote_'+pid);
await ensure('روزانہ محاسبہ');
await evaluate("(()=>{const d=document.querySelector('[data-prayer=fajr]');d.value='jamaat';d.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
await poll('synthetic local acknowledgement',()=>evaluate("document.querySelector('#record-status')?.textContent.includes('ڈیوائس پر محفوظ')"));
const files=[await shot('01-today','روزانہ محاسبہ')];
await evaluate("document.querySelector('[data-tab=report]').click(); true");
files.push(await shot('02-report','عبادات کا جائزہ'));
assert.notEqual(files[0].sha256,files[1].sha256);
writeFileSync(output+'/capture-proof.json',JSON.stringify({apkSourceRun:50715988419,appCommit:'35288750152c5c066c6ddd6fcf8a78464b5f00d7',api:36,method:'CDP Page.captureScreenshot inside the installed APK WebView',synthetic:true,files},null,2)+'\n');
console.log(JSON.stringify(files));
