import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  dayDiff,
  normalizeWidgetPayload,
  pickWidgetPrep,
  streakLine,
  WIDGET_COPY,
  WIDGET_PAYLOAD_VERSION,
  weekDotsFor,
  weekStartOf,
  widgetPath,
  widgetView,
  type WidgetPayload,
  type WidgetPrepCandidate,
} from "@/lib/mobile/widget";

/*
  Ana ekran widget'ı (L-6A, 11 Aralık 2026). Widget ağa çıkmaz: uygulama `/api/app/widget`'tan okur, yerel tarafa
  yazar. Burada: sunucunun verisi (yalnız öğrencinin kendi satırları), widget'ın günlük kararı (yerel kodla aynı
  tablo) ve Android dosyalarının sözleşmesi (izin yok, metinler aynı, ağ kodu yok).
*/

const root = path.resolve(__dirname, "../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");
const ANDROID = "android/app/src/main";

const prep = (over: Partial<WidgetPrepCandidate>): WidgetPrepCandidate => ({
  id: "p0",
  title: "Hazırlık",
  exam_type: "TYT",
  exam_date: null,
  created_at: "2026-11-01T00:00:00Z",
  ...over,
});

const payload = (over: Partial<WidgetPayload> = {}): WidgetPayload => ({
  v: WIDGET_PAYLOAD_VERSION,
  prepId: "11111111-1111-4111-8111-111111111111",
  prepTitle: "Biyoloji vizesi",
  examDate: "2026-12-20",
  streak: 6,
  lastActiveDay: "2026-12-11",
  nextStepTitle: "Hücre zarı",
  nextStepMeta: "Konu testi · 15 dk",
  weekDots: [true, false, true, false, true, false, false],
  weekStart: "2026-12-07",
  ...over,
});

describe("widget: hazırlık seçimi ve hafta", () => {
  const today = "2026-12-11";

  it("son çalışılan hazırlık önce gelir; sınavı geçmişse sıradaki kural", () => {
    const preps = [
      prep({ id: "a", exam_date: "2026-12-30", created_at: "2026-12-01" }),
      prep({ id: "b", exam_date: "2026-12-15", created_at: "2026-11-20" }),
      prep({ id: "c", exam_date: "2026-12-01", created_at: "2026-12-05" }),
    ];
    expect(pickWidgetPrep(preps, "a", today)?.id).toBe("a");
    // Son çalışılanın sınavı geçmiş: sınavı en yakın olan.
    expect(pickWidgetPrep(preps, "c", today)?.id).toBe("b");
    expect(pickWidgetPrep(preps, null, today)?.id).toBe("b");
  });

  it("tarihli hazırlık yoksa en yeni; hepsi geçmişse null", () => {
    const undated = [
      prep({ id: "x", created_at: "2026-10-01" }),
      prep({ id: "y", created_at: "2026-11-01" }),
    ];
    expect(pickWidgetPrep(undated, null, today)?.id).toBe("y");
    expect(pickWidgetPrep([prep({ id: "z", exam_date: "2026-12-10" })], "z", today)).toBeNull();
    // Sınav bugünse hâlâ geçerli.
    expect(pickWidgetPrep([prep({ id: "t", exam_date: today })], null, today)?.id).toBe("t");
  });

  it("hafta pazartesiden başlar; noktalar yalnız bu haftanın günleri", () => {
    expect(weekStartOf("2026-12-11")).toBe("2026-12-07");
    expect(weekStartOf("2026-12-13")).toBe("2026-12-07");
    expect(weekStartOf("2026-12-14")).toBe("2026-12-14");
    expect(weekStartOf("2027-01-01")).toBe("2026-12-28");
    expect(weekDotsFor(["2026-12-07", "2026-12-09", "2026-12-04"], today)).toEqual([
      true, false, true, false, false, false, false,
    ]);
  });

  it("gün farkı takvim günüyle", () => {
    expect(dayDiff("2026-12-11", "2026-12-20")).toBe(9);
    expect(dayDiff("2026-12-31", "2027-01-01")).toBe(1);
    expect(dayDiff("2026-12-11", "2026-12-11")).toBe(0);
  });
});

describe("widget: yerel tarafa giden veri şekle sokulur", () => {
  it("bozuk ya da eksik alan boş sayılır; hafta başı yoksa veri yok", () => {
    expect(normalizeWidgetPayload(null)).toBeNull();
    expect(normalizeWidgetPayload({ ...payload(), weekStart: "dün" })).toBeNull();
    const clean = normalizeWidgetPayload({
      ...payload(),
      prepId: "<script>",
      examDate: "20.12.2026",
      streak: -4,
      prepTitle: "  Uzun   ad  ",
      weekDots: [true, "evet", 1],
    });
    expect(clean).toMatchObject({
      prepId: null,
      examDate: null,
      streak: 0,
      prepTitle: "Uzun ad",
      weekDots: [true, false, false, false, false, false, false],
    });
  });
});

