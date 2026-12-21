package app.cortexplus.mobile;

import android.content.ContentResolver;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Process;
import android.os.SystemClock;
import android.util.Base64;
import android.widget.Toast;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Tek paylaşım. Web katmanı URI ya da dosya yolu veremez. İçerik yalnız taslağa alınırken okunur. */
@CapacitorPlugin(name = "CortexShare")
public final class CortexSharePlugin extends Plugin {
    private static final int CHUNK = 128 * 1024;
    private static final long TTL = 10 * 60 * 1000L;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private File file;
    private String mime;
    private String id;
    private long expiry;

    // Capacitor bunu ilk Intent için de, singleTask ile uygulamaya dönüşte de çağırır.
    @Override
    protected void handleOnNewIntent(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())
            || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        try {
            Uri uri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (uri == null && intent.getClipData() != null && intent.getClipData().getItemCount() == 1) {
                uri = intent.getClipData().getItemAt(0).getUri();
            }
            if (uri == null || !ContentResolver.SCHEME_CONTENT.equals(uri.getScheme())
                || (intent.getClipData() != null && intent.getClipData().getItemCount() > 1)
                || uri.getAuthority() == null || uri.getAuthority().startsWith(getContext().getPackageName() + ".")
                || (intent.getFlags() & Intent.FLAG_GRANT_READ_URI_PERMISSION) == 0
                || getContext().checkUriPermission(uri, Process.myPid(), Process.myUid(),
                    Intent.FLAG_GRANT_READ_URI_PERMISSION) != PackageManager.PERMISSION_GRANTED) {
                failed();
                return;
            }
            final Uri source = uri;
            io.execute(() -> receive(source));
        } catch (RuntimeException ignored) {
            failed();
        }
    }

    private void failed() {
        getActivity().runOnUiThread(() -> Toast.makeText(getContext(),
            "Paylaşım açılamadı. Tek bir PDF (50 MB) veya fotoğraf (15 MB) seç.", Toast.LENGTH_LONG).show());
    }

    private void receive(Uri source) {
        File temp = null;
        try {
            final String key = UUID.randomUUID().toString();
            File directory = new File(getContext().getCacheDir(), "cortex-inbox");
            if (!directory.isDirectory() && !directory.mkdirs()) throw new IOException();
            temp = new File(directory, key);
            String type;
            try (InputStream raw = getContext().getContentResolver().openInputStream(source)) {
                if (raw == null) throw new IOException();
                try (BufferedInputStream input = new BufferedInputStream(raw);
                     FileOutputStream output = new FileOutputStream(temp)) {
                    byte[] header = new byte[12];
                    new java.io.DataInputStream(input).readFully(header);
                    if (header[0] == '%' && header[1] == 'P' && header[2] == 'D' && header[3] == 'F' && header[4] == '-') {
                        type = "application/pdf";
                    } else if (header[0] == -1 && header[1] == -40 && header[2] == -1) {
                        type = "image/jpeg";
                    } else if (header[0] == -119 && header[1] == 'P' && header[2] == 'N' && header[3] == 'G'
                        && header[4] == 13 && header[5] == 10 && header[6] == 26 && header[7] == 10) {
                        type = "image/png";
                    } else if (header[0] == 'R' && header[1] == 'I' && header[2] == 'F' && header[3] == 'F'
                        && header[8] == 'W' && header[9] == 'E' && header[10] == 'B' && header[11] == 'P') {
                        type = "image/webp";
                    } else throw new IOException();

                    output.write(header);
                    int remaining = (type.equals("application/pdf") ? 50 : 15) * 1024 * 1024 - header.length;
                    byte[] buffer = new byte[32 * 1024];
                    int count;
                    while ((count = input.read(buffer)) != -1) {
                        if ((remaining -= count) < 0 || Thread.interrupted()) throw new IOException();
                        output.write(buffer, 0, count);
                    }
                }
            }
            clear();
            file = temp;
            mime = type;
            id = key;
            expiry = SystemClock.elapsedRealtime() + TTL;
            notifyListeners("received", new JSObject());
        } catch (IOException | RuntimeException ignored) {
            if (temp != null) temp.delete();
            failed();
        }
    }

    private void clear() {
        if (file != null) file.delete();
        file = null;
        id = null;
    }

    @Override
    public void load() {
        // Sistem uygulamayı kapattıysa eski süreçteki paylaşım yeniden sunulmaz.
        io.execute(() -> {
            File[] stale = new File(getContext().getCacheDir(), "cortex-inbox").listFiles();
            if (stale != null) for (File entry : stale) entry.delete();
        });
    }

    private void onApp(PluginCall call, boolean needsTeacher, Runnable action) {
        getActivity().runOnUiThread(() -> {
            String address = getBridge().getWebView().getUrl();
            Uri page = address == null ? Uri.EMPTY : Uri.parse(address);
            if (!"https".equals(page.getScheme()) || !"cortexplus.app".equals(page.getHost())
                || (needsTeacher && !"/ogretmen".equals(page.getPath()))
                || (page.getPort() != -1 && page.getPort() != 443) || io.isShutdown()) {
                call.reject("Paylaşım açılamadı.");
                return;
            }
            io.execute(() -> {
                if (expiry <= SystemClock.elapsedRealtime() || (file != null && !file.isFile())) clear();
                action.run();
            });
        });
    }

    @PluginMethod
    public void peek(PluginCall call) {
        onApp(call, false, () -> {
            JSObject result = new JSObject();
            if (file != null) {
                result.put("id", id);
                result.put("mime", mime);
                result.put("size", file.length());
                result.put("remainingMs", Math.max(0L, expiry - SystemClock.elapsedRealtime()));
            }
            call.resolve(result);
        });
    }

    @PluginMethod
    public void read(PluginCall call) {
        onApp(call, true, () -> {
            int offset = call.getInt("offset", -1);
            if (file == null || !id.equals(call.getString("id")) || offset < 0 || offset >= file.length()) {
                call.reject("Paylaşımın süresi doldu.");
                return;
            }
            try (RandomAccessFile source = new RandomAccessFile(file, "r")) {
                source.seek(offset);
                byte[] bytes = new byte[(int) Math.min(CHUNK, source.length() - offset)];
                source.readFully(bytes);
                JSObject result = new JSObject();
                result.put("data", Base64.encodeToString(bytes, Base64.NO_WRAP));
                call.resolve(result);
            } catch (IOException ignored) {
                call.reject("Paylaşım okunamadı.");
            }
        });
    }

    @PluginMethod
    public void discard(PluginCall call) {
        onApp(call, false, () -> {
            if (id != null && id.equals(call.getString("id"))) clear();
            call.resolve();
        });
    }

    @Override
    protected void handleOnDestroy() {
        io.execute(this::clear);
        io.shutdown();
    }
}
