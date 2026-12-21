'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const java=fs.readFileSync(path.join(root,'android/app/src/main/java/pk/fursanulfajr/app/MainActivity.java'),'utf8');
const KEY='fursan-al-ibadah-v1', OLD='2020-01-01';
const original={version:1,days:{[OLD]:{note:'آزمائشی ریکارڈ',prayers:{fajr:'jamaat'}}}};
const assembly=new Function('window','document','localStorage','navigator','location','setInterval','setTimeout','clearTimeout','confirm','atob','TextDecoder',html.split('<script>')[1].split('</script>')[0]+';return {recordsReady,get,edit,save,replaceRecords,initial,clean,download};');
function fixture({android=true,ledger={value:null,writes:0},legacy=new Map(),privateExport=[],mode={}}={}){
  const nodes=new Map();
  const document={querySelector:id=>{if(!nodes.has(id))nodes.set(id,{addEventListener(){},textContent:'',innerHTML:''});return nodes.get(id)},addEventListener(){}};
  let file;
  const window=android?{
   FursanRecords:{postMessage(message){
     const r=JSON.parse(message),out={id:r.id};
     if(r.op==='read'){
      out.status=mode.read==='error'?'error':ledger.value===null?'missing':'ok';
      if(out.status==='ok')out.value=ledger.value;
     }else if(r.op==='save'){
      ledger.writes++;
      if(mode.save==='error')out.status='error';else{ledger.value=r.value;out.status='ok'}
     }
     queueMicrotask(()=>this.onmessage({data:JSON.stringify(out)}));
   }},
   FursanAndroid:{beginExport(name,type){file={name,type,data:''};return true},appendExport(value){file.data+=value;return true},finishExport(){privateExport.push(file)}}
  }:{};
  const storage={getItem:key=>legacy.get(key)??null,setItem:(key,value)=>legacy.set(key,value),removeItem:key=>legacy.delete(key)};
  const app=assembly(window,document,storage,{}, {protocol:'https:',hostname:'example.test'},()=>0,()=>0,()=>{},()=>true,atob,TextDecoder);
  return {app,window,ledger,legacy,privateExport,status:()=>nodes.get('#record-status')?.textContent};
}
test('Android migrates a valid browser legacy record once, acknowledges save, and reset cannot resurrect it',async()=>{
 const legacy=new Map([[KEY,JSON.stringify(original)]]),ledger={value:null,writes:0};
 let f=fixture({legacy,ledger});await f.app.recordsReady;
 assert.equal(f.app.get(OLD).note,'آزمائشی ریکارڈ');assert.equal(ledger.writes,1);assert.equal(legacy.has(KEY),false);
 // Even if an old test app reinstates WebView data, the native file wins.
 legacy.set(KEY,JSON.stringify(original));
 f=fixture({legacy,ledger});await f.app.recordsReady;assert.equal(ledger.writes,1);
 f.app.edit().note='نیا اندراج';
 const pending=f.app.save();
 assert.match(f.status(),/محفوظ ہو رہا/);assert.equal(await pending,true);assert.match(f.status(),/ڈیوائس پر محفوظ/);
 f=fixture({legacy,ledger});await f.app.recordsReady;assert.equal(f.app.get().note,'نیا اندراج');
 assert.equal(await f.app.replaceRecords(f.app.initial()),true);
 f=fixture({legacy,ledger});await f.app.recordsReady;assert.equal(f.app.get(OLD).note,'');assert.equal(f.app.get().note,'');
});
test('Native read failure never imports or clobbers a stored file from legacy',async()=>{
 const legacy=new Map([[KEY,JSON.stringify(original)]]),ledger={value:'preserve original bytes',writes:0};
 const f=fixture({legacy,ledger,mode:{read:'error'}});await f.app.recordsReady;
 assert.match(f.status(),/پڑھا نہیں جا سکا/);f.app.edit().note='do not write';
 assert.equal(await f.app.save(),false);assert.equal(ledger.writes,0);
 assert.equal(ledger.value,'preserve original bytes');assert.equal(legacy.has(KEY),true);
});
test('Native disk failure preserves legacy input, is visible, and does not report success',async()=>{
 const legacy=new Map([[KEY,JSON.stringify(original)]]),ledger={value:null,writes:0};
 const mode={save:'error'},f=fixture({legacy,ledger,mode});await f.app.recordsReady;
 assert.equal(f.app.get(OLD).note,'آزمائشی ریکارڈ');assert.match(f.status(),/تصدیق نہیں ہوئی/);
 assert.equal(ledger.value,null);assert.equal(legacy.has(KEY),true);assert.equal(await f.app.save(),false);
 mode.save='ok';assert.equal(await f.app.save(),true);
 assert.equal(JSON.parse(ledger.value).days[OLD].note,'آزمائشی ریکارڈ');
});
test('Android JSON restore and export keep the existing backup format',async()=>{
 const f=fixture();await f.app.recordsReady;
 const encoded=Buffer.from(JSON.stringify(original)).toString('base64');
 f.window.fursanImportStart();f.window.fursanImportPart(encoded);
 await f.window.fursanImportFinish();
 assert.equal(f.app.get(OLD).note,'آزمائشی ریکارڈ');assert.equal(JSON.parse(f.ledger.value).version,1);
 f.app.download('fursan-ul-fajr-2020-01-01.json',f.ledger.value,'application/json');
 assert.deepEqual(JSON.parse(f.privateExport[0].data),JSON.parse(f.ledger.value));
});
test('Web still uses the existing localStorage key and no Android record protocol',async()=>{
 const legacy=new Map([[KEY,JSON.stringify(original)]]),ledger={value:null,writes:0};
 let f=fixture({android:false,legacy,ledger});await f.app.recordsReady;
 assert.equal(f.app.get(OLD).note,'آزمائشی ریکارڈ');
 f.app.edit().note='ویب میں محفوظ';assert.equal(await f.app.save(),true);
 f=fixture({android:false,legacy,ledger});await f.app.recordsReady;
 assert.equal(f.app.get().note,'ویب میں محفوظ');assert.equal(ledger.writes,0);
});
test('Native commit is private, synced, verified and gated to the trusted main frame',()=>{
 assert.match(java,/new AtomicFile\(new File\(getNoBackupFilesDir\(\)/);
 assert.match(java,/WebViewCompat\.addWebMessageListener\(web, "FursanRecords"/);
 assert.match(java,/Collections\.singleton\("https:\/\/" \+ HOST\)/);
 assert.match(java,/if \(!isMainFrame \|\| !"https"\.equals\(origin\.getScheme\(\)\)/);
 assert.doesNotMatch(java,/addJavascriptInterface\([^,]+, "FursanRecords"/);
 assert.match(java,/out\.getFD\(\)\.sync\(\);\s*recordFile\.finishWrite\(out\)/);
 assert.match(java,/Arrays\.equals\(bytes, recordFile\.readFully\(\)\)/);
 assert.match(html,/frame-src 'none'/);
});
