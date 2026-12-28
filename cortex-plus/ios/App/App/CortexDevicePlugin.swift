import AVFoundation
import AuthenticationServices
import Capacitor
import LocalAuthentication
import StoreKit
import UIKit
import WidgetKit
import Vision
import ImageIO

/// Cortex Plus'ın kendi yerel köprüsü (26 Kasım 2026, mobil 1. adım). Sayfa `registerPlugin("CortexDevice")` ile
/// çağırır (`src/lib/platform/native-device.ts`); köprü `CortexBridgeViewController` içinde kaydedilir.
///
/// - Uygulama kilidi: yüz tanıma, parmak izi ya da cihaz şifresi (`deviceOwnerAuthentication`). Biyometrik veri
///   cihazdan çıkmaz; sayfa yalnız "doğrulandı / doğrulanmadı" sonucunu görür.
/// - Mağaza değerlendirmesi: işletim sisteminin kendi penceresi. Gösterilip gösterilmeyeceğine sistem karar verir.
/// - Ders sesi: iOS'ta kilit ekranı ve Denetim Merkezi bilgisini web görünümü (Media Session) kendisi yayımlar; burada
///   yalnız ses oturumunun "çalma" kipinde etkin olduğu güvenceye alınır (arka planda sürmesi için).
/// - Ana ekran widget'ı (L-6B): `setWidgetData` / `clearWidgetData` App Group'taki ortak ayara yazar, widget'lar
///   yeniden çizilir (`ios/App/CortexWidget/CortexWidget.swift`). Widget ağa çıkmaz.
@objc(CortexDevicePlugin)
public class CortexDevicePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "CortexDevicePlugin"
    public let jsName = "CortexDevice"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "readReportText", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openAppSettings", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "biometricStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "biometricVerify", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestReview", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "mediaUpdate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "mediaStop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startAuthSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "signInWithApple", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setWidgetData", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearWidgetData", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getDeviceId", returnType: CAPPluginReturnPromise)
    ]

    /// Widget'la paylaşılan ayar (App Group). Ad ve anahtar `CortexWidget.swift` → `CortexWidgetShared` ile aynı.
    static let widgetAppGroup = "group.app.cortexplus.mobile"
    static let widgetDataKey = "cortex_widget_data"

    /// Süren güvenli giriş penceresi (Google ve Apple ile giriş; 4 Aralık 2026). Pencere kapanana kadar tutulur.
    private var authSession: ASWebAuthenticationSession?

    /// Süren yerel Apple girişi (10 Aralık 2026, G-2). Sistem sayfası kapanana kadar çağrı ve denetleyici tutulur.
    private var appleCall: CAPPluginCall?
    private var appleController: ASAuthorizationController?

    @objc func readReportText(_ call: CAPPluginCall) {
        guard let jpeg = call.getString("jpeg"), jpeg.utf8.count <= 6_000_000 else {
            call.reject("Geçersiz görsel.")
            return
        }
        DispatchQueue.global(qos: .userInitiated).async {
            guard let data = Data(base64Encoded: jpeg),
                  let source = CGImageSourceCreateWithData(data as CFData, nil),
                  let info = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
                  let width = info[kCGImagePropertyPixelWidth] as? Int, (1...2048).contains(width),
                  let height = info[kCGImagePropertyPixelHeight] as? Int, (1...2048).contains(height) else {
                call.reject("Görsel okunamadı.")
                return
            }
            let request = VNRecognizeTextRequest()
            request.recognitionLevel = .accurate
            request.usesLanguageCorrection = false
            do {
                try VNImageRequestHandler(data: data, options: [:]).perform([request])
                let lines = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
                call.resolve(["text": lines.joined(separator: "\n")])
            } catch {
                call.reject("Net belgesi okunamadı.")
            }
        }
    }

    @objc func openAppSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let url = URL(string: UIApplication.openSettingsURLString) else {
                call.reject("Ayarlar açılamadı.")
                return
            }
            UIApplication.shared.open(url, options: [:]) { opened in
                if opened { call.resolve() } else { call.reject("Ayarlar açılamadı.") }
            }
        }
    }

    @objc func biometricStatus(_ call: CAPPluginCall) {
        let biometricContext = LAContext()
        var biometricError: NSError?
        let biometric = biometricContext.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &biometricError)
        var ownerError: NSError?
        let available = LAContext().canEvaluatePolicy(.deviceOwnerAuthentication, error: &ownerError)
        var kind = "none"
        if biometric {
            switch biometricContext.biometryType {
            case .faceID:
                kind = "face"
            case .touchID:
                kind = "fingerprint"
            default:
                kind = "biometric"
            }
        } else if available {
            kind = "passcode"
        }
        call.resolve(["available": available, "biometric": biometric, "kind": kind])
    }

    @objc func biometricVerify(_ call: CAPPluginCall) {
        let reason = call.getString("reason") ?? "Cortex Plus'ı açmak için kimliğini doğrula."
        let context = LAContext()
        context.localizedCancelTitle = call.getString("cancelTitle") ?? "Vazgeç"
        context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason) { success, error in
            if success {
                call.resolve(["verified": true])
                return
            }
            var outcome = "failed"
            if let code = (error as? LAError)?.code {
                switch code {
                case .userCancel, .appCancel, .systemCancel:
                    outcome = "cancelled"
                case .passcodeNotSet, .biometryNotEnrolled, .biometryNotAvailable:
                    outcome = "unavailable"
                case .biometryLockout:
                    outcome = "lockout"
                default:
                    outcome = "failed"
                }
            }
            call.resolve(["verified": false, "reason": outcome])
        }
    }

    @objc func requestReview(_ call: CAPPluginCall) {
        Task { @MainActor in
            let scene = UIApplication.shared.connectedScenes
                .first(where: { $0.activationState == .foregroundActive }) as? UIWindowScene
            guard let windowScene = scene else {
                call.resolve(["requested": false])
                return
            }
            if #available(iOS 16.0, *) {
                AppStore.requestReview(in: windowScene)
            } else {
                SKStoreReviewController.requestReview(in: windowScene)
            }
            call.resolve(["requested": true])
        }
    }

    @objc func mediaUpdate(_ call: CAPPluginCall) {
        if call.getBool("playing") == true {
            try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio, options: [])
            try? AVAudioSession.sharedInstance().setActive(true)
        }
        call.resolve(["native": false])
    }

    @objc func mediaStop(_ call: CAPPluginCall) {
        call.resolve()
    }

    /// Google ve Apple ile giriş (4 Aralık 2026): Google uygulamanın web görünümünde girişi reddeder; giriş, sistemin
    /// güvenli giriş penceresinde (ASWebAuthenticationSession, Safari ile aynı çerezler) açılır. Dönüş adresi
    /// `app.cortexplus.mobile://auth/callback?code=…` sayfaya geri verilir, oturumu sayfa kurar.
    @objc func startAuthSession(_ call: CAPPluginCall) {
        guard let raw = call.getString("url"), let url = URL(string: raw), url.scheme == "https" else {
            call.reject("invalid_url")
            return
        }
        let scheme = call.getString("callbackScheme") ?? "app.cortexplus.mobile"
        DispatchQueue.main.async {
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: scheme) { [weak self] callbackURL, error in
                self?.authSession = nil
                if let callbackURL = callbackURL {
                    call.resolve(["callbackUrl": callbackURL.absoluteString])
                    return
                }
                if let authError = error as? ASWebAuthenticationSessionError, authError.code == .canceledLogin {
                    call.resolve(["cancelled": true])
                    return
                }
                call.resolve(["cancelled": true, "error": error?.localizedDescription ?? "failed"])
            }
            session.presentationContextProvider = self
            session.prefersEphemeralWebBrowserSession = false
            self.authSession = session
            if !session.start() {
                self.authSession = nil
                call.resolve(["cancelled": true, "error": "start_failed"])
            }
        }
    }
}

