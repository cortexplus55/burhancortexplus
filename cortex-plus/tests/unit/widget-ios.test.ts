import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { WIDGET_COPY } from "@/lib/mobile/widget";
import { appUrlPath } from "@/lib/platform/native-links";

/*
  Ana ekran widget'ı, iOS (L-6B, 11 Aralık 2026): WidgetKit uzantısı (`app.cortexplus.mobile.widget`), veri App
  Group'taki ortak ayardan (`group.app.cortexplus.mobile`), ağa çıkmaz. Burada iOS dosyalarının sözleşmesi: metinler
  ve karar tablosu TypeScript'le aynı, ortak ad ve anahtar iki tarafta aynı, uzantı uygulamaya gömülü ve iPhone'a özel,
  gizlilik bildirimi Apple'ın App Group gerekçesiyle (1C8F.1). Derleme CI'da (mobile-build iOS).
*/

const root = path.resolve(__dirname, "../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8").replace(/\r\n/g, "\n");

const widget = read("ios/App/CortexWidget/CortexWidget.swift");
const plugin = read("ios/App/App/CortexDevicePlugin.swift");
const pbx = read("ios/App/App.xcodeproj/project.pbxproj");
const APP_GROUP = "group.app.cortexplus.mobile";

describe("iOS widget: metinler ve karar tablosu", () => {
  it("metinler WIDGET_COPY ile birebir", () => {
    for (const [key, text] of Object.entries(WIDGET_COPY)) {
      expect(widget, key).toContain(`static let ${key} = "${text}"`);
    }
  });

  it("karar: İstanbul günü, bugün/dün serisi, geçmiş sınav yok sayılır, hafta dönünce noktalar boş", () => {
    expect(widget).toContain('TimeZone(identifier: "Europe/Istanbul")');
    expect(widget).toContain("streak = (studied || payload.lastActiveDay == yesterday) ? payload.streak : 0");
    expect(widget).toContain("examDay - todayDay >= 0");
    expect(widget).toContain("CortexDay.weekStart(today) == payload.weekStart ? payload.weekDots");
    // Gece yarısı yeniden çizilir; ağa çıkılmaz.
    expect(widget).toContain("policy: .after(midnight.addingTimeInterval(60))");
    expect(widget).not.toMatch(/URLSession|URLRequest|dataTask/);
  });

  it("bugün çalışılmadıysa küçük widget 'Bugün başla.'; veri yoksa 'Cortex Plus'ı aç'; iOS 17'de kap arka planı", () => {
    expect(widget).toContain("if !state.signedIn || !state.studiedToday {");
    expect(widget).toContain("Text(CortexWidgetCopy.startTodayEm).italic()");
    expect(widget).toContain("Text(CortexWidgetCopy.openApp)");
    expect(widget).toMatch(/if #available\(iOSApplicationExtension 17\.0, \*\) \{\s*containerBackground\(for: \.widget\)/);
    expect(widget).toContain(".supportedFamilies([.systemSmall])");
    expect(widget).toContain(".supportedFamilies([.systemMedium])");
  });

  it("dokununca o hazırlık: uygulamanın kendi şeması, bağlantı yolu aynı adresi okur", () => {
    expect(widget).toContain('URL(string: "app.cortexplus.mobile://deneme-sinavlari/\\(prep)")');
    expect(appUrlPath("app.cortexplus.mobile://deneme-sinavlari/11111111-1111-4111-8111-111111111111")).toBe(
      "/deneme-sinavlari/11111111-1111-4111-8111-111111111111",
    );
    expect(appUrlPath("app.cortexplus.mobile://ogretmen")).toBe("/ogretmen");
  });
});

describe("iOS widget: ortak ayar ve eklenti", () => {
  it("App Group ve anahtar eklentide ve widget'ta aynı; iki yetki dosyasında grup var", () => {
    expect(widget).toContain(`static let appGroup = "${APP_GROUP}"`);
    expect(plugin).toContain(`static let widgetAppGroup = "${APP_GROUP}"`);
    expect(widget).toContain('static let dataKey = "cortex_widget_data"');
    expect(plugin).toContain('static let widgetDataKey = "cortex_widget_data"');
    for (const file of ["ios/App/App/App.entitlements", "ios/App/CortexWidget/CortexWidget.entitlements"]) {
      expect(read(file), file).toMatch(
        new RegExp(`<key>com\\.apple\\.security\\.application-groups</key>\\s*<array>\\s*<string>${APP_GROUP.replace(/\./g, "\\.")}</string>`),
      );
    }
  });

  it("eklenti iki yöntemi kaydeder ve widget'ları yeniden çizdirir", () => {
    expect(plugin).toContain('CAPPluginMethod(name: "setWidgetData", returnType: CAPPluginReturnPromise)');
    expect(plugin).toContain('CAPPluginMethod(name: "clearWidgetData", returnType: CAPPluginReturnPromise)');
    expect(plugin).toContain("@objc func setWidgetData(_ call: CAPPluginCall)");
    expect(plugin).toContain("@objc func clearWidgetData(_ call: CAPPluginCall)");
    expect(plugin.match(/WidgetCenter\.shared\.reloadAllTimelines\(\)/g)?.length).toBe(2);
    expect(plugin).toContain('guard options["weekStart"] is String');
  });

  it("gizlilik: widget takip etmez, veri toplamaz; App Group gerekçesi 1C8F.1 (uygulamada da)", () => {
    const own = read("ios/App/CortexWidget/PrivacyInfo.xcprivacy");
    expect(own).toMatch(/<key>NSPrivacyTracking<\/key>\s*<false\/>/);
    expect(own).toMatch(/<key>NSPrivacyCollectedDataTypes<\/key>\s*<array\/>/);
    expect(own).toMatch(/NSPrivacyAccessedAPICategoryUserDefaults<\/string>\s*<key>NSPrivacyAccessedAPITypeReasons<\/key>\s*<array>\s*<string>1C8F\.1<\/string>\s*<\/array>/);
    const app = read("ios/App/App/PrivacyInfo.xcprivacy");
    expect(app).toMatch(/<string>CA92\.1<\/string>\s*<string>1C8F\.1<\/string>/);
    expect(read("ios/App/CortexWidget/Info.plist")).toMatch(
      /<key>NSExtensionPointIdentifier<\/key>\s*<string>com\.apple\.widgetkit-extension<\/string>/,
    );
  });
});

describe("iOS widget: Xcode projesi ve CI", () => {
  const section = (name: string) => pbx.slice(pbx.indexOf(`/* Begin ${name} section */`), pbx.indexOf(`/* End ${name} section */`));

  it("uzantı hedefi: paket kimliği, iPhone, iOS 15, yetki ve bilgi dosyası", () => {
    expect(section("PBXNativeTarget")).toContain('productType = "com.apple.product-type.app-extension";');
    const configs = section("XCBuildConfiguration");
    expect(configs.match(/PRODUCT_BUNDLE_IDENTIFIER = app\.cortexplus\.mobile\.widget;/g)?.length).toBe(2);
    expect(configs.match(/CODE_SIGN_ENTITLEMENTS = CortexWidget\/CortexWidget\.entitlements;/g)?.length).toBe(2);
    expect(configs.match(/INFOPLIST_FILE = CortexWidget\/Info\.plist;/g)?.length).toBe(2);
    expect(configs).not.toMatch(/TARGETED_DEVICE_FAMILY = "?1,2"?;/);
    // Ana uygulama, widget ve paylaşım uzantısının Debug ile Release ayarları.
    expect(configs.match(/TARGETED_DEVICE_FAMILY = 1;/g)?.length).toBe(6);
  });

  it("uygulama uzantıyı derler ve gömer (Embed Foundation Extensions, hedef bağımlılığı)", () => {
    expect(section("PBXCopyFilesBuildPhase")).toMatch(/dstSubfolderSpec = 13;[\s\S]*CortexWidgetExtension\.appex in Embed Foundation Extensions/);
    expect(section("PBXTargetDependency")).toContain("target = C0E7B2412F0B00000000B041 /* CortexWidgetExtension */;");
    expect(section("PBXSourcesBuildPhase")).toContain("CortexWidget.swift in Sources");
    expect(section("PBXResourcesBuildPhase")).toMatch(/Assets\.xcassets in Resources[\s\S]*PrivacyInfo\.xcprivacy in Resources/);
  });

  it("CI: simülatör derlemesinde uzantı var; TestFlight arşivinde imzalı ve App Group'lu", () => {
    const mobile = readFileSync(path.join(root, "../.github/workflows/mobile-build.yml"), "utf8");
    expect(mobile).toContain("App.app/PlugIns/CortexWidgetExtension.appex");
    const testflight = readFileSync(path.join(root, "../.github/workflows/ios-testflight.yml"), "utf8");
    expect(testflight).toContain('codesign --verify --strict "$appex"');
    expect(testflight).toContain(`grep -q "${APP_GROUP}"`);
  });
});
