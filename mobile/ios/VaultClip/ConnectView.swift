import AVFoundation
import SwiftUI
import VisionKit

struct ConnectView: View {
    let pair: (PairingCode) async throws -> Void

    private enum Phase { case idle, busy }

    @State private var scanning = false
    @State private var typing = false
    @State private var address = ""
    @State private var code = ""
    @State private var problem: LocalizedStringResource?
    @Environment(\.accessibilityReduceMotion) private var calm
    @State private var phase = Phase.idle
    @FocusState private var focus: Field?
    private enum Field { case address, code }

    private var canScan: Bool { DataScannerViewController.isSupported }
    private var typed: PairingCode? { PairingCode(address: address, code: code) }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                Mark(size: 72).padding(.bottom, 10)
                Text("Connect your computer.")
                    .font(Look.bold(32, relativeTo: .largeTitle))
                    .foregroundStyle(Look.ink)
                    .accessibilityAddTraits(.isHeader)
                Text("Open VaultClip on your computer and go to Phone. Both must be on the same Wi-Fi.")
                    .font(Look.text(17))
                    .foregroundStyle(Look.quiet)
                    .padding(.bottom, 12)
                if canScan {
                    Button(action: scan) {
                        Face(phase == .busy && !typing ? "Connecting" : "Scan the code", icon: "qrcode.viewfinder", busy: phase == .busy && !typing)
                    }
                    .buttonStyle(MainButton(on: true))
                    .disabled(phase == .busy)
                }
                if typing || !canScan {
                    fields
                } else {
                    Button("Type it instead") {
                        type()
                        focus = .address
                    }
                    .buttonStyle(QuietButton())
                }
                if let problem {
                    Text(problem)
                        .font(Look.text(16))
                        .foregroundStyle(Look.danger)
                        .accessibilityIdentifier("problem")
                }
            }
            .frame(maxWidth: 440, alignment: .leading)
            .padding(24)
            .padding(.top, 60)
            .frame(maxWidth: .infinity)
        }
        .scrollBounceBehavior(.basedOnSize)
        .scrollDismissesKeyboard(.interactively)
        .sheet(isPresented: $scanning) {
            ScannerSheet { found in
                scanning = false
                connect(found)
            }
        }
    }

    private var fields: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Address").font(Look.text(15)).foregroundStyle(Look.quiet)
            TextField("192.168.1.4:47830", text: $address)
                .keyboardType(.numbersAndPunctuation)
                .textContentType(.none)
                .focused($focus, equals: .address)
                .submitLabel(.next)
                .onSubmit { focus = .code }
                .modifier(Box())
                .accessibilityIdentifier("address")
            Text("Code").font(Look.text(15)).foregroundStyle(Look.quiet).padding(.top, 6)
            TextField("", text: $code)
                .textInputAutocapitalization(.characters)
                .focused($focus, equals: .code)
                .submitLabel(.go)
                .onSubmit { if let typed { connect(typed) } }
                .onChange(of: code) { code = String(code.uppercased().prefix(8)) }
                .modifier(Box())
                .accessibilityIdentifier("code")
            Button { if let typed { connect(typed) } } label: {
                Face(phase == .busy ? "Connecting" : "Connect", icon: nil, busy: phase == .busy)
            }
            .buttonStyle(MainButton(on: typed != nil))
            .disabled(typed == nil || phase == .busy)
            .padding(.top, 10)
            .accessibilityIdentifier("connect")
        }
        .autocorrectionDisabled()
        .transition(calm ? .opacity : .opacity.combined(with: .move(edge: .bottom)))
    }

    private func type() {
        withAnimation(calm ? nil : .spring(duration: 0.35)) { typing = true }
    }

    private func scan() {
        problem = nil
        Task {
            if await AVCaptureDevice.requestAccess(for: .video) {
                scanning = true
            } else {
                say("VaultClip can’t use the camera. Allow it in Settings, or type the code.")
                type()
            }
        }
    }

    private func say(_ words: LocalizedStringResource) {
        problem = words
        AccessibilityNotification.Announcement(String(localized: words)).post()
    }

    private func connect(_ found: PairingCode) {
        focus = nil
        problem = nil
        phase = .busy
        Task {
            do {
                try await pair(found)
            } catch ComputerError.wrongCode {
                say("That code didn’t match. Check the one on your computer.")
            } catch ComputerError.expired {
                say("This code has expired. Get a new one on your computer.")
            } catch ComputerError.slowDown {
                say("Too many tries. Wait a minute.")
            } catch {
                say("Your computer didn’t answer. Check that both are on the same Wi-Fi and that VaultClip may use your local network in Settings.")
            }
            phase = .idle
        }
    }
}

struct OffView: View {
    let retry: () -> Void
    let forget: () -> Void
    @State private var asking = false

    var body: some View {
        // Centred, and scrolls when large type or a phone on its side leaves too little room.
        GeometryReader { space in
            ScrollView {
                words.frame(maxWidth: .infinity, minHeight: space.size.height)
            }
            .scrollBounceBehavior(.basedOnSize)
        }
    }

    private var words: some View {
        VStack(alignment: .leading, spacing: 14) {
            Mark(size: 72).padding(.bottom, 10)
            Text("Your computer can’t be reached.")
                .font(Look.bold(32, relativeTo: .largeTitle))
                .foregroundStyle(Look.ink)
                .accessibilityAddTraits(.isHeader)
            Text("The computer must be awake, VaultClip running, and both on the same Wi-Fi.")
                .font(Look.text(17))
                .foregroundStyle(Look.quiet)
                .padding(.bottom, 12)
            Button(action: retry) { Face("Try again", icon: nil, busy: false) }
                .buttonStyle(MainButton(on: true))
            Button("Connect another computer") { asking = true }
                .buttonStyle(QuietButton())
                .confirmationDialog("Forget this computer? You can scan its code again later.", isPresented: $asking, titleVisibility: .visible) {
                    Button("Forget it", role: .destructive, action: forget)
                }
        }
        .frame(maxWidth: 440, alignment: .leading)
        .padding(24)
    }
}

/// A button's text that gives way to its own progress.
struct Face: View {
    let title: LocalizedStringKey
    let icon: String?
    let busy: Bool

    init(_ title: LocalizedStringKey, icon: String?, busy: Bool) {
        self.title = title
        self.icon = icon
        self.busy = busy
    }

    var body: some View {
        HStack(spacing: 9) {
            if busy { ProgressView().tint(Look.onAccent) } else if let icon { Image(systemName: icon) }
            Text(title)
        }
        .animation(.easeOut(duration: 0.2), value: busy)
    }
}

struct QuietButton: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(Look.bold(17))
            .frame(maxWidth: .infinity, minHeight: 48)
            .foregroundStyle(Look.accent)
            .opacity(configuration.isPressed ? 0.6 : 1)
            .contentShape(.rect)
    }
}

private struct Box: ViewModifier {
    func body(content: Content) -> some View {
        content
            .font(Look.bold(20))
            .foregroundStyle(Look.ink)
            .padding(.horizontal, 16)
            .frame(minHeight: 56)
            .background(Look.surface, in: .rect(cornerRadius: 14))
            .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(Look.ink.opacity(0.14), lineWidth: 1.5))
    }
}
