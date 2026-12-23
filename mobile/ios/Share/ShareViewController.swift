import SwiftUI
import UniformTypeIdentifiers

/// The share sheet's VaultClip: takes the link, sends it to the computer, says how it went, closes.
final class ShareViewController: UIViewController {
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .clear
        let card = UIHostingController(rootView: ShareCard(link: sharedText, close: { [weak self] in self?.extensionContext?.completeRequest(returningItems: nil) }))
        card.view.backgroundColor = .clear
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
    @State private var shown = false
    @Environment(\.accessibilityReduceMotion) private var calm

    var body: some View {
        ZStack(alignment: .bottom) {
            Color.black.opacity(shown ? 0.28 : 0)
                .ignoresSafeArea()
                .onTapGesture(perform: finish)
                .accessibilityHidden(true)
            HStack(alignment: .center, spacing: 16) {
                icon.frame(width: 44, height: 44)
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).font(Look.bold(18)).foregroundStyle(Look.ink)
                    if let detail { Text(detail).font(Look.text(15)).foregroundStyle(Look.quiet).fixedSize(horizontal: false, vertical: true) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityElement(children: .combine)
                .accessibilityIdentifier("result")
                Button(action: finish) {
                    Image(systemName: "xmark").font(.system(size: 15, weight: .semibold)).frame(width: 44, height: 44)
                }
                .foregroundStyle(Look.quiet)
                .accessibilityLabel("Close")
            }
            .padding(.vertical, 18)
            .padding(.leading, 20)
            .padding(.trailing, 8)
            .frame(maxWidth: 480)
            .background(Look.background, in: .rect(cornerRadius: 24))
            .padding(12)
            .offset(y: shown || calm ? 0 : 220)
            .opacity(shown ? 1 : 0)
        }
        .animation(.spring(duration: 0.4, bounce: 0.2), value: shown)
        .animation(.easeOut(duration: 0.2), value: phase)
        .task {
            shown = true
            phase = await send()
            if phase == .sent {
                UINotificationFeedbackGenerator().notificationOccurred(.success)
                try? await Task.sleep(for: .seconds(1.4))
                finish()
            }
        }
    }

    @ViewBuilder private var icon: some View {
        switch phase {
        case .sending: ProgressView().tint(Look.accent)
        case .sent: Mark(size: 40)
        case .later: Image(systemName: "clock").font(.system(size: 25)).foregroundStyle(Look.accent)
        case .notConnected, .failed: Image(systemName: "exclamationmark.triangle").font(.system(size: 24)).foregroundStyle(Look.danger)
        }
    }

    private var title: LocalizedStringKey {
        switch phase {
        case .sending: "Sending to your computer"
        case .sent: "Sent to your computer"
        case .later: "Your computer is away"
        case .notConnected: "No computer connected"
        case .failed: "This couldn’t be sent"
        }
    }

    private var detail: LocalizedStringKey? {
        switch phase {
        case .sending, .sent: nil
        case .later: "The link is kept. It goes out when you open VaultClip near your computer."
        case .notConnected: "Open VaultClip once and scan the code on your computer."
        case .failed(let words): words.isEmpty ? "There’s no video link in it." : "\(words)"
        }
    }

    private func send() async -> Phase {
        guard let text = await link() else { return .failed("") }
        guard let computer = ComputerStore.load() else { return .notConnected }
        do {
            let found = try await ComputerClient.find(computer)
            try await ComputerClient.send(text, to: found.host, token: computer.token)
            return .sent
        } catch ComputerError.said(let words) {
            return .failed(words)
        } catch ComputerError.notPaired {
            return .notConnected
        } catch {
            if !Outbox.links.contains(text) { Outbox.links.append(text) }
            return .later
        }
    }

    private func finish() {
        shown = false
        Task {
            try? await Task.sleep(for: .milliseconds(calm ? 0 : 260))
            close()
        }
    }
}
