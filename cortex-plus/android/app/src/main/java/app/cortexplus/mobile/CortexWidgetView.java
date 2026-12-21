package app.cortexplus.mobile;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.net.Uri;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.StyleSpan;
import android.view.View;
import android.widget.RemoteViews;

/**
 * Ana ekran widget'ının çizimi (L-6, 11 Aralık 2026). Onaylı görünüm: nötr siyah, köşe yuvarlak, sistem yazı tipi.
 * Küçük: üstte mono hazırlık adı, ortada büyük kurdele gradyanlı sayı + "gün", altta alev + "{N} günlük seri".
 * Bugün çalışılmadıysa küçük widget kurdele logosu + "Bugün başla." + "Serin seni bekliyor". Orta: solda "SINAVA" +
 * sayı + alev ve seri, ince dikey çizgi, sağda "SIRADAKİ" + adım + "{tür} · {süre}" + haftanın yedi noktası. Sınav
 * yoksa yalnız seri; veri yoksa (oturum yok) "Cortex Plus'ı aç". Metinler `src/lib/mobile/widget.ts` → `WIDGET_COPY`
 * ile birebir aynı. Dokununca o hazırlık açılır.
 */
final class CortexWidgetView {

    static final String OPEN_APP = "Cortex Plus'ı aç";
    static final String START_TODAY = "Bugün";
    static final String START_TODAY_EM = "başla.";
    static final String STREAK_WAITS = "Serin seni bekliyor";
    static final String EXAM_LABEL = "SINAVA";
    static final String NEXT_LABEL = "SIRADAKİ";
    static final String STREAK_LABEL = "SERİ";
    static final String DAYS = "gün";
    static final String EXAM_TODAY = "Bugün";
    static final String EXAM_TODAY_UNIT = "sınav günü";
    static final String STREAK_SUFFIX = "günlük seri";
    static final String STREAK_DONE = "Bugün tamam";
    static final String NO_PREP_TITLE = "Bir hazırlık başlat";
    static final String NO_PREP_META = "Notunu yükle, yolun çıksın";
    static final String PATH_DONE = "Yolun tamam";
    static final String PATH_DONE_META = "Tekrarla ya da yeni bir hazırlık kur";

    static final int AMBER = 0xFFF59E0B;
    static final int MUTED = 0xFF9A9AA4;

    /** Logonun kurdele renkleri (ilk açılış akışıyla aynı). */
    static final int[] RIBBON = { 0xFFFFA45C, 0xFFF0508A, 0xFF8B5CF6, 0xFF3B82F6, 0xFF22D3EE };

    private static final int[] DOT_IDS = {
        R.id.cx_widget_dot_0, R.id.cx_widget_dot_1, R.id.cx_widget_dot_2, R.id.cx_widget_dot_3,
        R.id.cx_widget_dot_4, R.id.cx_widget_dot_5, R.id.cx_widget_dot_6,
    };

    private CortexWidgetView() {}

