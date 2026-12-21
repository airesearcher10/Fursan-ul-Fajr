package pk.fursanulfajr.app;

import android.os.Bundle;
import android.os.Build;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.util.AtomicFile;
import android.util.Base64;
import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import org.json.JSONObject;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Collections;

public final class MainActivity extends ComponentActivity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String HOME = "https://" + HOST + "/assets/index.html";
    private static final int EXPORT = 101, IMPORT = 102, MAX = 20 * 1024 * 1024;
    private WebView web;
    private AtomicFile recordFile;
    private final java.util.concurrent.ExecutorService recordIo = java.util.concurrent.Executors.newSingleThreadExecutor();
    // Only intercept Back while the local WebView has history; the activity
    // dispatcher hands root Back to Android, including predictive gestures.
    private final OnBackPressedCallback webBack = new OnBackPressedCallback(false) {
        @Override public void handleOnBackPressed() {
            if (web != null && web.canGoBack()) {
                web.goBack();
            } else {
                setEnabled(false);
                getOnBackPressedDispatcher().onBackPressed();
            }
        }
    };
    private final Object lock = new Object();
    private StringBuilder exportBuffer;
    private String exportName, exportMime;
    private boolean busy;
    private final java.util.concurrent.ExecutorService io = java.util.concurrent.Executors.newSingleThreadExecutor();

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(246,247,241));
        web = new WebView(this);
        root.addView(web, new FrameLayout.LayoutParams(-1,-1));
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(bars.left,bars.top,bars.right,bars.bottom);
                return insets;
            });
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) controller.setSystemBarsAppearance(
                WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS,
                WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS);
            root.requestApplyInsets();
        }
        getOnBackPressedDispatcher().addCallback(this, webBack);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setGeolocationEnabled(false);
        android.webkit.CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder().addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web.setWebChromeClient(new WebChromeClient());
        web.addJavascriptInterface(new LocalFiles(), "FursanAndroid");
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            recordFile = new AtomicFile(new File(getNoBackupFilesDir(), "worship-record-v1.json"));
            WebViewCompat.addWebMessageListener(web, "FursanRecords",
                    Collections.singleton("https://" + HOST),
                    (view, message, origin, isMainFrame, reply) -> {
                        if (!isMainFrame || !"https".equals(origin.getScheme()) ||
                                !HOST.equals(origin.getHost()) || origin.getPort() != -1) return;
                        final String input = message.getData();
                        // Account for the envelope and JSON string escaping as well as payload.
                        if (input == null || input.length() > 2 * MAX + 1024) return;
                        recordIo.execute(() -> {
                            final String answer = handleRecordMessage(input);
                            runOnUiThread(() -> {
                                if (web == view && !isFinishing()) reply.postMessage(answer);
                            });
                        });
                    });
        }
        web.setWebViewClient(new WebViewClient() {
            @Override public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
                webBack.setEnabled(view.canGoBack());
            }
            @Override public void onPageFinished(WebView view, String url) {
                webBack.setEnabled(view.canGoBack());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (local(u)) {
                    WebResourceResponse result = loader.shouldInterceptRequest(u);
                    return result != null ? result : blocked();
                }
                if ("GET".equals(req.getMethod()) && "https".equals(u.getScheme()) && "api.aladhan.com".equals(u.getHost()) && u.getPort() == -1 && u.getPath() != null && u.getPath().startsWith("/v1/timingsByCity/")) return null;
                return blocked();
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (req.isForMainFrame() && local(u)) return false;
                if (req.isForMainFrame() && req.hasGesture() && "https".equals(u.getScheme()) && ("github.com".equals(u.getHost()) || "aladhan.com".equals(u.getHost()))) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW,u).addCategory(Intent.CATEGORY_BROWSABLE)); }
                    catch (Exception e) { message("لنک کھولنے کے لیے براؤزر دستیاب نہیں۔"); }
                }
                return true;
            }
        });
        web.loadUrl(HOME);
    }

    private static void validateRecord(String value) throws Exception {
        JSONObject data = new JSONObject(value);
        if (data.optInt("version", -1) != 1 || data.optJSONObject("days") == null)
            throw new IllegalArgumentException("record schema");
    }

    private String handleRecordMessage(String input) {
        JSONObject reply = new JSONObject();
        try {
            JSONObject request = new JSONObject(input);
            reply.put("id", request.getLong("id"));
            switch (request.getString("op")) {
                case "read":
                    try {
                        if (recordFile.getBaseFile().length() > MAX) throw new IllegalArgumentException("record size");
                        byte[] bytes = recordFile.readFully();
                        if (bytes.length > MAX) throw new IllegalArgumentException("record size");
                        String value = new String(bytes, StandardCharsets.UTF_8);
                        validateRecord(value);
                        reply.put("status", "ok").put("value", value);
                    } catch (FileNotFoundException e) {
                        File base = recordFile.getBaseFile();
                        if (!base.getParentFile().isDirectory() || base.exists() ||
                                new File(base.getPath() + ".bak").exists()) throw e;
                        reply.put("status", "missing");
                    }
                    break;
                case "save":
                    String value = request.getString("value");
                    byte[] bytes = value.getBytes(StandardCharsets.UTF_8);
                    if (bytes.length > MAX) throw new IllegalArgumentException("record size");
                    validateRecord(value);
                    FileOutputStream out = null;
                    try {
                        out = recordFile.startWrite();
                        out.write(bytes);
                        out.getFD().sync();
                        recordFile.finishWrite(out);
                        out = null;
                    } catch (Exception e) {
                        if (out != null) recordFile.failWrite(out);
                        throw e;
                    }
                    // AtomicFile logs some file-system errors rather than throwing.
                    // Only acknowledge when the completed file contains these bytes.
                    if (!Arrays.equals(bytes, recordFile.readFully()))
                        throw new IllegalStateException("record commit");
                    reply.put("status", "ok");
                    break;
                default:
                    reply.put("status", "error");
            }
        } catch (Exception e) {
            try { reply.put("status", "error"); } catch (Exception ignored) {}
        }
        return reply.toString();
    }

    private static boolean local(Uri u) {
        if (!"https".equals(u.getScheme()) || !HOST.equals(u.getHost()) || u.getPort() != -1) return false;
        String p = u.getPath();
        return "/assets/index.html".equals(p) || "/assets/privacy.html".equals(p) || "/assets/icon.svg".equals(p) || "/assets/manifest.webmanifest".equals(p) || "/assets/sw.js".equals(p);
    }

    private static WebResourceResponse blocked() {
        return new WebResourceResponse("text/plain","UTF-8",403,"Forbidden", Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
    }

    private void message(String text) { runOnUiThread(() -> { if (!isFinishing()) Toast.makeText(this,text,Toast.LENGTH_LONG).show(); }); }
    private void clearExport() { synchronized(lock) { exportBuffer=null; exportName=null; exportMime=null; busy=false; } }

    public final class LocalFiles {
        @JavascriptInterface public boolean beginExport(String name,String type) {
            synchronized(lock) {
                if(busy || exportBuffer!=null || name==null || !name.matches("fursan-ul-fajr-[0-9-]{10}\\.(json|csv)")) return false;
                if(name.endsWith(".json") && type.equals("application/json")) exportMime="application/json";
                else if(name.endsWith(".csv") && type.startsWith("text/csv")) exportMime="text/csv";
                else return false;
                exportName=name; exportBuffer=new StringBuilder(); return true;
            }
        }
        @JavascriptInterface public boolean appendExport(String chunk) {
            synchronized(lock) {
                if(busy || exportBuffer==null || chunk==null || chunk.length()>16000 || exportBuffer.length()+chunk.length()>MAX) return false;
                exportBuffer.append(chunk); return true;
            }
        }
        @JavascriptInterface public void cancelExport() { synchronized(lock) { if(!busy) clearExport(); } }
        @JavascriptInterface public void finishExport() {
            synchronized(lock) { if(busy || exportBuffer==null)return; busy=true; }
            runOnUiThread(() -> {
                Intent intent=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(exportMime).putExtra(Intent.EXTRA_TITLE,exportName);
                try { startActivityForResult(intent,EXPORT); } catch(Exception e) { clearExport(); message("فائل محفوظ نہیں ہو سکی۔"); }
            });
        }
        @JavascriptInterface public void openImport() {
            synchronized(lock) { if(busy || exportBuffer!=null)return; busy=true; }
            runOnUiThread(() -> {
                Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                    .putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"application/json","text/plain","application/octet-stream"});
                try { startActivityForResult(intent,IMPORT); } catch(Exception e) { clearExport(); message("بیک اپ کھولا نہیں جا سکا۔"); }
            });
        }
    }

    @Override protected void onActivityResult(int request,int result,Intent intent) {
        super.onActivityResult(request,result,intent);
        if(request!=EXPORT && request!=IMPORT)return;
        if(result!=RESULT_OK || intent==null || intent.getData()==null) { clearExport(); return; }
        final Uri uri=intent.getData();
        if(!"content".equals(uri.getScheme())) { clearExport(); message("درست فائل منتخب کریں۔"); return; }
        io.execute(() -> {
            try {
                if(request==EXPORT) {
                    final byte[] bytes;
                    synchronized(lock) { if(exportBuffer==null)throw new Exception("missing"); bytes=exportBuffer.toString().getBytes(StandardCharsets.UTF_8); }
                    if(bytes.length>MAX)throw new Exception("large");
                    try(OutputStream out=getContentResolver().openOutputStream(uri,"wt")) {
                        if(out==null)throw new Exception("file");
                        out.write(bytes);
                    }
                    message("فائل محفوظ ہو گئی۔");
                } else {
                    ByteArrayOutputStream data=new ByteArrayOutputStream();
                    try(InputStream in=getContentResolver().openInputStream(uri)) {
                        if(in==null)throw new Exception("file");
                        byte[] b=new byte[16384]; int n;
                        while((n=in.read(b))!=-1) { if(data.size()+n>MAX)throw new Exception("large"); data.write(b,0,n); }
                    }
                    String encoded=Base64.encodeToString(data.toByteArray(),Base64.NO_WRAP);
                    runOnUiThread(() -> {
                        if(web==null || !HOME.equals(web.getUrl())) { message("ابتدائی صفحہ کھول کر دوبارہ کوشش کریں۔"); return; }
                        web.evaluateJavascript("window.fursanImportStart()",null);
                        for(int i=0;i<encoded.length();i+=24000) web.evaluateJavascript("window.fursanImportPart("+JSONObject.quote(encoded.substring(i,Math.min(i+24000,encoded.length())))+")",null);
                        web.evaluateJavascript("window.fursanImportFinish()",null);
                    });
                }
            } catch(Exception e) { message("فائل پڑھنے یا محفوظ کرنے میں مسئلہ ہوا۔"); }
            finally { clearExport(); }
        });
    }

    @Override protected void onDestroy() {
        recordIo.shutdown();
        io.shutdownNow();
        if(web!=null){web.removeJavascriptInterface("FursanAndroid");web.destroy();web=null;}
        clearExport(); super.onDestroy();
    }
}
