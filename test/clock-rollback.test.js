'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {test}=require('node:test');
const html=fs.readFileSync(process.env.FURSAN_TEST_HTML || path.join(__dirname,'../index.html'),'utf8');
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const key='fursan-al-ibadah-v1';
const oldDay='2026-12-20', newDay='2026-12-21';
const backup={version:1,days:{
 [oldDay]:{prayers:{fajr:'onTime'}},[newDay]:{prayers:{fajr:'jamaat'},note:'محفوظ'},
 '2026-02-30':{prayers:{fajr:'missed'}}
},extensions:{qada:{start:newDay,opening:{fajr:4},daily:2}}};

async function boot({day,web=new Map(),native=null}){
 let clock=day;
 class Clock extends Date{constructor(...args){super(...(args.length?args:[clock+'T12:00:00']))}}
 const handlers={}, selectors=new Map();
 const el=s=>{if(!selectors.has(s))selectors.set(s,{addEventListener:(type,fn)=>{handlers[s+':'+type]=fn}});return selectors.get(s)};
 const bridge=native&&{postMessage(source){
  const {id,op,value}=JSON.parse(source);
  if(op==='save')native.bytes=value;
  const answer={id,status:native.bytes==null?'missing':'ok',value:native.bytes};
  bridge.onmessage({data:JSON.stringify(answer)})
 }};
 const ctx=vm.createContext({Date:Clock,window:{FursanRecords:bridge,...(native?{FursanAndroid:{}}:{})},document:{querySelector:el,addEventListener:(type,fn)=>{handlers[type]=fn}},localStorage:{getItem:k=>web.get(k),setItem:(k,v)=>web.set(k,v),removeItem:k=>web.delete(k)},navigator:{},confirm:()=>true,TextDecoder,Uint8Array,atob,setTimeout:()=>1,clearTimeout(){},setInterval(){}});
 vm.runInContext(script,ctx);
 await vm.runInContext('recordsReady',ctx);
 return {change:(id,dataset,value)=>handlers.change({target:{id,dataset,value}}),input:(dataset,value)=>handlers.input({target:{dataset,value}}),
  click:dataset=>handlers.click({target:{closest:()=>({dataset})}}),
  restore:source=>handlers['#restore:change']({target:{files:[{size:source.length,text:async()=>source}]}}),
  importToAndroid:async source=>{ctx.window.fursanImportStart();ctx.window.fursanImportPart(Buffer.from(source).toString('base64'));await ctx.window.fursanImportFinish()},
  snapshot:()=>JSON.parse(vm.runInContext('JSON.stringify(data)',ctx)),
  setClock:value=>{clock=value},selected:()=>vm.runInContext('selected',ctx)};
}
test('Cold web load, older entry save and reload retain the later day and the original qada start',async()=>{
 const web=new Map([[key,JSON.stringify(backup)]]);
 const app=await boot({day:oldDay,web});
 app.change('day',{},newDay);
 assert.equal(app.selected(),oldDay);
 app.change('',{prayer:'dhuhr'},'onTime');
 const actual=(await boot({day:newDay,web})).snapshot();
 assert.equal(actual.days[newDay].note,'محفوظ');
 assert.equal(actual.days[oldDay].prayers.dhuhr,'onTime');
 assert.equal(actual.extensions.qada.start,newDay);
 assert.equal(actual.days['2026-02-30'],undefined);
});
test('A stale screen cannot edit a newly future day after the device clock rolls back',async()=>{
 const web=new Map([[key,JSON.stringify(backup)]]);
 const app=await boot({day:newDay,web});
 app.setClock(oldDay);
 app.input({note:'note'},'should not replace');
 assert.equal(app.selected(),oldDay);
 app.change('',{prayer:'dhuhr'},'onTime');
 assert.equal(JSON.parse(web.get(key)).days[newDay].note,'محفوظ');
 app.setClock(newDay);
 app.change('day',{},newDay);
 app.setClock(oldDay);
 await app.click({adjust:'quran',step:'1'});
 assert.equal(app.selected(),oldDay);
 assert.equal(app.snapshot().days[newDay].quran,0);
});
test('Web JSON restore and native bridge restore preserve newer dated records across a clock rollback',async()=>{
 const web=new Map(),native={bytes:null};
 const browser=await boot({day:oldDay,web});
 await browser.restore(JSON.stringify(backup));
 const android=await boot({day:oldDay,native});
 await android.importToAndroid(web.get(key));
 android.change('',{prayer:'dhuhr'},'onTime');
 const reopened=await boot({day:newDay,native});
 assert.equal(reopened.snapshot().days[newDay].prayers.fajr,'jamaat');
 assert.equal(reopened.snapshot().days[oldDay].prayers.dhuhr,'onTime');
 assert.equal(reopened.snapshot().extensions.qada.start,newDay);
});
test('One-time legacy Android migration preserves newer history and clears localStorage after acknowledgement',async()=>{
 const web=new Map([[key,JSON.stringify(backup)]]), native={bytes:null};
 await boot({day:oldDay,web,native});
 assert.equal(web.has(key),false);
 assert.equal(JSON.parse(native.bytes).days[newDay].note,'محفوظ');
 assert.equal(JSON.parse(native.bytes).extensions.qada.start,newDay);
});