    /** Bütün widget'lar yeniden çizilir (uygulama yeni veri yazınca, saat başı ve gün dönünce). */
    static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;
        update(context, manager, manager.getAppWidgetIds(new ComponentName(context, CortexWidgetSmall.class)), false);
        update(context, manager, manager.getAppWidgetIds(new ComponentName(context, CortexWidgetMedium.class)), true);
    }

    static void update(Context context, AppWidgetManager manager, int[] ids, boolean medium) {
        if (ids == null || ids.length == 0) return;
        CortexWidgetData data = CortexWidgetData.read(context);
        String today = CortexWidgetData.today();
        for (int id : ids) {
            try {
                manager.updateAppWidget(id, medium ? medium(context, data, today, id) : small(context, data, today, id));
            } catch (RuntimeException error) {
                // Bir widget çizilemezse öbürleri yine güncellenir.
            }
        }
    }

    // --- Küçük ---

    static RemoteViews small(Context context, CortexWidgetData data, String today, int widgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.cortex_widget_small);
        views.setOnClickPendingIntent(R.id.cx_widget_root, openIntent(context, data, widgetId));
        if (data == null || !data.studiedToday(today)) {
            views.setViewVisibility(R.id.cx_widget_main, View.GONE);
            views.setViewVisibility(R.id.cx_widget_start, View.VISIBLE);
            if (data == null) {
                views.setTextViewText(R.id.cx_widget_start_title, OPEN_APP);
                views.setViewVisibility(R.id.cx_widget_start_sub, View.GONE);
                views.setContentDescription(R.id.cx_widget_root, OPEN_APP);
            } else {
                views.setTextViewText(R.id.cx_widget_start_title, startToday());
                views.setTextViewText(R.id.cx_widget_start_sub, STREAK_WAITS);
                views.setViewVisibility(R.id.cx_widget_start_sub, View.VISIBLE);
                views.setContentDescription(R.id.cx_widget_root, START_TODAY + " " + START_TODAY_EM + " " + STREAK_WAITS);
            }
            return views;
        }
        views.setViewVisibility(R.id.cx_widget_start, View.GONE);
        views.setViewVisibility(R.id.cx_widget_main, View.VISIBLE);
        long left = data.daysLeft(today);
        int streak = data.liveStreak(today);
        String title;
        String number;
        String unit;
        String footer;
        if (left >= 0) {
            title = data.prepTitle != null ? data.prepTitle : EXAM_LABEL;
            number = left == 0 ? EXAM_TODAY : String.valueOf(left);
            unit = left == 0 ? EXAM_TODAY_UNIT : DAYS;
            footer = streak > 0 ? streak + " " + STREAK_SUFFIX : STREAK_DONE;
        } else {
            // Sınav yoksa yalnız seri.
            title = STREAK_LABEL;
            number = String.valueOf(streak);
            unit = DAYS;
            footer = STREAK_DONE;
        }
        views.setTextViewText(R.id.cx_widget_title, title);
        setNumber(context, views, number, 44f);
        views.setTextViewText(R.id.cx_widget_unit, unit);
        views.setTextViewText(R.id.cx_widget_streak, footer);
        views.setContentDescription(R.id.cx_widget_root, title + ", " + number + " " + unit + ", " + footer);
        return views;
    }

    // --- Orta ---

    static RemoteViews medium(Context context, CortexWidgetData data, String today, int widgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.cortex_widget_medium);
        views.setOnClickPendingIntent(R.id.cx_widget_root, openIntent(context, data, widgetId));
        if (data == null) {
            views.setViewVisibility(R.id.cx_widget_main, View.GONE);
            views.setViewVisibility(R.id.cx_widget_start, View.VISIBLE);
            views.setTextViewText(R.id.cx_widget_start_title, OPEN_APP);
            views.setContentDescription(R.id.cx_widget_root, OPEN_APP);
            return views;
        }
        views.setViewVisibility(R.id.cx_widget_start, View.GONE);
        views.setViewVisibility(R.id.cx_widget_main, View.VISIBLE);
        long left = data.daysLeft(today);
        int streak = data.liveStreak(today);
        boolean studied = data.studiedToday(today);
        String label;
        String number;
        String unit;
        String flame;
        if (left >= 0) {
            label = EXAM_LABEL;
            number = left == 0 ? EXAM_TODAY : String.valueOf(left);
            unit = left == 0 ? EXAM_TODAY_UNIT : DAYS;
            flame = streak > 0 ? streak + " " + STREAK_SUFFIX : STREAK_WAITS;
        } else {
            label = STREAK_LABEL;
            number = String.valueOf(streak);
            unit = DAYS;
            flame = studied ? STREAK_DONE : STREAK_WAITS;
        }
        views.setTextViewText(R.id.cx_widget_title, label);
        setNumber(context, views, number, 38f);
        views.setTextViewText(R.id.cx_widget_unit, unit);
        views.setTextViewText(R.id.cx_widget_streak, flame);
        // Seri ateşi (5 Aralık 2026 kuralı): bugün çalışılmadıysa alev sönük.
        views.setImageViewResource(R.id.cx_widget_flame, studied ? R.drawable.cx_widget_flame : R.drawable.cx_widget_flame_off);
        views.setTextColor(R.id.cx_widget_streak, studied ? AMBER : MUTED);

        String nextTitle;
        String nextMeta;
        if (data.reviewReady(today)) {
            nextTitle = "Tekrar zamanı";
            nextMeta = "Kartlarını aç";
        } else if (data.nextStepTitle != null) {
            nextTitle = data.nextStepTitle;
            nextMeta = data.nextStepMeta != null ? data.nextStepMeta : "";
        } else if (data.prepId != null) {
            nextTitle = PATH_DONE;
            nextMeta = PATH_DONE_META;
        } else {
            nextTitle = NO_PREP_TITLE;
            nextMeta = NO_PREP_META;
        }
        views.setTextViewText(R.id.cx_widget_next_label, NEXT_LABEL);
        views.setTextViewText(R.id.cx_widget_next_title, nextTitle);
        views.setTextViewText(R.id.cx_widget_next_meta, nextMeta);
        boolean[] dots = data.dots(today);
        int todayIndex = CortexWidgetData.mondayIndex(today);
        for (int i = 0; i < 7; i++) {
            int drawable = dots[i]
                ? R.drawable.cx_widget_dot_on
                : (i == todayIndex ? R.drawable.cx_widget_dot_today : R.drawable.cx_widget_dot_off);
            views.setImageViewResource(DOT_IDS[i], drawable);
        }
        views.setContentDescription(
            R.id.cx_widget_root,
            label + " " + number + " " + unit + ", " + flame + ". " + NEXT_LABEL + ": " + nextTitle + ", " + nextMeta
        );
        return views;
    }

    // --- Parçalar ---

    /** "Bugün başla." — "başla." italik (onaylı tasarımın vurgusu). */
    private static CharSequence startToday() {
        String full = START_TODAY + " " + START_TODAY_EM;
        SpannableString text = new SpannableString(full);
        text.setSpan(new StyleSpan(Typeface.ITALIC), START_TODAY.length() + 1, full.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        return text;
    }

    /**
     * Büyük sayı kurdele gradyanıyla bit eşlem olarak çizilir (RemoteViews yazıya gradyan veremez). Bit eşlem
     * çizilemezse beyaz sayı ve altında 3 dp kurdele çizgi.
     */
    private static void setNumber(Context context, RemoteViews views, String number, float sp) {
        Bitmap bitmap = null;
        try {
            bitmap = gradientText(context, number, sp);
        } catch (RuntimeException | OutOfMemoryError error) {
            bitmap = null;
        }
        if (bitmap != null) {
            views.setImageViewBitmap(R.id.cx_widget_number, bitmap);
            views.setContentDescription(R.id.cx_widget_number, number);
            views.setViewVisibility(R.id.cx_widget_number, View.VISIBLE);
            views.setViewVisibility(R.id.cx_widget_number_plain, View.GONE);
            views.setViewVisibility(R.id.cx_widget_number_line, View.GONE);
        } else {
            views.setTextViewText(R.id.cx_widget_number_plain, number);
            views.setViewVisibility(R.id.cx_widget_number, View.GONE);
            views.setViewVisibility(R.id.cx_widget_number_plain, View.VISIBLE);
            views.setViewVisibility(R.id.cx_widget_number_line, View.VISIBLE);
        }
    }

    static Bitmap gradientText(Context context, String text, float sp) {
        float density = context.getResources().getDisplayMetrics().density;
        float fontScale = Math.min(1.3f, Math.max(0.85f, context.getResources().getConfiguration().fontScale));
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.SUBPIXEL_TEXT_FLAG);
        paint.setTextSize(sp * density * fontScale);
        paint.setTypeface(Typeface.create("sans-serif", Typeface.BOLD));
        paint.setLetterSpacing(-0.02f);
        Paint.FontMetrics metrics = paint.getFontMetrics();
        int width = (int) Math.ceil(paint.measureText(text)) + 4;
        int height = (int) Math.ceil(metrics.descent - metrics.ascent);
        if (width <= 4 || height <= 0) return null;
        Bitmap bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);
        paint.setShader(new LinearGradient(0, 0, width, height * 0.4f, RIBBON, null, Shader.TileMode.CLAMP));
        canvas.drawText(text, 2, -metrics.ascent, paint);
        return bitmap;
    }

    /** Dokununca: hazırlık varsa sayfası (uygulamanın bağlantı yolundan), yoksa uygulama açılır. */
    private static PendingIntent openIntent(Context context, CortexWidgetData data, int widgetId) {
        Intent intent;
        if (data != null) {
            String path = data.reviewReady(CortexWidgetData.today()) ? "/tekrar"
                : data.prepId != null ? "/deneme-sinavlari/" + data.prepId : "/ogretmen";
            intent = new Intent(Intent.ACTION_VIEW, Uri.parse("https://cortexplus.app" + path), context, MainActivity.class);
        } else {
            intent = new Intent(context, MainActivity.class);
            intent.setAction(Intent.ACTION_MAIN);
            intent.addCategory(Intent.CATEGORY_LAUNCHER);
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(
            context,
            widgetId,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }
}
