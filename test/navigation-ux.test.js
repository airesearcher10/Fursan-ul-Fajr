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

async function boot(){
 const handlers={};
 const store=new Map([[key,JSON.stringify({version:1,days:{[today]:{prayers:{fajr:'jamaat'},quran:2}}})]]);
 const body={id:'body',dataset:{}};
 const doc={activeElement:body};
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
  const isDay=s==='#day';
  const parent=isDay?'#app':a?'#'+a[1]:null;
  if(!parent)return null;
  const target=isDay?'id="day"':'data-'+a[2]+'="'+a[3]+'"';
  const tag=(caches[parent].match(/<(?:button|input)[^>]*>/g)||[]).find(mark=>mark.includes(target));
  if(!tag)return null;
  const node={id:isDay?'day':'',dataset:isDay?{}:{[a[2]]:a[3]},disabled:/\sdisabled(?:\s|>)/.test(tag),focus(){doc.activeElement=this},closest(){return this}};
  return node;
 };
 doc.addEventListener=(event,fn)=>{handlers[event]=fn};
 class Clock extends Date{constructor(...args){super(...(args.length?args:[today+'T12:00:00']))}}
 const ctx=vm.createContext({Date:Clock,window:{scrollTo(){}},document:doc,localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},navigator:{},setTimeout(){return 1},clearTimeout(){},setInterval(){}});
 vm.runInContext(script,ctx); await vm.runInContext('recordsReady',ctx);
 return {doc,store,view:()=>caches['#app'],nav:()=>caches['#nav'],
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
