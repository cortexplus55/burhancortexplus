package app.cortexplus.mobile;

import android.content.Intent;
import android.net.Uri;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import android.os.Bundle;
import android.provider.Settings;
import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.play.core.review.ReviewInfo;
import com.google.android.play.core.review.ReviewManager;
import com.google.android.play.core.review.ReviewManagerFactory;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Cortex Plus'ın kendi yerel köprüsü (26 Kasım 2026, mobil 1. adım). Sayfa `registerPlugin("CortexDevice")` ile çağırır
 * (`src/lib/platform/native-device.ts`); eklenti `MainActivity` içinde kaydedilir.
 *
 * - Uygulama kilidi: parmak izi, yüz tanıma ya da cihaz kilidi (BiometricPrompt). Biyometrik veri cihazdan çıkmaz.
 * - Mağaza değerlendirmesi: Google Play'in uygulama içi değerlendirme penceresi; gösterilip gösterilmeyeceğine Play
 *   karar verir.
 * - Ders sesi: kilit ekranı ve bildirim alanındaki oynatma denetimleri (`CortexMediaService`). Düğmeler sayfaya
 *   `mediaAction` olayı olarak döner; sesi web görünümü çalar.
 * - Ana ekran widget'ı (L-6): `setWidgetData` / `clearWidgetData` (`CortexWidgetData`, `CortexWidgetView`).
 */
@CapacitorPlugin(name = "CortexDevice")
public class CortexDevicePlugin extends Plugin {

    private static final int AUTHENTICATORS =
        BiometricManager.Authenticators.BIOMETRIC_WEAK | BiometricManager.Authenticators.DEVICE_CREDENTIAL;

    private static CortexDevicePlugin active;

    @Override
    public void load() {
        active = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (active == this) active = null;
        CortexMediaService.stop(getContext());
    }

    /** Medya bildirimindeki ya da kulaklıktaki düğme: sayfaya iletilir. */
    static void emitMediaAction(String action, long positionMs) {
        CortexDevicePlugin plugin = active;
        if (plugin == null) return;
        JSObject data = new JSObject();
        data.put("action", action);
        if (positionMs >= 0) data.put("positionMs", positionMs);
        plugin.notifyListeners("mediaAction", data);
    }

