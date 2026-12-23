'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {test}=require('node:test');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const key='fursan-al-ibadah-v1';
const today='2026-12-23', yesterday='2026-12-22';

async function boot({native=false}={}){
 const handlers={},pending=[];
 const seed=JSON.stringify({version:1,days:{[today]:{prayers:{fajr:'jamaat'},quran:2}}});
 const store=new Map(native?[]:[[key,seed]]);
 let nativeBytes=native?seed:null;
 const bridge=native?{postMessage(message){
  const {id,op,value}=JSON.parse(message);
  if(op==='read'){bridge.onmessage({data:JSON.stringify({id,status:'ok',value:nativeBytes})});return}
  assert.equal(op,'save');pending.push({id,value});
 }}:undefined;
 const body={id:'body',dataset:{}};
 const doc={activeElement:body};
 const details=[];doc.querySelectorAll=s=>s==='.prayer-entry[open]'?details.filter(x=>x.open):[];
 const caches={'#nav':'','#app':''};
 const nodes=new Map();
 for(const root of ['#nav','#app']){
  nodes.set(root,{get innerHTML(){return caches[root]},set innerHTML(value){caches[root]=value;doc.activeElement=body;}});
 }
 doc.querySelector=function(s){
  if(nodes.has(s))return nodes.get(s);
  if(s==='#restore'||s==='#record-status'||s==='#notice'){
   const n={addEventListener(){}};nodes.set(s,n);return n;
  }
  const a=s.match(/^#(nav|app) \[data-(tab|action)="([\w-]+)"\]$/);
  const isDay=s==='#day',summary=s.match(/^#pr-([a-z]+)$/);
  const parent=isDay||summary?'#app':a?'#'+a[1]:null;
  if(!parent)return null;
  const target=isDay?'id="day"':summary?'id="pr-'+summary[1]+'"':'data-'+a[2]+'="'+a[3]+'"';
  const tag=(caches[parent].match(/<(?:button|input|summary)[^>]*>/g)||[]).find(mark=>mark.includes(target));
  if(!tag)return null;
  const node={id:isDay?'day':summary?'pr-'+summary[1]:'',dataset:isDay||summary?{}:{[a[2]]:a[3]},disabled:/\sdisabled(?:\s|>)/.test(tag),focus(){doc.activeElement=this},closest(){return this}};
  return node;
 };
 doc.addEventListener=(event,fn)=>{handlers[event]=fn};
 class Clock extends Date{constructor(...args){super(...(args.length?args:[today+'T12:00:00']))}}
 const ctx=vm.createContext({Date:Clock,window:{scrollTo(){},...(native?{FursanRecords:bridge,FursanAndroid:{}}:{})},document:doc,localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},navigator:{},setTimeout(){return 1},clearTimeout(){},setInterval(){}});
 vm.runInContext(script,ctx); await vm.runInContext('recordsReady',ctx);
 return {doc,store,view:()=>caches['#app'],nav:()=>caches['#nav'],
  nativeBytes:()=>nativeBytes,pending,toast:()=>doc.querySelector('#notice').textContent,
  finishSave:status=>{assert(pending.length);const {id,value}=pending.shift();if(status==='ok')nativeBytes=value;bridge.onmessage({data:JSON.stringify({id,status})})},
  choose:(p,status)=>{const node={dataset:{prayerChoice:p,prayerStatus:status},closest(){return this}};return handlers.click({target:node})},
  makeDetails:p=>{const item={open:true,matches(){return this.open},querySelector(){return doc.querySelector('#pr-'+p)}};details.push(item);return item;},
  toggle:opened=>handlers.toggle({target:opened}),escape:opened=>handlers.keydown({key:'Escape',target:{closest:()=>opened},preventDefault(){}}),
  click:async s=>{const node=doc.querySelector(s);assert(node,'Missing control: '+s);node.focus();await handlers.click({target:node});},
  selected:()=>vm.runInContext('selected',ctx),prayer:p=>vm.runInContext('prayer('+JSON.stringify(p)+',Object.fromEntries(allP)['+JSON.stringify(p)+'],get())',ctx)};
}

test('All nine destinations remain available in the narrow-screen grid',async()=>{
 const app=await boot();
 assert.equal((app.nav().match(/<button data-tab=/g)||[]).length,9);
 assert.match(html,/@media\(max-width:640px\)\{\s*nav\{display:grid;grid-template-columns:repeat\(3,minmax\(0,1fr\)\);gap:5px;overflow:visible\}/);
 assert.match(html,/nav button\{min-width:0;min-height:44px;white-space:normal/);
 assert.match(html,/\.datebar \.actions input\{width:100%;min-width:0/);
});

test('Keyboard navigation retains focus and marks the new destination active',async()=>{
 const app=await boot();
 await app.click('#nav [data-tab="qada"]');
 assert.deepEqual(app.doc.activeElement.dataset,{tab:'qada'});
 assert.match(app.nav(),/data-tab="qada" class="active" aria-current="page"/);
 assert.match(app.view(),/قضائے صلوات/);
 await app.click('#nav [data-tab="calendar"]');
 assert.deepEqual(app.doc.activeElement.dataset,{tab:'calendar'});
 assert.match(app.view(),/aria-label="پچھلا مہینہ"/);
 assert.match(app.view(),/aria-label="اگلا مہینہ"/);
 await app.click('#app [data-action="month-prev"]');
 assert.deepEqual(app.doc.activeElement.dataset,{action:'month-prev'});
 await app.click('#app [data-action="month-next"]');
 assert.deepEqual(app.doc.activeElement.dataset,{action:'month-prev'},'If next month is disabled, focus goes to previous month');
});

test('Previous day then next returns to today without changing stored prayers',async()=>{
 const app=await boot(), before=app.store.get(key);
 assert.match(app.view(),/aria-label="پچھلا دن"/);
 assert.match(app.view(),/aria-label="تاریخ منتخب کریں"/);
 assert.match(app.view(),/aria-label="اگلا دن"/);
 assert.match(app.view(),/aria-label="آج کی تاریخ منتخب کریں"/);
 await app.click('#app [data-action="prev"]');
 assert.equal(app.selected(),yesterday);assert.deepEqual(app.doc.activeElement.dataset,{action:'prev'});
 await app.click('#app [data-action="next"]');
 assert.equal(app.selected(),today);assert.equal(app.doc.activeElement.id,'day');
 assert.equal(app.store.get(key),before);
 assert.match(app.view(),/status-jamaat/);
});

test('Daily controls are distinctively named in Urdu, without changing the data options',async()=>{
 const app=await boot();
 for(const label of ['تلاوت کم کریں','تلاوت بڑھائیں','ذکر کم کریں','ذکر بڑھائیں','روزہ','ذاتی محاسبہ'])assert.ok(app.view().includes('aria-label="'+label+'"'),label);
 const prayer=app.prayer('fajr');
 assert.match(prayer,/باجماعت ادا/);assert.match(prayer,/وقت میں ادا/);
 const witr=app.prayer('witr');
 assert.doesNotMatch(witr,/(?:value|data-prayer-status)="jamaat"/);
 assert.equal(JSON.parse(app.store.get(key)).days[today].prayers.fajr,'jamaat');
});

test('Opening one prayer closes another, Escape closes choices, and disclosure itself saves nothing',async()=>{
 const app=await boot(),before=app.store.get(key);
 assert.equal((app.view().match(/<details class="prayer-entry" name="prayer-entry">/g)||[]).length,6);
 assert.doesNotMatch(app.view(),/<details class="prayer-entry"[^>]*\sopen[\s>]/);
 const first=app.makeDetails('fajr'),second=app.makeDetails('dhuhr');
 app.toggle(second);
 assert.equal(first.open,false);assert.equal(second.open,true);
 app.escape(second);
 assert.equal(second.open,false);assert.equal(app.doc.activeElement.id,'pr-dhuhr');
 assert.equal(app.store.get(key),before);
});

test('A prayer choice changes, removes and persists the selected day only; Witr congregation is rejected',async()=>{
 const app=await boot();
 assert.match(app.prayer('fajr'),/data-prayer-status="jamaat" aria-pressed="true"/);
 await app.choose('fajr','onTime');
 const saved=JSON.parse(app.store.get(key));
 assert.equal(saved.days[today].prayers.fajr,'onTime');
 assert.equal(saved.days[today].quran,2);
 assert.match(app.prayer('fajr'),/data-prayer-status="onTime" aria-pressed="true"/);
 assert.equal(app.doc.activeElement.id,'pr-fajr');
 assert.match(app.toast(),/محفوظ ہو گیا/);
 await app.choose('fajr','');
 assert.equal(JSON.parse(app.store.get(key)).days[today].prayers.fajr,undefined);
 const before=app.store.get(key);
 assert.doesNotMatch(app.prayer('witr'),/data-prayer-status="jamaat"/);
 await app.choose('witr','jamaat');assert.equal(app.store.get(key),before);
 await app.click('#app [data-action="prev"]');
 await app.choose('dhuhr','qada');
 const both=JSON.parse(app.store.get(key));assert.equal(both.days[yesterday].prayers.dhuhr,'qada');assert.equal(both.days[today].quran,2);
});

test('Native prayer choice acknowledges durable save before toast, and retains old data if a write fails',async()=>{
 const app=await boot({native:true});
 const old=app.nativeBytes(),one=app.choose('fajr','onTime');
 assert.equal(app.pending.length,1);assert.equal(app.nativeBytes(),old);
 assert.match(app.prayer('fajr'),/data-prayer-status="onTime" aria-pressed="true"/);
 assert.equal(app.toast(),undefined);
 app.finishSave('ok');await one;
 assert.equal(JSON.parse(app.nativeBytes()).days[today].prayers.fajr,'onTime');
 assert.match(app.toast(),/محفوظ ہو گیا/);
 // Fresh context so an old successful toast cannot mask a failed write.
 const failed=await boot({native:true}),original=failed.nativeBytes(),two=failed.choose('fajr','missed');
 assert.equal(failed.pending.length,1);failed.finishSave('error');await two;
 assert.equal(failed.nativeBytes(),original);assert.equal(failed.toast(),undefined);
 assert.match(failed.doc.querySelector('#record-status').textContent,/تصدیق نہیں ہوئی/);
 assert.equal(failed.store.size,0);
});