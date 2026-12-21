import Capacitor
import Foundation
import WebKit

@objc(CortexSharePlugin)
public class CortexSharePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "CortexSharePlugin"
    public let jsName = "CortexShare"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "peek", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "discard", returnType: CAPPluginReturnPromise)
    ]
    private let queue = DispatchQueue(label: "app.cortexplus.mobile.inbox")

    private func withPending(_ call: CAPPluginCall, needsTeacher: Bool = false, action: @escaping (ShareInbox?) throws -> Void) {
        DispatchQueue.main.async {
            guard let page = self.webView?.url, page.scheme == "https", page.host == "cortexplus.app",
                  (!needsTeacher || page.path == "/ogretmen"),
                  page.port == nil || page.port == 443 else {
                call.reject("Paylaşım açılamadı.")
                return
            }
            self.queue.async {
                do { try action(ShareInbox.pending()) }
                catch { call.reject("Paylaşım okunamadı.") }
            }
        }
    }

    @objc func peek(_ call: CAPPluginCall) {
        withPending(call) { item in
            guard let item = item else { call.resolve(); return }
            let remaining = Int(max(0, item.expiresAt - ShareInbox.now))
            call.resolve(["id": item.id, "mime": item.mime, "size": item.size, "remainingMs": remaining])
        }
    }

    @objc func read(_ call: CAPPluginCall) {
        withPending(call, needsTeacher: true) { item in
            guard let item = item, item.id == call.getString("id"),
                  let offset = call.getInt("offset"), offset >= 0, offset < item.size else {
                call.reject("Paylaşımın süresi doldu.")
                return
            }
            let handle = try FileHandle(forReadingFrom: item.file)
            defer { try? handle.close() }
            try handle.seek(toOffset: UInt64(offset))
            guard let bytes = try handle.read(upToCount: 128 * 1024), !bytes.isEmpty else {
                throw ShareInbox.Failure.invalid
            }
            call.resolve(["data": bytes.base64EncodedString()])
        }
    }

    @objc func discard(_ call: CAPPluginCall) {
        withPending(call) { item in
            if let item = item, item.id == call.getString("id") {
                try FileManager.default.removeItem(at: item.file)
            }
            call.resolve()
        }
    }
}
