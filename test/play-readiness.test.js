'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createServer } = require('../lib/http-server');
const { once } = require('node:events');
const root=path.resolve(__dirname,'..');
test('existing browser record key, native export bridge and privacy link remain available',()=>{
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 assert.match(html,/const KEY='fursan-al-ibadah-v1'/);
 assert.match(html,/FursanAndroid\.beginExport/);
 assert.match(html,/FursanAndroid\.openImport/);
 assert.match(html,/fursanImportFinish/);
 assert.match(html,/href="\.\/privacy\.html"/);
 new Function(html.split('<script>')[1].split('</script>')[0]);
});
test('public privacy policy is served and source files remain private',async()=>{
 const server=createServer(root);server.listen(0,'127.0.0.1');await once(server,'listening');
 try{const base='http://127.0.0.1:'+server.address().port;const r=await fetch(base+'/privacy.html');assert.equal(r.status,200);assert.match(await r.text(),/رازداری کی پالیسی/);assert.equal((await fetch(base+'/android/app/build.gradle')).status,404)}
 finally{await new Promise(resolve=>server.close(resolve))}
});
test('Android configuration targets 36 without additional sensitive permissions',()=>{
 const gradle=fs.readFileSync(path.join(root,'android/app/build.gradle'),'utf8');
 const manifest=fs.readFileSync(path.join(root,'android/app/src/main/AndroidManifest.xml'),'utf8');
 assert.match(gradle,/targetSdk 36/);assert.match(gradle,/compileSdk 36/);assert.match(manifest,/android:allowBackup="false"/);
 assert.deepEqual([...manifest.matchAll(/<uses-permission android:name="([^"]+)"/g)].map(m=>m[1]),['android.permission.INTERNET']);
});
test('Android Back uses the lifecycle-aware dispatcher and only consumes WebView history',()=>{
 const gradle=fs.readFileSync(path.join(root,'android/app/build.gradle'),'utf8');
 const manifest=fs.readFileSync(path.join(root,'android/app/src/main/AndroidManifest.xml'),'utf8');
 const activity=fs.readFileSync(path.join(root,'android/app/src/main/java/pk/fursanulfajr/app/MainActivity.java'),'utf8');
 assert.match(gradle,/implementation 'androidx\.activity:activity:[^']+'/);
 assert.match(manifest,/android:enableOnBackInvokedCallback="true"/);
 assert.match(activity,/extends ComponentActivity/);
 assert.match(activity,/new OnBackPressedCallback\(false\)/);
 assert.match(activity,/getOnBackPressedDispatcher\(\)\.addCallback\(this, webBack\)/);
 assert.match(activity,/doUpdateVisitedHistory[\s\S]*?webBack\.setEnabled\(view\.canGoBack\(\)\)/);
 assert.match(activity,/if \(web != null && web\.canGoBack\(\)\)\s*\{\s*web\.goBack\(\);/);
 assert.match(activity,/setEnabled\(false\);\s*getOnBackPressedDispatcher\(\)\.onBackPressed\(\);/);
 assert.doesNotMatch(activity,/public void onBackPressed\(|registerOnBackInvokedCallback/);
});
test('Android 8.0 uses the base theme without the API 27 navigation attribute',()=>{
 const res=path.join(root,'android/app/src/main/res');
 const base=fs.readFileSync(path.join(res,'values/styles.xml'),'utf8');
 const themed=fs.readFileSync(path.join(res,'values-v27/styles.xml'),'utf8');
 assert.doesNotMatch(base,/android:windowLightNavigationBar/);
 assert.match(base,/name="AppTheme" parent="AppThemeBase"/);
 assert.match(themed,/name="AppTheme" parent="AppThemeBase"/);
 assert.match(themed,/name="android:windowLightNavigationBar">true/);
});
