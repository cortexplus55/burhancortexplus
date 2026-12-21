import UIKit
import UniformTypeIdentifiers
import ImageIO

/// Bu uzantı uygulamayı zorla açmaz, dışarıya veri göndermez. Öğrenci uygulamada önizleyip kendisi gönderir.
final class ShareViewController: UIViewController {
    private let titleLabel = UILabel()
    private let hint = UILabel()
    private let done = UIButton(type: .system)

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(white: 0.04, alpha: 1)
        titleLabel.font = .preferredFont(forTextStyle: .title2)
        titleLabel.text = "Cortex Plus"
        hint.font = .preferredFont(forTextStyle: .body)
        hint.text = "Dosya telefona alınıyor…"
        for label in [titleLabel, hint] {
            label.textAlignment = .center
            label.adjustsFontForContentSizeCategory = true
            label.numberOfLines = 0
            label.textColor = .white
        }
        done.setTitle("Kapat", for: .normal)
        done.setTitleColor(.black, for: .normal)
        done.titleLabel?.font = .preferredFont(forTextStyle: .headline)
        done.backgroundColor = .white
        done.layer.cornerRadius = 24
        done.isHidden = true
        done.addTarget(self, action: #selector(close), for: .touchUpInside)
        let stack = UIStackView(arrangedSubviews: [titleLabel, hint, done])
        stack.axis = .vertical
        stack.spacing = 20
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        let area = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            stack.centerYAnchor.constraint(equalTo: area.centerYAnchor),
            stack.leadingAnchor.constraint(equalTo: area.leadingAnchor, constant: 24),
            stack.trailingAnchor.constraint(equalTo: area.trailingAnchor, constant: -24),
            done.heightAnchor.constraint(greaterThanOrEqualToConstant: 48)
        ])
        let inputs = (extensionContext?.inputItems as? [NSExtensionItem] ?? []).flatMap { $0.attachments ?? [] }
        guard inputs.count == 1, let provider = inputs.first,
              let type = provider.registeredTypeIdentifiers.first(where: { id in
                  guard let type = UTType(id) else { return false }
                  return type.conforms(to: .pdf) || type.conforms(to: .image)
              }) else { finish(false); return }
        provider.loadFileRepresentation(forTypeIdentifier: type) { [weak self] url, _ in
            // iOS geçici URL'yi bu blok döndüğünde kaldırır. Kopya burada tamamlanmalı.
            let saved: Bool
            do {
                guard let source = url, source.isFileURL else { throw ShareInbox.Failure.invalid }
                try Self.save(source, pdf: UTType(type)?.conforms(to: .pdf) == true)
                saved = true
            } catch { saved = false }
            DispatchQueue.main.async { self?.finish(saved) }
        }
    }

    private func finish(_ success: Bool) {
        hint.text = success
            ? "Dosya 10 dakika hazır. Cortex Plus’ı açıp öğretmen ekranında önizleyebilirsin. Dosya henüz gönderilmedi."
            : "Dosya alınamadı. Tek bir PDF (en çok 50 MB) veya fotoğraf (en çok 15 MB) seçip tekrar dene."
        done.isHidden = false
    }

    @objc private func close() {
        extensionContext?.completeRequest(returningItems: nil)
    }

    private static func save(_ source: URL, pdf: Bool) throws {
        let info = try source.resourceValues(forKeys: [.fileSizeKey, .isRegularFileKey, .isSymbolicLinkKey])
        guard info.isRegularFile == true, info.isSymbolicLink != true, let size = info.fileSize,
              size > 0, size <= (pdf ? ShareInbox.pdfLimit : ShareInbox.photoLimit) else {
            throw ShareInbox.Failure.invalid
        }
        let directory = try ShareInbox.folder()
        let key = UUID().uuidString
        let temp = directory.appendingPathComponent("." + key)
        defer { try? FileManager.default.removeItem(at: temp) }
        if pdf {
            let input = try FileHandle(forReadingFrom: source)
            defer { try? input.close() }
            guard try input.read(upToCount: 5) == Data("%PDF-".utf8) else { throw ShareInbox.Failure.invalid }
            try input.seek(toOffset: 0)
            // Sınırlı bellekli uzantıda PDF'nin tamamını RAM'e alma.
            try Data().write(to: temp, options: .completeFileProtection)
            let output = try FileHandle(forWritingTo: temp)
            defer { try? output.close() }
            var count = 0
            while let chunk = try input.read(upToCount: 128 * 1024), !chunk.isEmpty {
                count += chunk.count
                guard count <= ShareInbox.pdfLimit else { throw ShareInbox.Failure.invalid }
                try output.write(contentsOf: chunk)
            }
            guard count == size else { throw ShareInbox.Failure.invalid }
        } else {
            // HEIC dahil fotoğrafları konum verisi olmadan sohbetin desteklediği JPEG biçimine çevir.
            let options: [CFString: Any] = [
                kCGImageSourceCreateThumbnailFromImageAlways: true,
                kCGImageSourceCreateThumbnailWithTransform: true,
                kCGImageSourceThumbnailMaxPixelSize: 2048
            ]
            guard let reader = CGImageSourceCreateWithURL(source as CFURL, nil),
                  let frame = CGImageSourceCreateThumbnailAtIndex(reader, 0, options as CFDictionary),
                  let data = UIImage(cgImage: frame).jpegData(compressionQuality: 0.9),
                  data.count <= ShareInbox.photoLimit else { throw ShareInbox.Failure.invalid }
            try data.write(to: temp, options: .completeFileProtection)
        }
        let name = "\(ShareInbox.now).\(key)." + (pdf ? "pdf" : "jpg")
        try FileManager.default.moveItem(at: temp, to: directory.appendingPathComponent(name))
        _ = try ShareInbox.pending()
    }
}
