const {test}=require('node:test'), assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs'), path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const logic=html.split('<script>')[1].split('const recordsReady=')[0];
function api(){const state=new Map();let context=vm.createContext({window:{},document:{querySelector:()=>({textContent:'',hidden:true,focus(){}})},localStorage:{getItem:k=>state.get(k)||null,setItem:(k,v)=>state.set(k,v),removeItem:k=>state.delete(k)},setTimeout:()=>0,clearTimeout(){},console,TextDecoder});vm.runInContext(logic,context);return {context,run:expression=>JSON.parse(JSON.stringify(vm.runInContext(expression,context))),state};}
test('legacy v1 imports retain existing data and make no guessed details',()=>{
 const a=api(),r=a.run("clean({version:1,days:{'2026-12-01':{prayers:{fajr:'jamaat',witr:'onTime'},habits:{fajrSunna:true,morning:true},note:'old',quran:10}}})");
 const d=r.days['2026-12-01'];assert.deepEqual(d.prayers,{fajr:'jamaat',witr:'onTime'});assert.deepEqual(d.prayerDetails,{});assert.deepEqual(d.habits,{fajrSunna:true,morning:true});assert.equal(d.note,'old');assert.equal(d.quran,10);
});
test('detail normalization round-trip preserves only valid independent facts',()=>{
 const a=api(),r=a.run("clean(JSON.parse(JSON.stringify(clean({version:1,days:{'2026-12-01':{prayers:{fajr:'jamaat',dhuhr:'qada',witr:'onTime'},prayerDetails:{fajr:{firstTakbir:'yes',preSunnah:'no',postSunnah:'yes'},dhuhr:{firstTakbir:'yes',postSunnah:'yes'},witr:{firstTakbir:'yes'},other:{preSunnah:'yes'}}}}}))))");
 assert.deepEqual(r.days['2026-12-01'].prayerDetails,{fajr:{firstTakbir:'yes',preSunnah:'no'},dhuhr:{postSunnah:'yes'}});
});
test('change jamaat to qada clears first takbir, not explicit sunnah',()=>{
 const a=api();assert.deepEqual(a.run("normalizePrayerDetails({fajr:{firstTakbir:'yes',preSunnah:'yes'}},{fajr:'qada'})"),{fajr:{preSunnah:'yes'}});
});
test('report has exactly five obligatory slots and separately tracks Witr',()=>{
 const a=api();const r=a.run("(()=>{const a=clean({version:1,days:{'2026-12-01':{prayers:{fajr:'jamaat',dhuhr:'qada',asr:'excused',maghrib:'missed',witr:'onTime'},prayerDetails:{fajr:{firstTakbir:'yes',preSunnah:'yes'},dhuhr:{postSunnah:'no'}},habits:{morning:true}}}});return {summary:summarize(a,'2026-12-02',2),details:detailedSummary(a,'2026-12-01','2026-12-02')}})()");
 assert.equal(r.summary.jamaat+r.summary.onTime+r.summary.qada+r.summary.missed+r.summary.excused+r.summary.unknown,10);
 assert.equal(r.summary.onTime,0);assert.equal(r.summary.qada,1);assert.equal(r.summary.unknown,6);
 assert.deepEqual(r.details.firstTakbir,{yes:1,no:0,unknown:0});assert.equal(r.details.witr.onTime,1);assert.equal(r.details.witr.unknown,1);assert.equal(r.details.morning,1);assert.equal(r.details.postSunnah.no,1);
});
test('calendar intervals respect inclusive week/month/leap boundaries',()=>{
 const a=api();
 assert.deepEqual(a.run("reportBounds('2026-12-27','currentWeek')"),{from:'2026-12-21',to:'2026-12-27',days:7});
 assert.deepEqual(a.run("reportBounds('2026-01-01','previousMonth')"),{from:'2025-12-01',to:'2025-12-31',days:31});
 assert.deepEqual(a.run("reportBounds('2024-03-01','previousMonth')"),{from:'2024-02-01',to:'2024-02-29',days:29});
 assert.equal(a.run("validReportRange('2026-12-02','2026-12-01')"),false);
 assert.equal(a.run("validReportRange('2026-12-01','2026-12-01')"),true);
});
test('both CSV scopes preserve legacy columns, filter and include detail',()=>{
 const a=api();const result=a.run("(()=>{data=clean({version:1,days:{'2026-12-01':{note:'=formula',prayers:{fajr:'jamaat'},prayerDetails:{fajr:{firstTakbir:'yes'}}},'2026-12-03':{note:'later'}}});let files=[];download=(name,text,type)=>files.push({name,text,type});csv();csv({from:'2026-12-01',to:'2026-12-02'});return files})()");
 assert.match(result[0].text,/2026-12-03/);assert.doesNotMatch(result[1].text,/2026-12-03/);assert.match(result[1].text,/تکبیرِ اولیٰ/);assert.match(result[1].text,/ملی/);assert.match(result[1].text,/'=formula/);
});
test('new details persist via browser save and fresh load; existing habits unchanged',async()=>{
 const first=api(), second=api();
 await vm.runInContext("selected='2026-12-01'; data=clean({version:1,days:{'2026-12-01':{prayers:{fajr:'jamaat'},habits:{morning:true},note:'history'}}});setPrayerDetail('fajr','firstTakbir','yes')",first.context);
 const stored=first.state.get('fursan-al-ibadah-v1');second.state.set('fursan-al-ibadah-v1',stored);
 await vm.runInContext('loadRecords()',second.context);assert.equal(second.run("data.days['2026-12-01'].prayerDetails.fajr.firstTakbir"),'yes');assert.equal(second.run("data.days['2026-12-01'].habits.morning"),true);assert.equal(second.run("data.days['2026-12-01'].note"),'history');
});
test('mock Android bridge durable acknowledgement and reload retains fields',async()=>{
 let disk=null;const bridge={onmessage:null,postMessage(s){const q=JSON.parse(s);if(q.op==='save')disk=q.value;queueMicrotask(()=>bridge.onmessage({data:JSON.stringify({id:q.id,status:q.op==='read'&&!disk?'missing':'ok',value:disk})}))}};
 const boot=()=>{const c=vm.createContext({window:{FursanRecords:bridge},document:{querySelector:()=>({textContent:'',hidden:true,focus(){}})},localStorage:{getItem:()=>null,setItem(){},removeItem(){}},setTimeout,clearTimeout,console,TextDecoder});vm.runInContext(logic,c);return c};
 const c=boot();await vm.runInContext("selected='2026-12-01';data=clean({version:1,days:{'2026-12-01':{prayers:{dhuhr:'jamaat'},note:'historic'}}});setPrayerDetail('dhuhr','postSunnah','yes')",c);
 assert.equal(JSON.parse(disk).days['2026-12-01'].prayerDetails.dhuhr.postSunnah,'yes');
 const fresh=boot();await vm.runInContext('loadRecords()',fresh);
 assert.equal(vm.runInContext("data.days['2026-12-01'].prayerDetails.dhuhr.postSunnah",fresh),'yes');
 assert.equal(vm.runInContext("data.days['2026-12-01'].note",fresh),'historic');
});
test('optional markup exposes first takbir only for congregational obligatory prayer and shares existing adhkar fields',()=>{
 const a=api();const m=a.run("(()=>{const d=blank();d.prayers.fajr='jamaat';return {f:prayer('fajr','فجر',d),w:prayer('witr','وتر',d),m:prayer('maghrib','مغرب',d)}})()");
 assert.match(m.f,/data-detail-key="firstTakbir"/);assert.match(m.f,/data-habit="morning"/);assert.doesNotMatch(m.w,/data-prayer-status="jamaat"|data-detail-key=/);assert.match(m.m,/data-habit="evening"/);assert.doesNotMatch(m.m,/data-detail-key="firstTakbir"/);
});