extension CortexDevicePlugin {
    /// Ana ekran widget'ının verisi (L-6B, 11 Aralık 2026): sayfa `/api/app/widget`'tan okuduğunu yazar; widget'lar
    /// hemen yeniden çizilir. Hafta başı olmayan veri yazılmaz (widget bozuk veriyle çizilmesin).
    @objc func setWidgetData(_ call: CAPPluginCall) {
        let options: [AnyHashable: Any] = call.options ?? [:]
        guard options["weekStart"] is String,
              JSONSerialization.isValidJSONObject(options),
              let data = try? JSONSerialization.data(withJSONObject: options),
              let defaults = UserDefaults(suiteName: CortexDevicePlugin.widgetAppGroup) else {
            call.resolve(["saved": false])
            return
        }
        defaults.set(data, forKey: CortexDevicePlugin.widgetDataKey)
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve(["saved": true])
    }

    /// Çıkışta ve oturum düşünce: widget "Cortex Plus'ı aç" der.
    /// K0 (17 Aralık 2026): cihaz kuralı için satıcıya özgü kimlik (identifierForVendor). Sunucuya yalnız özeti gider;
    /// reklam kimliği değildir, izin ve takip gerektirmez.
    @objc func getDeviceId(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            call.resolve(["id": UIDevice.current.identifierForVendor?.uuidString ?? ""])
        }
    }

    @objc func clearWidgetData(_ call: CAPPluginCall) {
        UserDefaults(suiteName: CortexDevicePlugin.widgetAppGroup)?.removeObject(forKey: CortexDevicePlugin.widgetDataKey)
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }

    /// iPhone'da Apple ile giriş (10 Aralık 2026, G-2): tarayıcı penceresi değil, sistemin kendi Apple sayfası (Face ID
    /// ile tek dokunuş). Sayfa nonce'un SHA-256 özetini verir (Apple'a giden), ham hâlini kendisi Supabase'e verir.
    /// Dönüş: { identityToken, authorizationCode, givenName?, familyName?, email? } ya da { cancelled: true }.
    /// Apple adı ve e-postayı yalnız ilk yetkilendirmede verir.
    @objc func signInWithApple(_ call: CAPPluginCall) {
        guard let nonce = call.getString("nonce"), !nonce.isEmpty else {
            call.reject("invalid_nonce")
            return
        }
        let scopes = (call.getArray("scopes") ?? ["email", "fullName"]).compactMap { $0 as? String }
        DispatchQueue.main.async {
            if self.appleCall != nil {
                call.resolve(["cancelled": true, "error": "busy"])
                return
            }
            let request = ASAuthorizationAppleIDProvider().createRequest()
            var requested: [ASAuthorization.Scope] = []
            if scopes.contains("email") { requested.append(.email) }
            if scopes.contains("fullName") { requested.append(.fullName) }
            request.requestedScopes = requested
            request.nonce = nonce
            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            self.appleCall = call
            self.appleController = controller
            controller.performRequests()
        }
    }

    private func finishApple(_ result: [String: Any]) {
        let call = appleCall
        appleCall = nil
        appleController = nil
        call?.resolve(result)
    }
}

extension CortexDevicePlugin: ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        return bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
              let tokenData = credential.identityToken,
              let token = String(data: tokenData, encoding: .utf8) else {
            finishApple(["error": "no_token"])
            return
        }
        var result: [String: Any] = ["identityToken": token]
        if let codeData = credential.authorizationCode, let code = String(data: codeData, encoding: .utf8) {
            result["authorizationCode"] = code
        }
        if let given = credential.fullName?.givenName, !given.isEmpty { result["givenName"] = given }
        if let family = credential.fullName?.familyName, !family.isEmpty { result["familyName"] = family }
        if let email = credential.email, !email.isEmpty { result["email"] = email }
        finishApple(result)
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        if let authError = error as? ASAuthorizationError, authError.code == .canceled {
            finishApple(["cancelled": true])
            return
        }
        finishApple(["error": (error as NSError).localizedDescription])
    }
}

extension CortexDevicePlugin: ASWebAuthenticationPresentationContextProviding {
    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        return bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }
}