describe("widget: günlük karar (yerel kodla aynı tablo)", () => {
  it("veri yoksa oturum yok: 'Cortex Plus'ı aç'", () => {
    expect(widgetView(null, "2026-12-11")).toEqual({ kind: "signedOut" });
    expect(widgetPath(widgetView(null, "2026-12-11"))).toBe("/ogretmen");
  });

  it("bugün çalışıldı: kalan gün, seri, bugünün noktası dolu", () => {
    const view = widgetView(payload({ weekDots: [true, false, true, false, false, false, false] }), "2026-12-11");
    expect(view).toMatchObject({ kind: "ready", daysLeft: 9, studiedToday: true, streak: 6, todayIndex: 4 });
    if (view.kind !== "ready") throw new Error("ready");
    expect(view.weekDots[4]).toBe(true);
    expect(widgetPath(view)).toBe("/deneme-sinavlari/11111111-1111-4111-8111-111111111111");
  });

  it("uygulama günlerce açılmasa da: dün çalışıldıysa seri durur, daha eskiyse 0", () => {
    const yesterday = widgetView(payload({ lastActiveDay: "2026-12-11" }), "2026-12-12");
    expect(yesterday).toMatchObject({ studiedToday: false, streak: 6, daysLeft: 8 });
    const broken = widgetView(payload({ lastActiveDay: "2026-12-11" }), "2026-12-13");
    expect(broken).toMatchObject({ studiedToday: false, streak: 0 });
  });

  it("sınav günü 0, sınav geçince yalnız seri; hafta dönünce noktalar boş", () => {
    expect(widgetView(payload(), "2026-12-20")).toMatchObject({ daysLeft: 0 });
    expect(widgetView(payload(), "2026-12-21")).toMatchObject({ daysLeft: null });
    const nextWeek = widgetView(payload(), "2026-12-14");
    if (nextWeek.kind !== "ready") throw new Error("ready");
    expect(nextWeek.weekDots).toEqual([false, false, false, false, false, false, false]);
  });

  it("seri satırı", () => {
    expect(streakLine(4)).toBe("4 günlük seri");
    expect(streakLine(0)).toBe(WIDGET_COPY.streakWaits);
  });
});

// --- Sunucu verisi: yalnız öğrencinin kendi satırları ---

type Call = { table: string; ops: unknown[][] };

function fakeSupabase(results: Record<string, { data: unknown; error?: unknown }>) {
  const calls: Call[] = [];
  const client = {
    from(table: string) {
      const call: Call = { table, ops: [] };
      calls.push(call);
      const builder: Record<string, unknown> = {};
      for (const method of ["select", "eq", "neq", "or", "order", "limit", "gte", "lte", "not", "in"]) {
        builder[method] = (...args: unknown[]) => {
          call.ops.push([method, ...args]);
          return builder;
        };
      }
      builder.maybeSingle = () => builder;
      builder.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
        Promise.resolve(results[table] ?? { data: null }).then(resolve, reject);
      return builder;
    },
  };
  return { calls, client };
}

vi.mock("server-only", () => ({}));

