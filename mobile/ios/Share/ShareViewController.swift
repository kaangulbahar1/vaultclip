import SwiftUI
import UniformTypeIdentifiers

/// The share sheet's VaultClip: takes the link, sends it to the computer, says how it went, closes.
/// iOS shows it as a page over the other app, so it fills that page.
final class ShareViewController: UIViewController {
    override func viewDidLoad() {
        super.viewDidLoad()
        let card = UIHostingController(rootView: ShareCard(link: { [weak self] in await self?.sharedText() }, close: { [weak self] in self?.extensionContext?.completeRequest(returningItems: nil) }))
        addChild(card)
        card.view.frame = view.bounds
        card.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(card.view)
        card.didMove(toParent: self)
    }

    /// A link if the app shares one, else its text: the computer finds the link in it.
    private func sharedText() async -> String? {
        let providers = (extensionContext?.inputItems as? [NSExtensionItem] ?? []).flatMap { $0.attachments ?? [] }
        for provider in providers where provider.hasItemConformingToTypeIdentifier(UTType.url.identifier) {
            if let url = try? await provider.loadItem(forTypeIdentifier: UTType.url.identifier) as? URL, !url.isFileURL { return url.absoluteString }
        }
        for provider in providers where provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) {
            if let text = try? await provider.loadItem(forTypeIdentifier: UTType.plainText.identifier) as? String { return text }
        }
        return nil
    }
}

private struct ShareCard: View {
    let link: () async -> String?
    let close: () -> Void

    private enum Phase: Equatable {
        case sending, sent, later, notConnected, failed(String)
    }

    @State private var phase = Phase.sending

    var body: some View {
        VStack(spacing: 20) {
            icon.frame(height: 84)
            VStack(spacing: 8) {
                Text(title).font(Look.bold(24, relativeTo: .title2)).foregroundStyle(Look.ink)
                if let detail { Text(detail).font(Look.text(17)).foregroundStyle(Look.quiet) }
            }
            .multilineTextAlignment(.center)
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("result")
        }
        .frame(maxWidth: 360)
        .padding(.horizontal, 28)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .safeAreaInset(edge: .bottom) {
            Button("Close", action: close)
                .buttonStyle(MainButton(on: phase != .sending))
                .frame(maxWidth: 360)
                .padding(.horizontal, 28)
                .padding(.bottom, 20)
        }
        .background(Look.background.ignoresSafeArea())
        .animation(.easeOut(duration: 0.2), value: phase)
        .task {
            phase = await send()
            AccessibilityNotification.Announcement([String(localized: title), detail].compactMap { $0 }.joined(separator: ". ")).post()
            if phase == .sent {
                UINotificationFeedbackGenerator().notificationOccurred(.success)
                try? await Task.sleep(for: .seconds(UIAccessibility.isVoiceOverRunning ? 4 : 2))
                close()
            }
        }
    }

    @ViewBuilder private var icon: some View {
        switch phase {
        case .sending: ProgressView().controlSize(.large).tint(Look.accent)
        case .sent: Mark(size: 88)
        case .later: Image(systemName: "clock").font(.system(size: 52, weight: .light)).foregroundStyle(Look.accent)
        case .notConnected, .failed: Image(systemName: "exclamationmark.triangle").font(.system(size: 50, weight: .light)).foregroundStyle(Look.danger)
        }
    }

    private var title: LocalizedStringResource {
        switch phase {
        case .sending: "Sending to your computer"
        case .sent: "Sent to your computer"
        case .later: "Your computer is away"
        case .notConnected: "No computer connected"
        case .failed: "This couldn’t be sent"
        }
    }

    private var detail: String? {
        switch phase {
        case .sending, .sent: nil
        case .later: String(localized: "The link is kept. It goes out when you open VaultClip near your computer.")
        case .notConnected: String(localized: "Open VaultClip once and scan the code on your computer.")
        case .failed(let words): words.isEmpty ? String(localized: "There’s no video link in it.") : words
        }
    }

    private func send() async -> Phase {
        // The computer reads as much of a shared text; links come early in it.
        guard let text = await link().map({ String($0.prefix(4000)) }) else { return .failed("") }
        guard let computer = ComputerStore.load() else { return .notConnected }
        // Kept first: closing the sheet early ends this extension, and the link must not end with it.
        Outbox.keep(text)
        do {
            let found = try await ComputerClient.find(computer)
            try await ComputerClient.send(text, to: found.host, token: computer.token)
            Outbox.remove(text)
            return .sent
        } catch ComputerError.said(let words) {
            Outbox.remove(text)
            return .failed(words)
        } catch ComputerError.notPaired {
            return .notConnected
        } catch {
            return .later
        }
    }
}
