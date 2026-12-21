import SwiftUI
import WidgetKit

/// Ana ekran widget'ı (L-6B, 11 Aralık 2026). Uygulama veriyi `CortexDevice.setWidgetData` ile App Group'taki ortak
/// ayara yazar (`src/lib/platform/native-widget.ts`, `CortexDevicePlugin.swift`); widget yalnız oradan okur ve ağa
/// çıkmaz. Kalan gün, "bugün çalıştın mı" ve seri telefonun İstanbul gününe göre burada hesaplanır
/// (`src/lib/mobile/widget.ts` → `widgetView` ile aynı karar). Onaylı görünüm: nötr siyah, köşe yuvarlak, sistem
/// yazı tipi. Metinler `WIDGET_COPY` ile birebir aynı.

enum CortexWidgetShared {
    static let appGroup = "group.app.cortexplus.mobile"
    static let dataKey = "cortex_widget_data"
}

enum CortexWidgetCopy {
    static let openApp = "Cortex Plus'ı aç"
    static let startToday = "Bugün"
    static let startTodayEm = "başla."
    static let streakWaits = "Serin seni bekliyor"
    static let examLabel = "SINAVA"
    static let nextLabel = "SIRADAKİ"
    static let streakLabel = "SERİ"
    static let days = "gün"
    static let examToday = "Bugün"
    static let examTodayUnit = "sınav günü"
    static let streakSuffix = "günlük seri"
    static let streakDone = "Bugün tamam"
    static let noPrepTitle = "Bir hazırlık başlat"
    static let noPrepMeta = "Notunu yükle, yolun çıksın"
    static let pathDone = "Yolun tamam"
    static let pathDoneMeta = "Tekrarla ya da yeni bir hazırlık kur"
    static let smallLabel = "Sınav sayacı"
    static let mediumLabel = "Sınav ve sıradaki adım"
    static let description = "Sınavına kalan gün, serin ve sıradaki adımın"
}

// MARK: - Veri

struct CortexWidgetPayload: Decodable {
    let reviewDueOn: String?
    let prepId: String?
    let prepTitle: String?
    let examDate: String?
    let streak: Int
    let lastActiveDay: String?
    let nextStepTitle: String?
    let nextStepMeta: String?
    let weekDots: [Bool]
    let weekStart: String

    private enum Keys: String, CodingKey {
        case reviewDueOn, prepId, prepTitle, examDate, streak, lastActiveDay, nextStepTitle, nextStepMeta, weekDots, weekStart
    }

    init(from decoder: Decoder) throws {
        let values = try decoder.container(keyedBy: Keys.self)
        func text(_ key: Keys, _ limit: Int) -> String? {
            guard let raw = (try? values.decodeIfPresent(String.self, forKey: key)) ?? nil else { return nil }
            let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            return trimmed.isEmpty ? nil : String(trimmed.prefix(limit))
        }
        func day(_ key: Keys) -> String? {
            guard let raw = (try? values.decodeIfPresent(String.self, forKey: key)) ?? nil, CortexDay.epochDay(raw) != nil else {
                return nil
            }
            return raw
        }
        reviewDueOn = day(.reviewDueOn)
        prepId = text(.prepId, 64)
        prepTitle = text(.prepTitle, 80)
        examDate = day(.examDate)
        // Sayı JSON'da tam ya da ondalıklı gelebilir; ikisi de okunur.
        let rawStreak: Double = ((try? values.decodeIfPresent(Double.self, forKey: .streak)) ?? nil) ?? 0
        streak = rawStreak.isFinite ? max(0, min(9999, Int(rawStreak))) : 0
        lastActiveDay = day(.lastActiveDay)
        nextStepTitle = text(.nextStepTitle, 90)
        nextStepMeta = text(.nextStepMeta, 60)
        let dots: [Bool] = ((try? values.decodeIfPresent([Bool].self, forKey: .weekDots)) ?? nil) ?? []
        weekDots = (0..<7).map { $0 < dots.count ? dots[$0] : false }
        guard let start = day(.weekStart) else {
            throw DecodingError.dataCorruptedError(forKey: .weekStart, in: values, debugDescription: "weekStart")
        }
        weekStart = start
    }