describe("widget: sunucu verisi", () => {
  const PREP = "22222222-2222-4222-8222-222222222222";
  const now = new Date("2026-12-11T09:00:00Z");

  it("her sorgu öğrencinin kimliğiyle; kalkan günü nokta değil; sıradaki adım 'tür · süre'", async () => {
    const { loadWidgetPayload } = await import("@/lib/mobile/widget-load");
    const { calls, client } = fakeSupabase({
      exam_prep_node_attempts: { data: { exam_prep_id: PREP } },
      exam_preps: {
        data: [{ id: PREP, title: "Kimya  ,  vize", exam_type: "Kimya", exam_date: "2026-12-18", created_at: "2026-12-01" }],
      },
      user_streaks: { data: { current_streak: 3, last_activity_date: "2026-12-11" } },
      user_activity_days: {
        data: [
          { activity_date: "2026-12-08", source: "app" },
          { activity_date: "2026-12-10", source: "streak_freeze" },
          { activity_date: "2026-12-11", source: "app" },
        ],
      },
      exam_prep_nodes: {
        data: [
          { id: "n1", status: "done", kind: "lesson", title: "Mol kavramı", sort_order: 1, session_meta: null },
          { id: "n2", status: "ready", kind: "quiz", title: "Mol kavramı", sort_order: 2, session_meta: { activityMinutes: 12 } },
        ],
      },
    });
    const result = await loadWidgetPayload(client as never, "u1", now);
    expect(result).toMatchObject({
      v: WIDGET_PAYLOAD_VERSION,
      prepId: PREP,
      prepTitle: "Kimya, vize",
      examDate: "2026-12-18",
      streak: 3,
      lastActiveDay: "2026-12-11",
      weekStart: "2026-12-07",
      weekDots: [false, true, false, false, true, false, false],
    });
    expect(result.nextStepTitle).toBeTruthy();
    expect(result.nextStepMeta).toMatch(/ · 12 dk$/);
    for (const call of calls) {
      if (call.table === "exam_prep_nodes") {
        expect(call.ops).toContainEqual(["eq", "exam_prep_id", PREP]);
      } else {
        expect(call.ops, call.table).toContainEqual(["eq", "user_id", "u1"]);
      }
    }
    // Dondurma hakkını harcayan yazım çağrılmaz: yalnız okuma sorguları.
    expect(calls.map((call) => call.table).sort()).toEqual(
      ["exam_prep_node_attempts", "exam_prep_nodes", "exam_preps", "user_activity_days", "user_streaks"].sort(),
    );
  });

  it("okuma düşerse o parça boş kalır, widget yine çizilir", async () => {
    const { loadWidgetPayload } = await import("@/lib/mobile/widget-load");
    const { client } = fakeSupabase({
      exam_prep_node_attempts: { data: null, error: { message: "x" } },
      exam_preps: { data: null, error: { message: "x" } },
      user_streaks: { data: null, error: { message: "x" } },
      user_activity_days: { data: null, error: { message: "x" } },
    });
    const result = await loadWidgetPayload(client as never, "u1", now);
    expect(result).toMatchObject({
      prepId: null,
      examDate: null,
      streak: 0,
      lastActiveDay: null,
      nextStepTitle: null,
      weekDots: [false, false, false, false, false, false, false],
    });
  });
});

describe("widget: uç", () => {
  beforeEach(() => vi.resetModules());

  it("oturum yoksa 401; varsa öğrencinin kendi kimliğiyle okur ve önbelleğe almaz", async () => {
    vi.doMock("@/lib/api/guards", () => ({
      withUser: vi.fn(async (request: Request) =>
        request.headers.get("x-test") === "anon"
          ? { ok: false, response: new Response("{}", { status: 401 }) }
          : { ok: true, ctx: { userId: "u9", supabase: { tag: "own" } } },
      ),
    }));
    const load = vi.fn(async () => payload());
    vi.doMock("@/lib/mobile/widget-load", () => ({ loadWidgetPayload: load }));
    const { GET } = await import("@/app/api/app/widget/route");
    const anon = await GET(new Request("https://cortexplus.app/api/app/widget", { headers: { "x-test": "anon" } }));
    expect(anon.status).toBe(401);
    expect(load).not.toHaveBeenCalled();
    const ok = await GET(new Request("https://cortexplus.app/api/app/widget"));
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("no-store");
    expect(load).toHaveBeenCalledWith({ tag: "own" }, "u9");
    expect(await ok.json()).toMatchObject({ prepTitle: "Biyoloji vizesi" });
  });
});

