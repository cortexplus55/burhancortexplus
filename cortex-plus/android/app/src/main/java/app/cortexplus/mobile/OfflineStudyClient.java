package app.cortexplus.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.webkit.WebMessage;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;

import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;

import java.io.IOException;

/**
 * Android'de server.url ayarlıyken Capacitor yalnız hata HTML'ini yerelden
 * sunuyor. İki sabit eşlikçi dosya da paketten gelir. Diğer istekler ve tüm
 * gezinme, hata ve yönlendirme kararları Capacitor'da kalır.
 */
final class OfflineStudyClient extends BridgeWebViewClient {
    private static final Uri LOCAL_ORIGIN = Uri.parse("https://localhost");
    private static final String LOCAL_PAGE = "https://localhost/offline.html";
    private static final String STORAGE_KEY = "cp.study.offline.v1";

    OfflineStudyClient(Bridge bridge) {
        super(bridge);
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        String url = request.getUrl().toString();
        boolean css = "https://localhost/offline-study.css".equals(url);
        if (!css && !"https://localhost/offline-study.js".equals(url)) {
            return super.shouldInterceptRequest(view, request);
        }
        String mime = css ? "text/css" : "application/javascript";
        String path = css ? "public/offline-study.css" : "public/offline-study.js";
        try {
            return new WebResourceResponse(mime, "UTF-8", view.getContext().getAssets().open(path));
        } catch (IOException unavailable) {
            return new WebResourceResponse(mime, "UTF-8", null);
        }
    }

    // Yalnız hata ayıklama paketinde ve yalnız sayısal hata kodu.
    // Öğrencinin adresini, istek gövdesini veya sunucu yanıtını kaydetme.
    private static void recordCode(WebView view, WebResourceRequest request, String kind, int code) {
        if (request.isForMainFrame() &&
            (view.getContext().getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            android.util.Log.w("CortexStart", kind + " " + code);
        }
    }

    @Override
    public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
        recordCode(view, request, "WebView", error.getErrorCode());
        super.onReceivedError(view, request, error);
    }

    @Override
    public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse error) {
        recordCode(view, request, "HTTP", error.getStatusCode());
        super.onReceivedHttpError(view, request, error);
    }

    @Override
    public void onPageFinished(WebView view, String url) {
        super.onPageFinished(view, url);
        // Hata sayfası eklenti köprüsü almıyor. Yalnız yerel sayfaya, hedef
        // köken kısıtıyla, şifreli kayıt. Java arayüzü eklemiyoruz.
        if (!LOCAL_PAGE.equals(url) || !LOCAL_PAGE.equals(view.getUrl())) return;
        SharedPreferences storage = view.getContext().getSharedPreferences("CapacitorStorage", Context.MODE_PRIVATE);
        String owner = storage.getString(STORAGE_KEY + ".owner", null);
        if (owner == null || !owner.matches("[a-f0-9]{64}")) return;
        String encrypted = storage.getString(STORAGE_KEY + "." + owner, null);
        if (encrypted == null || encrypted.length() > 165000 || !encrypted.startsWith("v1.")) return;
        view.postWebMessage(new WebMessage(encrypted), LOCAL_ORIGIN);
    }
}