    /// Yazılı veri; hiç yazılmadıysa ya da bozuksa nil (widget "Cortex Plus'ı aç" der).
    static func read() -> CortexWidgetPayload? {
        guard let data = UserDefaults(suiteName: CortexWidgetShared.appGroup)?.data(forKey: CortexWidgetShared.dataKey) else {
            return nil
        }
        return try? JSONDecoder().decode(CortexWidgetPayload.self, from: data)
    }
}

/// Gün hesabı: İstanbul takvim günü, "YYYY-MM-DD" (sunucunun ve Android'in hesabıyla aynı).
enum CortexDay {
    static let zone = TimeZone(identifier: "Europe/Istanbul") ?? .current

    static func today(_ now: Date = Date()) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = zone
        let parts = calendar.dateComponents([.year, .month, .day], from: now)
        return String(format: "%04d-%02d-%02d", parts.year ?? 1970, parts.month ?? 1, parts.day ?? 1)
    }

    /// Sonraki İstanbul gece yarısı: kalan gün ve seri o an yeniden çizilir.
    static func nextMidnight(after now: Date = Date()) -> Date {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = zone
        let start = calendar.startOfDay(for: now)
        return calendar.date(byAdding: .day, value: 1, to: start) ?? now.addingTimeInterval(86_400)
    }

    static func epochDay(_ ymd: String) -> Int? {
        let parts = ymd.split(separator: "-")
        guard ymd.count == 10, parts.count == 3, let y0 = Int(parts[0]), let m = Int(parts[1]), let d = Int(parts[2]),
              (1...12).contains(m), (1...31).contains(d) else { return nil }
        let y = m <= 2 ? y0 - 1 : y0
        let era = (y >= 0 ? y : y - 399) / 400
        let yoe = y - era * 400
        let doy = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1
        let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy
        return era * 146_097 + doe - 719_468
    }

    static func fromEpochDay(_ days: Int) -> String {
        let z = days + 719_468
        let era = (z >= 0 ? z : z - 146_096) / 146_097
        let doe = z - era * 146_097
        let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365
        let doy = doe - (365 * yoe + yoe / 4 - yoe / 100)
        let mp = (5 * doy + 2) / 153
        let d = doy - (153 * mp + 2) / 5 + 1
        let m = mp + (mp < 10 ? 3 : -9)
        let y = yoe + era * 400 + (m <= 2 ? 1 : 0)
        return String(format: "%04d-%02d-%02d", y, m, d)
    }

    /// Pazartesi = 0 … Pazar = 6 (1970-01-01 perşembeydi).
    static func mondayIndex(_ ymd: String) -> Int {
        let day = epochDay(ymd) ?? 0
        return ((day + 3) % 7 + 7) % 7
    }

    static func weekStart(_ ymd: String) -> String {
        return fromEpochDay((epochDay(ymd) ?? 0) - mondayIndex(ymd))
    }
}

/// Widget'ın bugünkü kararı (widget.ts → widgetView).
struct CortexWidgetState {
    let signedIn: Bool
    let prepTitle: String?
    let daysLeft: Int?
    let studiedToday: Bool
    let streak: Int
    let nextTitle: String
    let nextMeta: String
    let dots: [Bool]
    let todayIndex: Int
    let url: URL?