    @PluginMethod
    public void readReportText(PluginCall call) {
        String jpeg = call.getString("jpeg");
        if (jpeg == null || jpeg.length() > 6000000) {
            call.reject("Geçersiz görsel.");
            return;
        }
        try {
            byte[] bytes = Base64.decode(jpeg, Base64.DEFAULT);
            BitmapFactory.Options size = new BitmapFactory.Options();
            size.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(bytes, 0, bytes.length, size);
            if (size.outWidth < 1 || size.outHeight < 1 || size.outWidth > 2048 || size.outHeight > 2048) {
                call.reject("Görsel boyutu geçersiz.");
                return;
            }
            Bitmap bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
            if (bitmap == null) {
                call.reject("Görsel okunamadı.");
                return;
            }
            TextRecognizer reader = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
            reader.process(InputImage.fromBitmap(bitmap, 0))
                .addOnSuccessListener(result -> {
                    JSObject output = new JSObject();
                    output.put("text", result.getText());
                    call.resolve(output);
                })
                .addOnFailureListener(error -> call.reject("Net belgesi okunamadı."))
                .addOnCompleteListener(task -> reader.close());
        } catch (RuntimeException error) {
            call.reject("Görsel okunamadı.");
        }
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        FragmentActivity activity = getActivity();
        if (activity == null) {
            call.reject("Ayarlar açılamadı.");
            return;
        }
        activity.runOnUiThread(() -> {
            try {
                Uri app = Uri.fromParts("package", activity.getPackageName(), null);
                activity.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app));
                call.resolve();
            } catch (RuntimeException unavailable) {
                call.reject("Ayarlar açılamadı.");
            }
        });
    }

    @PluginMethod
    public void biometricStatus(PluginCall call) {
        BiometricManager manager = BiometricManager.from(getContext());
        boolean biometric =
            manager.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK) == BiometricManager.BIOMETRIC_SUCCESS;
        boolean available = manager.canAuthenticate(AUTHENTICATORS) == BiometricManager.BIOMETRIC_SUCCESS;
        JSObject result = new JSObject();
        result.put("available", available);
        result.put("biometric", biometric);
        result.put("kind", biometric ? "biometric" : (available ? "passcode" : "none"));
        call.resolve(result);
    }

    @PluginMethod
    public void biometricVerify(PluginCall call) {
        FragmentActivity activity = getActivity();
        if (activity == null) {
            resolveVerify(call, false, "unavailable");
            return;
        }
        String title = call.getString("title", "Cortex Plus kilitli");
        String reason = call.getString("reason", "Devam etmek için kimliğini doğrula.");
        AtomicBoolean done = new AtomicBoolean(false);
        activity.runOnUiThread(() -> {
            BiometricPrompt prompt = new BiometricPrompt(
                activity,
                ContextCompat.getMainExecutor(activity),
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                        if (done.compareAndSet(false, true)) resolveVerify(call, true, null);
                    }

                    @Override
                    public void onAuthenticationError(int code, @NonNull CharSequence message) {
                        if (done.compareAndSet(false, true)) resolveVerify(call, false, errorOutcome(code));
                    }
                }
            );
            BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
                .setTitle(title)
                .setSubtitle(reason)
                .setAllowedAuthenticators(AUTHENTICATORS)
                .build();
            try {
                prompt.authenticate(info);
            } catch (RuntimeException error) {
                if (done.compareAndSet(false, true)) resolveVerify(call, false, "unavailable");
            }
        });
    }

    private static String errorOutcome(int code) {
        switch (code) {
            case BiometricPrompt.ERROR_USER_CANCELED:
            case BiometricPrompt.ERROR_NEGATIVE_BUTTON:
            case BiometricPrompt.ERROR_CANCELED:
                return "cancelled";
            case BiometricPrompt.ERROR_LOCKOUT:
            case BiometricPrompt.ERROR_LOCKOUT_PERMANENT:
                return "lockout";
            case BiometricPrompt.ERROR_NO_BIOMETRICS:
            case BiometricPrompt.ERROR_HW_NOT_PRESENT:
            case BiometricPrompt.ERROR_HW_UNAVAILABLE:
            case BiometricPrompt.ERROR_NO_DEVICE_CREDENTIAL:
                return "unavailable";
            default:
                return "failed";
        }
    }

    private static void resolveVerify(PluginCall call, boolean verified, String reason) {
        JSObject result = new JSObject();
        result.put("verified", verified);
        if (reason != null) result.put("reason", reason);
        call.resolve(result);
    }

    /**
     * Uzaktan bildirim kaydı yapılabilir mi (5 Aralık 2026): google-services eklentisi `google_app_id` kaynağını yazar ve
     * Firebase bununla kendiliğinden başlar. Kaynak yoksa Capacitor'un kaydı uygulamayı çökertir; sayfa kaydı denemez.
     */
    /**
     * K0 (17 Aralık 2026): cihaz kuralı için uygulamaya ve imzalama anahtarına özgü kimlik (ANDROID_ID). Sunucuya
     * yalnız özeti gider; reklam kimliği değildir, izin istemez.
     */
    @PluginMethod
    public void getDeviceId(PluginCall call) {
        String id = Settings.Secure.getString(getContext().getContentResolver(), Settings.Secure.ANDROID_ID);
        JSObject result = new JSObject();
        result.put("id", id == null ? "" : id);
        call.resolve(result);
    }

    @PluginMethod
    public void pushAvailable(PluginCall call) {
        int id = getContext().getResources().getIdentifier("google_app_id", "string", getContext().getPackageName());
        JSObject result = new JSObject();
        result.put("available", id != 0);
        call.resolve(result);
    }

    @PluginMethod
    public void requestReview(PluginCall call) {
        FragmentActivity activity = getActivity();
        if (activity == null) {
            resolveRequested(call, false);
            return;
        }
        ReviewManager manager = ReviewManagerFactory.create(getContext());
        manager
            .requestReviewFlow()
            .addOnCompleteListener(task -> {
                if (!task.isSuccessful()) {
                    resolveRequested(call, false);
                    return;
                }
                ReviewInfo info = task.getResult();
                manager.launchReviewFlow(activity, info).addOnCompleteListener(flow -> resolveRequested(call, true));
            });
    }

    private static void resolveRequested(PluginCall call, boolean requested) {
        JSObject result = new JSObject();
        result.put("requested", requested);
        call.resolve(result);
    }

    @PluginMethod
    public void mediaUpdate(PluginCall call) {
        Bundle state = new Bundle();
        state.putString(CortexMediaService.KEY_TITLE, call.getString("title", "Cortex Plus"));
        state.putString(CortexMediaService.KEY_ARTIST, call.getString("artist", "Cortex Plus"));
        state.putString(CortexMediaService.KEY_ALBUM, call.getString("album", ""));
        state.putBoolean(CortexMediaService.KEY_PLAYING, Boolean.TRUE.equals(call.getBoolean("playing", false)));
        state.putLong(CortexMediaService.KEY_POSITION, longOf(call, "positionMs"));
        state.putLong(CortexMediaService.KEY_DURATION, longOf(call, "durationMs"));
        state.putFloat(CortexMediaService.KEY_RATE, floatOf(call, "rate", 1f));
        state.putBoolean(CortexMediaService.KEY_PREVIOUS, Boolean.TRUE.equals(call.getBoolean("canPrevious", false)));
        state.putBoolean(CortexMediaService.KEY_NEXT, Boolean.TRUE.equals(call.getBoolean("canNext", false)));
        boolean shown = CortexMediaService.update(getContext(), state);
        JSObject result = new JSObject();
        result.put("native", shown);
        call.resolve(result);
    }

    @PluginMethod
    public void mediaStop(PluginCall call) {
        CortexMediaService.stop(getContext());
        call.resolve();
    }

    /**
     * Google ve Apple ile giriş (4 Aralık 2026): Google uygulamanın web görünümünde girişi reddeder; giriş telefonun
     * tarayıcısında açılır. Dönüş `app.cortexplus.mobile://auth/callback?code=…` uygulamaya döner (AndroidManifest
     * şeması) ve sayfaya `appUrlOpen` olarak gelir; oturumu sayfa kurar.
     */
    @PluginMethod
    public void startAuthSession(PluginCall call) {
        String url = call.getString("url");
        if (url == null || !url.startsWith("https://")) {
            call.reject("invalid_url");
            return;
        }
        JSObject result = new JSObject();
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addCategory(Intent.CATEGORY_BROWSABLE);
            getActivity().startActivity(intent);
            result.put("opened", true);
        } catch (Exception error) {
            result.put("cancelled", true);
            result.put("error", "no_browser");
        }
        call.resolve(result);
    }

    /**
     * Ana ekran widget'ının verisi (L-6, 11 Aralık 2026): sayfa `/api/app/widget`'tan okuduğunu yazar, widget'lar hemen
     * yeniden çizilir. Widget ağa çıkmaz.
     */
    @PluginMethod
    public void setWidgetData(PluginCall call) {
        boolean saved = CortexWidgetData.save(getContext(), call.getData().toString());
        CortexWidgetView.updateAll(getContext());
        JSObject result = new JSObject();
        result.put("saved", saved);
        call.resolve(result);
    }

    /** Çıkışta ve oturum düşünce: widget "Cortex Plus'ı aç" der. */
    @PluginMethod
    public void clearWidgetData(PluginCall call) {
        CortexWidgetData.clear(getContext());
        CortexWidgetView.updateAll(getContext());
        call.resolve();
    }

    private static long longOf(PluginCall call, String key) {
        Double value = call.getDouble(key);
        if (value == null || value.isNaN() || value < 0) return 0L;
        return Math.round(value);
    }

    private static float floatOf(PluginCall call, String key, float fallback) {
        Double value = call.getDouble(key);
        if (value == null || value.isNaN() || value <= 0) return fallback;
        return value.floatValue();
    }
}
