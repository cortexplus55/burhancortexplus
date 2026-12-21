import Capacitor
import UIKit

/// Capacitor'ın web görünümü denetleyicisi; uygulamanın kendi eklentisini (`CortexDevicePlugin`) köprüye kaydeder.
/// Paket olarak dağıtılmayan, uygulamanın içindeki eklentiler bu yolla tanıtılır.
class CortexBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(CortexDevicePlugin())
        bridge?.registerPluginInstance(CortexSharePlugin())
        // Kenardan kaydırarak geri (10 Aralık 2026, T-1): sayfa geçmişinde geri gider (Next'in istemci gezinmesi de
        // geçmişe yazılır). Ders ve test cevapları sunucuya ve cihaza kayıtlı; sesli görüşme sayfadan çıkınca kapanır
        // ve konuşma kaydedilir. Geçmiş boşsa hareket bir şey yapmaz.
        webView?.allowsBackForwardNavigationGestures = true
    }
}