describe("widget: Android sözleşmesi", () => {
  const manifest = read(`${ANDROID}/AndroidManifest.xml`);
  const view = read(`${ANDROID}/java/app/cortexplus/mobile/CortexWidgetView.java`);
  const data = read(`${ANDROID}/java/app/cortexplus/mobile/CortexWidgetData.java`);
  const plugin = read(`${ANDROID}/java/app/cortexplus/mobile/CortexDevicePlugin.java`);
  const strings = read(`${ANDROID}/res/values/strings.xml`);

  it("yeni izin yok; iki sağlayıcı dışa kapalı ve widget bilgi dosyasıyla", () => {
    const permissions = [...manifest.matchAll(/<uses-permission android:name="([^"]+)"/g)].map((match) => match[1]);
    expect(permissions).toEqual([
      "android.permission.INTERNET",
      "android.permission.POST_NOTIFICATIONS",
      "android.permission.RECORD_AUDIO",
      "android.permission.MODIFY_AUDIO_SETTINGS",
      "android.permission.FOREGROUND_SERVICE",
      "android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK",
      "android.permission.USE_BIOMETRIC",
      "android.permission.SCHEDULE_EXACT_ALARM",
    ]);
    for (const [name, info] of [
      ["CortexWidgetSmall", "cortex_widget_small_info"],
      ["CortexWidgetMedium", "cortex_widget_medium_info"],
    ]) {
      const block = manifest.slice(manifest.indexOf(`android:name=".${name}"`), manifest.indexOf("</receiver>", manifest.indexOf(name)));
      expect(block).toContain('android:exported="false"');
      expect(block).toContain("android.appwidget.action.APPWIDGET_UPDATE");
      expect(block).toContain(`@xml/${info}`);
    }
  });

  it("widget ağa çıkmaz: yerel kodda ağ sınıfı yok", () => {
    for (const source of [view, data]) {
      expect(source).not.toMatch(/HttpURLConnection|OkHttp|java\.net\.URL\b|Socket/);
    }
    for (const file of ["cortex_widget_small_info", "cortex_widget_medium_info"]) {
      expect(read(`${ANDROID}/res/xml/${file}.xml`)).toContain('android:updatePeriodMillis="1800000"');
    }
  });

  it("metinler WIDGET_COPY ile birebir", () => {
    const javaCopy: [string, string][] = [
      ["OPEN_APP", WIDGET_COPY.openApp],
      ["START_TODAY", WIDGET_COPY.startToday],
      ["START_TODAY_EM", WIDGET_COPY.startTodayEm],
      ["STREAK_WAITS", WIDGET_COPY.streakWaits],
      ["EXAM_LABEL", WIDGET_COPY.examLabel],
      ["NEXT_LABEL", WIDGET_COPY.nextLabel],
      ["STREAK_LABEL", WIDGET_COPY.streakLabel],
      ["DAYS", WIDGET_COPY.days],
      ["EXAM_TODAY", WIDGET_COPY.examToday],
      ["EXAM_TODAY_UNIT", WIDGET_COPY.examTodayUnit],
      ["STREAK_SUFFIX", WIDGET_COPY.streakSuffix],
      ["STREAK_DONE", WIDGET_COPY.streakDone],
      ["NO_PREP_TITLE", WIDGET_COPY.noPrepTitle],
      ["NO_PREP_META", WIDGET_COPY.noPrepMeta],
      ["PATH_DONE", WIDGET_COPY.pathDone],
      ["PATH_DONE_META", WIDGET_COPY.pathDoneMeta],
    ];
    for (const [name, text] of javaCopy) expect(view).toContain(`static final String ${name} = "${text}";`);
    expect(strings).toContain(`<string name="cx_widget_small_label">${WIDGET_COPY.smallLabel}</string>`);
    expect(strings).toContain(`<string name="cx_widget_medium_label">${WIDGET_COPY.mediumLabel}</string>`);
    expect(strings).toContain(`<string name="cx_widget_description">${WIDGET_COPY.description}</string>`);
    expect(strings).toContain(`<string name="cx_widget_start">${WIDGET_COPY.startToday} <i>${WIDGET_COPY.startTodayEm}</i></string>`);
    expect(strings).toContain(`<string name="cx_widget_open_app">${WIDGET_COPY.openApp.replace("'", "\\'")}</string>`);
  });

  it("karar tablosu TypeScript'le aynı: İstanbul günü, dün/bugün serisi, hafta başı, geçmiş sınav", () => {
    expect(data).toContain('TimeZone.getTimeZone("Europe/Istanbul")');
    expect(data).toMatch(/lastActiveDay\.equals\(today\) \|\| lastActiveDay\.equals\(yesterday\) \? streak : 0/);
    expect(data).toMatch(/return left >= 0 \? left : -1;/);
    expect(data).toContain("weekStartOf(today).equals(weekStart)");
    // Dokununca o hazırlık: uygulamanın bağlantı yolu (appUrlPath) aynı adresi okur.
    expect(view).toContain('"/deneme-sinavlari/" + data.prepId');
    expect(view).toContain("PendingIntent.FLAG_IMMUTABLE");
  });

  it("eklenti iki yöntemi taşır; uygulama ve ağ kodu widget'a girmez", () => {
    expect(plugin).toMatch(/@PluginMethod\s+public void setWidgetData\(PluginCall call\)/);
    expect(plugin).toMatch(/@PluginMethod\s+public void clearWidgetData\(PluginCall call\)/);
    expect(plugin).toContain("CortexWidgetView.updateAll(getContext())");
  });

  it("uygulama: açılışta, öne gelişte ve etkinlik bitince tazeler; çıkışta siler", () => {
    const bootstrap = read("src/components/native/native-bootstrap.tsx");
    expect(bootstrap).toContain("await syncWidget({ force: true });");
    expect(bootstrap).toContain("window.addEventListener(STARS_CHANGED_EVENT, onActivity)");
    expect(bootstrap).toMatch(/appStateChange[\s\S]{0,300}void syncWidget\(\);/);
    expect(read("src/components/native/native-push-token-field.tsx")).toContain("void clearWidget();");
  });
});