    init(payload: CortexWidgetPayload?, today: String) {
        let todayIndex = CortexDay.mondayIndex(today)
        self.todayIndex = todayIndex
        guard let payload = payload else {
            signedIn = false
            prepTitle = nil
            daysLeft = nil
            studiedToday = false
            streak = 0
            nextTitle = CortexWidgetCopy.openApp
            nextMeta = ""
            dots = Array(repeating: false, count: 7)
            url = URL(string: "app.cortexplus.mobile://ogretmen")
            return
        }
        signedIn = true
        prepTitle = payload.prepTitle
        let yesterday = CortexDay.fromEpochDay((CortexDay.epochDay(today) ?? 0) - 1)
        let studied = payload.lastActiveDay == today
        studiedToday = studied
        streak = (studied || payload.lastActiveDay == yesterday) ? payload.streak : 0
        if let exam = payload.examDate, let examDay = CortexDay.epochDay(exam), let todayDay = CortexDay.epochDay(today),
           examDay - todayDay >= 0 {
            daysLeft = examDay - todayDay
        } else {
            daysLeft = nil
        }
        let review = payload.prepId == nil && (payload.reviewDueOn.map { $0 <= today } ?? false)
        if review {
            nextTitle = "Tekrar zamanı"
            nextMeta = "Kartlarını aç"
        } else if let title = payload.nextStepTitle {
            nextTitle = title
            nextMeta = payload.nextStepMeta ?? ""
        } else if payload.prepId != nil {
            nextTitle = CortexWidgetCopy.pathDone
            nextMeta = CortexWidgetCopy.pathDoneMeta
        } else {
            nextTitle = CortexWidgetCopy.noPrepTitle
            nextMeta = CortexWidgetCopy.noPrepMeta
        }
        var week = CortexDay.weekStart(today) == payload.weekStart ? payload.weekDots : Array(repeating: false, count: 7)
        if studied { week[todayIndex] = true }
        dots = week
        // Dokununca o hazırlık (uygulamanın bağlantı yolu, appUrlPath aynı adresi okur).
        if review {
            url = URL(string: "app.cortexplus.mobile://tekrar")
        } else if let prep = payload.prepId {
            url = URL(string: "app.cortexplus.mobile://deneme-sinavlari/\(prep)")
        } else {
            url = URL(string: "app.cortexplus.mobile://ogretmen")
        }
    }

    var number: String {
        if let left = daysLeft { return left == 0 ? CortexWidgetCopy.examToday : String(left) }
        return String(streak)
    }

    var unit: String {
        daysLeft == 0 ? CortexWidgetCopy.examTodayUnit : CortexWidgetCopy.days
    }
}

// MARK: - Zaman çizelgesi

struct CortexEntry: TimelineEntry {
    let date: Date
    let payload: CortexWidgetPayload?
}

struct CortexProvider: TimelineProvider {
    func placeholder(in context: Context) -> CortexEntry {
        CortexEntry(date: Date(), payload: nil)
    }

    func getSnapshot(in context: Context, completion: @escaping (CortexEntry) -> Void) {
        completion(CortexEntry(date: Date(), payload: CortexWidgetPayload.read()))
    }

    /// Ağa çıkmaz: şimdi ve gece yarısı için iki giriş; sonra yeniden. Uygulama yeni veri yazınca hemen yenilenir.
    func getTimeline(in context: Context, completion: @escaping (Timeline<CortexEntry>) -> Void) {
        let now = Date()
        let payload = CortexWidgetPayload.read()
        let midnight = CortexDay.nextMidnight(after: now)
        let entries = [CortexEntry(date: now, payload: payload), CortexEntry(date: midnight, payload: payload)]
        completion(Timeline(entries: entries, policy: .after(midnight.addingTimeInterval(60))))
    }
}

// MARK: - Görünüm

private enum CortexColor {
    static let background = Color(red: 11 / 255, green: 11 / 255, blue: 14 / 255)
    static let label = Color(red: 142 / 255, green: 142 / 255, blue: 152 / 255)
    static let secondary = Color(red: 154 / 255, green: 154 / 255, blue: 164 / 255)
    static let amber = Color(red: 245 / 255, green: 158 / 255, blue: 11 / 255)
    static let flameOff = Color(red: 74 / 255, green: 74 / 255, blue: 82 / 255)
    static let dotOff = Color(red: 38 / 255, green: 38 / 255, blue: 44 / 255)
    static let divider = Color(red: 38 / 255, green: 38 / 255, blue: 44 / 255)
    /// Logonun kurdele renkleri (ilk açılış akışıyla aynı).
    static let ribbon = [
        Color(red: 1, green: 164 / 255, blue: 92 / 255),
        Color(red: 240 / 255, green: 80 / 255, blue: 138 / 255),
        Color(red: 139 / 255, green: 92 / 255, blue: 246 / 255),
        Color(red: 59 / 255, green: 130 / 255, blue: 246 / 255),
        Color(red: 34 / 255, green: 211 / 255, blue: 238 / 255),
    ]
}

