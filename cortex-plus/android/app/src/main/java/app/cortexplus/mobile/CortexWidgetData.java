package app.cortexplus.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.Calendar;
import java.util.Locale;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Ana ekran widget'ının verisi (L-6, 11 Aralık 2026). Uygulama `CortexDevice.setWidgetData` ile yazar
 * (`src/lib/platform/native-widget.ts`), widget yalnız buradan okur; ağa çıkmaz. Kalan gün, "bugün çalıştın mı" ve
 * seri telefonun İstanbul gününe göre widget çizilirken hesaplanır (`src/lib/mobile/widget.ts` → `widgetView` ile aynı
 * karar).
 */
final class CortexWidgetData {

    static final String PREFS = "cortex_widget";
    static final String KEY = "data";
    static final TimeZone ISTANBUL = TimeZone.getTimeZone("Europe/Istanbul");

    final String reviewDueOn;
    final String prepId;

    boolean reviewReady(String today) {
        return prepId == null && reviewDueOn != null && reviewDueOn.compareTo(today) <= 0;
    }
    final String prepTitle;
    final String examDate;
    final int streak;
    final String lastActiveDay;
    final String nextStepTitle;
    final String nextStepMeta;
    final boolean[] weekDots;
    final String weekStart;

    private CortexWidgetData(JSONObject json) {
        reviewDueOn = day(json, "reviewDueOn");
        prepId = text(json, "prepId", 64);
        prepTitle = text(json, "prepTitle", 80);
        examDate = day(json, "examDate");
        streak = Math.max(0, Math.min(9999, json.optInt("streak", 0)));
        lastActiveDay = day(json, "lastActiveDay");
        nextStepTitle = text(json, "nextStepTitle", 90);
        nextStepMeta = text(json, "nextStepMeta", 60);
        weekDots = new boolean[7];
        JSONArray dots = json.optJSONArray("weekDots");
        for (int i = 0; dots != null && i < 7 && i < dots.length(); i++) weekDots[i] = dots.optBoolean(i, false);
        weekStart = day(json, "weekStart");
    }

    /** Yazılı veri; hiç yazılmadıysa ya da bozuksa null (widget "Cortex Plus'ı aç" der). */
    static CortexWidgetData read(Context context) {
        String raw = prefs(context).getString(KEY, null);
        if (raw == null) return null;
        try {
            CortexWidgetData data = new CortexWidgetData(new JSONObject(raw));
            return data.weekStart == null ? null : data;
        } catch (Exception error) {
            return null;
        }
    }

    static boolean save(Context context, String json) {
        try {
            CortexWidgetData data = new CortexWidgetData(new JSONObject(json));
            if (data.weekStart == null) return false;
        } catch (Exception error) {
            return false;
        }
        return prefs(context).edit().putString(KEY, json).commit();
    }

    static void clear(Context context) {
        prefs(context).edit().remove(KEY).commit();
    }

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static String text(JSONObject json, String key, int max) {
        if (json.isNull(key)) return null;
        String value = json.optString(key, "").trim().replaceAll("\\s+", " ");
        if (value.isEmpty()) return null;
        return value.length() > max ? value.substring(0, max) : value;
    }

    private static String day(JSONObject json, String key) {
        if (json.isNull(key)) return null;
        String value = json.optString(key, "");
        return value.matches("\\d{4}-\\d{2}-\\d{2}") ? value : null;
    }

    // --- Gün hesabı (java.time API 26 ister; uygulama 24'ten başlar). ---

    /** Bugünün İstanbul günü, "YYYY-MM-DD". */
    static String today() {
        Calendar now = Calendar.getInstance(ISTANBUL);
        return String.format(
            Locale.US,
            "%04d-%02d-%02d",
            now.get(Calendar.YEAR),
            now.get(Calendar.MONTH) + 1,
            now.get(Calendar.DAY_OF_MONTH)
        );
    }

    /** "YYYY-MM-DD" → 1970-01-01'den beri gün (takvim; saat dilimi yok). */
    static long epochDay(String ymd) {
        int y = Integer.parseInt(ymd.substring(0, 4));
        int m = Integer.parseInt(ymd.substring(5, 7));
        int d = Integer.parseInt(ymd.substring(8, 10));
        y -= m <= 2 ? 1 : 0;
        long era = (y >= 0 ? y : y - 399) / 400;
        long yoe = y - era * 400;
        long doy = (153L * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1;
        long doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
        return era * 146097 + doe - 719468;
    }

    static String fromEpochDay(long days) {
        long z = days + 719468;
        long era = (z >= 0 ? z : z - 146096) / 146097;
        long doe = z - era * 146097;
        long yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
        long y = yoe + era * 400;
        long doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
        long mp = (5 * doy + 2) / 153;
        long d = doy - (153 * mp + 2) / 5 + 1;
        long m = mp + (mp < 10 ? 3 : -9);
        if (m <= 2) y += 1;
        return String.format(Locale.US, "%04d-%02d-%02d", y, m, d);
    }

    /** Pazartesi = 0 … Pazar = 6 (1970-01-01 perşembeydi). */
    static int mondayIndex(String ymd) {
        return (int) Math.floorMod(epochDay(ymd) + 3, 7L);
    }

    static String weekStartOf(String ymd) {
        return fromEpochDay(epochDay(ymd) - mondayIndex(ymd));
    }

    // --- Widget'ın kararı (widget.ts → widgetView). ---

    boolean studiedToday(String today) {
        return today.equals(lastActiveDay);
    }

    /** Bugün ya da dün çalışıldıysa yazılan seri; aksi hâlde 0. */
    int liveStreak(String today) {
        if (lastActiveDay == null) return 0;
        String yesterday = fromEpochDay(epochDay(today) - 1);
        return lastActiveDay.equals(today) || lastActiveDay.equals(yesterday) ? streak : 0;
    }

    /** Sınava kalan gün; sınav yoksa ya da geçtiyse -1. */
    long daysLeft(String today) {
        if (examDate == null) return -1;
        long left = epochDay(examDate) - epochDay(today);
        return left >= 0 ? left : -1;
    }

    boolean[] dots(String today) {
        boolean[] result = new boolean[7];
        if (weekStartOf(today).equals(weekStart)) System.arraycopy(weekDots, 0, result, 0, 7);
        if (studiedToday(today)) result[mondayIndex(today)] = true;
        return result;
    }
}
