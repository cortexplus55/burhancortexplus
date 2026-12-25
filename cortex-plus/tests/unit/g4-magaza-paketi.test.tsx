/** @vitest-environment jsdom */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";

/* G4 (17 Aralık 2026): mağaza paketi ayarları ve mağazanın kendi fiyat metni. */

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }), usePathname: () => "/pay" }));
vi.mock("@/lib/platform/native-purchases", async (orig) => ({
  ...(await orig<typeof import("@/lib/platform/native-purchases")>()),
  ensureStorePurchases: async () => true,
  storeTrialQuote: async () => null,
  storePriceStrings: async () => ({ plus_monthly: "₺649,99", ek_kredi_200: "₺219,99" }),
}));

const read = (path: string) => readFileSync(path, "utf8");

afterEach(cleanup);

describe("Android release", () => {
  it("küçültme ve kaynak ayıklama açık; optimize varsayılanı ve kurallar dosyası", () => {
    const gradle = read("android/app/build.gradle");
    expect(gradle).toMatch(/release \{[\s\S]*minifyEnabled true[\s\S]*shrinkResources true/);
    expect(gradle).toContain("getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro'");
    const rules = read("android/app/proguard-rules.pro");
    for (const rule of [
      "-keep class com.getcapacitor.** { *; }",
      "@com.getcapacitor.PluginMethod public <methods>;",
      "-keep public class * extends com.getcapacitor.Plugin { *; }",
      "-keep class app.cortexplus.mobile.** { *; }",
      "-keep class com.revenuecat.purchases.** { *; }",
      "-keep class com.google.firebase.messaging.** { *; }",
    ]) {
      expect(rules, rule).toContain(rule);
    }
  });

  it("uygulama verisi yedeğe ve cihaz aktarımına girmez", () => {
    const manifest = read("android/app/src/main/AndroidManifest.xml");
    expect(manifest).toContain('android:allowBackup="false"');
    expect(manifest).toContain('android:dataExtractionRules="@xml/data_extraction_rules"');
    expect(manifest).toContain('android:fullBackupContent="@xml/backup_rules"');
    const extraction = read("android/app/src/main/res/xml/data_extraction_rules.xml");
    for (const section of ["cloud-backup", "device-transfer"]) {
      const block = extraction.split(`<${section}>`)[1]?.split(`</${section}>`)[0] ?? "";
      for (const domain of ["root", "file", "database", "sharedpref", "external"]) {
        expect(block, `${section}/${domain}`).toContain(`<exclude domain="${domain}" path="." />`);
      }
    }
    expect(read("android/app/src/main/res/xml/backup_rules.xml")).toContain('<exclude domain="sharedpref" path="." />');
  });
});

describe("iOS release", () => {
  it("Release derlemesi production bildirim ortamıyla; Debug development; öbür yetkiler aynı", () => {
    const debug = read("ios/App/App/App.entitlements");
    const release = read("ios/App/App/App.Release.entitlements");
    expect(debug).toContain("<string>development</string>");
    expect(release).toContain("<string>production</string>");
    expect(release.replace("<string>production</string>", "<string>development</string>")).toBe(debug);
    const project = read("ios/App/App.xcodeproj/project.pbxproj");
    const releaseBlock = project.split("504EC3181FED79650016851F /* Release */ = {")[1]?.split("name = Release;")[0] ?? "";
    expect(releaseBlock).toContain("CODE_SIGN_ENTITLEMENTS = App/App.Release.entitlements;");
    const debugBlock = project.split("504EC3171FED79650016851F /* Debug */ = {")[1]?.split("name = Debug;")[0] ?? "";
    expect(debugBlock).toContain("CODE_SIGN_ENTITLEMENTS = App/App.entitlements;");
  });
});

describe("mağaza fiyatı (App Store 3.1.2)", () => {
  it("satın alma açıkken plan ve Ek Kredi fiyatı mağazanın metninden; kapalıyken veritabanındaki fiyat", async () => {
    const { NativeSubscriptionScreen } = await import("@/components/billing/native-subscription-screen");
    const { storeOffersFromPlans } = await import("@/lib/billing/store-products");
    const offers = storeOffersFromPlans([
      { slug: "plus-haftalik", price_try: 34900, active: true },
      { slug: "plus-aylik", price_try: 59900, active: true },
      { slug: "sigma-aylik", price_try: 199900, active: true },
    ]);
    const consumables = [{ productId: "ek_kredi_200", label: "200 Ek Kredi", priceKurus: 19900 }] as never;
    const { unmount } = render(
      <NativeSubscriptionScreen
        platform="ios"
        offers={offers}
        consumables={consumables}
        currentPlan={null}
        billing={{ live: true, apiKey: "test" }}
        userId="00000000-0000-4000-8000-000000000001"
      />,
    );
    await waitFor(() => expect(screen.getAllByText(/₺649,99/).length).toBeGreaterThan(0));
    expect(screen.getByRole("button", { name: /Pro .*649,99.*ile başla/ })).toBeTruthy();
    expect(screen.queryByTestId("store-trial")).toBeNull();
    expect(screen.getByText(/200 Ek Kredi · ₺219,99/)).toBeTruthy();
    unmount();
    render(<NativeSubscriptionScreen platform="ios" offers={offers} currentPlan={null} />);
    expect(screen.queryByText(/₺649,99/)).toBeNull();
    expect(screen.getAllByText(/599/).length).toBeGreaterThan(0);
  });

  it("deneme cümlesi mağaza fiyatını alır", async () => {
    const { trialPriceLine } = await import("@/lib/billing/store-trial");
    expect(trialPriceLine(59900, "₺649,99")).toContain("Sonra ₺649,99 / ay.");
    expect(trialPriceLine(59900)).toContain("599");
  });
});
