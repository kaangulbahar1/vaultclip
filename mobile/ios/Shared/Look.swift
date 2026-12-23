import SwiftUI

/// The colours and type of the desktop app (app/src/styles/base.css).
enum Look {
    static let background = dynamic(0xF7F8F6, 0x121614)
    static let surface = dynamic(0xFFFFFF, 0x1B201D)
    static let sunk = dynamic(0xEEF1ED, 0x1E2421)
    static let ink = dynamic(0x14201B, 0xEEF1EC)
    static let quiet = dynamic(0x48554E, 0xB0BAB3)
    static let accent = dynamic(0x17493A, 0xE3A93C)
    static let onAccent = dynamic(0xFFFFFF, 0x1A1405)
    static let danger = dynamic(0xB3261E, 0xFF9187)
    static let markV = dynamic(0x17493A, 0xF6F3EA)
    static let markClip = dynamic(0xC98A1B, 0xE3A93C)

    private static func dynamic(_ light: Int, _ dark: Int) -> Color {
        Color(UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: dark) : UIColor(hex: light) })
    }

    static func text(_ size: CGFloat, relativeTo style: Font.TextStyle = .body) -> Font { .custom("SchibstedGrotesk-Regular", size: size, relativeTo: style) }
    static func bold(_ size: CGFloat, relativeTo style: Font.TextStyle = .body) -> Font { .custom("SchibstedGrotesk-SemiBold", size: size, relativeTo: style) }
}

extension UIColor {
    convenience init(hex: Int) {
        self.init(red: CGFloat(hex >> 16 & 0xFF) / 255, green: CGFloat(hex >> 8 & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
    }
}

struct MainButton: ButtonStyle {
    let on: Bool
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(Look.bold(17))
            .frame(maxWidth: .infinity, minHeight: 54)
            .foregroundStyle(on ? Look.onAccent : Look.quiet)
            .background(on ? Look.accent : Look.sunk, in: .rect(cornerRadius: 14))
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(.spring(duration: 0.25, bounce: 0.4), value: configuration.isPressed)
    }
}

/// The V and the clip that falls into it, on the same 92 × 80 grid as app/src/ui/Mark.tsx.
struct Mark: View {
    var size: CGFloat = 64
    @State private var landed = false
    @Environment(\.accessibilityReduceMotion) private var calm

    var body: some View {
        let unit = size / 92
        ZStack {
            shape([(10.4, 17.5), (22.08, 17.5), (50, 64.41), (77.92, 17.5), (89.6, 17.5), (50, 84.03)], width: 5, color: Look.markV)
            shape([(36.28, 18), (63.72, 18), (50, 41.05)], width: 6, color: Look.markClip)
                .offset(y: landed || calm ? 0 : -26 * unit)
                .opacity(landed || calm ? 1 : 0)
        }
        .frame(width: size, height: size * 80 / 92)
        .onAppear { withAnimation(.spring(duration: 0.5, bounce: 0.35).delay(0.1)) { landed = true } }
        .accessibilityHidden(true)
    }

    private func shape(_ points: [(CGFloat, CGFloat)], width: CGFloat, color: Color) -> some View {
        let unit = size / 92
        let path = Path { p in
            p.addLines(points.map { CGPoint(x: ($0.0 - 4) * unit, y: ($0.1 - 12) * unit) })
            p.closeSubpath()
        }
        return path.fill(color).overlay(path.stroke(color, style: StrokeStyle(lineWidth: width * unit, lineJoin: .round))).compositingGroup()
    }
}