private struct RibbonNumber: View {
    let text: String
    let size: CGFloat

    var body: some View {
        Text(text)
            .font(.system(size: size, weight: .heavy))
            .tracking(-0.5)
            .lineLimit(1)
            .minimumScaleFactor(0.5)
            .foregroundStyle(LinearGradient(colors: CortexColor.ribbon, startPoint: .leading, endPoint: .trailing))
    }
}

private struct MonoLabel: View {
    let text: String

    var body: some View {
        Text(text)
            .font(.system(size: 11, weight: .medium, design: .monospaced))
            .foregroundColor(CortexColor.label)
            .lineLimit(1)
    }
}

private struct FlameLine: View {
    let text: String
    let lit: Bool

    var body: some View {
        HStack(spacing: 4) {
            Image(systemName: "flame.fill")
                .font(.system(size: 11, weight: .semibold))
                .foregroundColor(lit ? CortexColor.amber : CortexColor.flameOff)
            Text(text)
                .font(.system(size: 12, weight: .medium))
                .foregroundColor(lit ? CortexColor.amber : CortexColor.secondary)
                .lineLimit(1)
        }
    }
}

private struct StartView: View {
    let signedIn: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Image("WidgetLogo")
                .resizable()
                .scaledToFit()
                .frame(height: 30)
                .accessibilityHidden(true)
            Spacer(minLength: 8)
            if signedIn {
                (Text(CortexWidgetCopy.startToday + " ") + Text(CortexWidgetCopy.startTodayEm).italic())
                    .font(.system(size: 22, weight: .bold))
                    .foregroundColor(.white)
                Text(CortexWidgetCopy.streakWaits)
                    .font(.system(size: 12))
                    .foregroundColor(CortexColor.secondary)
                    .lineLimit(1)
                    .padding(.top, 2)
            } else {
                Text(CortexWidgetCopy.openApp)
                    .font(.system(size: 20, weight: .bold))
                    .foregroundColor(.white)
                    .lineLimit(2)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

private struct SmallView: View {
    let state: CortexWidgetState

    var body: some View {
        if !state.signedIn || !state.studiedToday {
            // Bugün çalışılmadıysa: kurdele logo + "Bugün başla." + "Serin seni bekliyor".
            StartView(signedIn: state.signedIn)
        } else {
            VStack(alignment: .leading, spacing: 0) {
                MonoLabel(text: state.daysLeft != nil ? (state.prepTitle ?? CortexWidgetCopy.examLabel) : CortexWidgetCopy.streakLabel)
                Spacer(minLength: 4)
                HStack(alignment: .lastTextBaseline, spacing: 4) {
                    RibbonNumber(text: state.number, size: 44)
                    Text(state.unit)
                        .font(.system(size: 14))
                        .foregroundColor(CortexColor.secondary)
                        .lineLimit(1)
                }
                Spacer(minLength: 4)
                FlameLine(
                    text: state.daysLeft != nil && state.streak > 0
                        ? "\(state.streak) \(CortexWidgetCopy.streakSuffix)"
                        : CortexWidgetCopy.streakDone,
                    lit: true
                )
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        }
    }
}

private struct MediumView: View {
    let state: CortexWidgetState

    var body: some View {
        if !state.signedIn {
            HStack(spacing: 14) {
                Image("WidgetLogo")
                    .resizable()
                    .scaledToFit()
                    .frame(height: 40)
                    .accessibilityHidden(true)
                Text(CortexWidgetCopy.openApp)
                    .font(.system(size: 20, weight: .bold))
                    .foregroundColor(.white)
                    .lineLimit(2)
                Spacer(minLength: 0)
            }
        } else {
            HStack(spacing: 14) {
                VStack(alignment: .leading, spacing: 0) {
                    MonoLabel(text: state.daysLeft != nil ? CortexWidgetCopy.examLabel : CortexWidgetCopy.streakLabel)
                    Spacer(minLength: 4)
                    HStack(alignment: .lastTextBaseline, spacing: 4) {
                        RibbonNumber(text: state.number, size: 38)
                        Text(state.unit)
                            .font(.system(size: 13))
                            .foregroundColor(CortexColor.secondary)
                            .lineLimit(1)
                    }
                    Spacer(minLength: 4)
                    FlameLine(text: flameText, lit: state.studiedToday)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
                .layoutPriority(0)

                Rectangle()
                    .fill(CortexColor.divider)
                    .frame(width: 1)

                VStack(alignment: .leading, spacing: 0) {
                    MonoLabel(text: CortexWidgetCopy.nextLabel)
                    Text(state.nextTitle)
                        .font(.system(size: 17, weight: .bold))
                        .foregroundColor(.white)
                        .lineLimit(2)
                        .padding(.top, 4)
                    Text(state.nextMeta)
                        .font(.system(size: 12))
                        .foregroundColor(CortexColor.secondary)
                        .lineLimit(1)
                        .padding(.top, 2)
                    Spacer(minLength: 6)
                    HStack(spacing: 6) {
                        ForEach(0..<7, id: \.self) { index in
                            WeekDot(on: state.dots[index], today: index == state.todayIndex)
                        }
                    }
                    .accessibilityHidden(true)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
                .layoutPriority(1)
            }
        }
    }

    private var flameText: String {
        if state.daysLeft != nil {
            return state.streak > 0 ? "\(state.streak) \(CortexWidgetCopy.streakSuffix)" : CortexWidgetCopy.streakWaits
        }
        return state.studiedToday ? CortexWidgetCopy.streakDone : CortexWidgetCopy.streakWaits
    }
}

private struct WeekDot: View {
    let on: Bool
    let today: Bool

    var body: some View {
        if on {
            Circle()
                .fill(LinearGradient(colors: CortexColor.ribbon, startPoint: .leading, endPoint: .trailing))
                .frame(width: 10, height: 10)
        } else if today {
            Circle()
                .stroke(CortexColor.label, lineWidth: 1.5)
                .frame(width: 10, height: 10)
        } else {
            Circle()
                .fill(CortexColor.dotOff)
                .frame(width: 10, height: 10)
        }
    }
}

struct CortexWidgetEntryView: View {
    @Environment(\.widgetFamily) private var family
    let entry: CortexEntry

    var body: some View {
        let state = CortexWidgetState(payload: entry.payload, today: CortexDay.today(entry.date))
        Group {
            if family == .systemMedium {
                MediumView(state: state)
            } else {
                SmallView(state: state)
            }
        }
        .widgetURL(state.url)
        .cortexWidgetBackground()
    }
}

private extension View {
    /// iOS 17'de kap arka planı (yoksa sistem "containerBackground" uyarısı çizer); öncesinde dolgu + zemin.
    @ViewBuilder
    func cortexWidgetBackground() -> some View {
        if #available(iOSApplicationExtension 17.0, *) {
            containerBackground(for: .widget) { CortexColor.background }
        } else {
            padding(16).background(CortexColor.background)
        }
    }
}

// MARK: - Widget'lar

struct CortexSmallWidget: Widget {
    let kind = "CortexWidgetSmall"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: CortexProvider()) { entry in
            CortexWidgetEntryView(entry: entry)
        }
        .configurationDisplayName(CortexWidgetCopy.smallLabel)
        .description(CortexWidgetCopy.description)
        .supportedFamilies([.systemSmall])
    }
}

struct CortexMediumWidget: Widget {
    let kind = "CortexWidgetMedium"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: CortexProvider()) { entry in
            CortexWidgetEntryView(entry: entry)
        }
        .configurationDisplayName(CortexWidgetCopy.mediumLabel)
        .description(CortexWidgetCopy.description)
        .supportedFamilies([.systemMedium])
    }
}

@main
struct CortexWidgetBundle: WidgetBundle {
    var body: some Widget {
        CortexSmallWidget()
        CortexMediumWidget()
    }
}
