import SwiftUI
import VisionKit

struct ScannerSheet: View {
    let found: (PairingCode) -> Void
    @State private var problem: LocalizedStringKey?
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        ZStack(alignment: .bottom) {
            Scanner(found: found, other: { problem = "That isn’t VaultClip’s code. It’s on your computer, under Phone." }, failed: { problem = "VaultClip can’t use the camera. Allow it in Settings, or type the code." })
                .ignoresSafeArea()
            Text(problem ?? "Point it at the code on your computer’s screen.")
                .font(Look.bold(17))
                .foregroundStyle(.white)
                .multilineTextAlignment(.center)
                .padding(18)
                .frame(maxWidth: .infinity)
                .background(.black.opacity(0.6), in: .rect(cornerRadius: 18))
                .padding(16)
        }
        .background(.black)
        .overlay(alignment: .topLeading) {
            Button { dismiss() } label: {
                Image(systemName: "xmark").font(.system(size: 17, weight: .semibold)).frame(width: 44, height: 44)
            }
            .foregroundStyle(.white)
            .background(.black.opacity(0.5), in: .circle)
            .padding(14)
            .accessibilityLabel("Close")
        }
    }
}

private struct Scanner: UIViewControllerRepresentable {
    let found: (PairingCode) -> Void
    let other: () -> Void
    let failed: () -> Void

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    func makeUIViewController(context: Context) -> DataScannerViewController {
        let scanner = DataScannerViewController(recognizedDataTypes: [.barcode(symbologies: [.qr])], isHighlightingEnabled: true)
        scanner.delegate = context.coordinator
        return scanner
    }

    func updateUIViewController(_ scanner: DataScannerViewController, context: Context) {
        guard !context.coordinator.started else { return }
        context.coordinator.started = true
        do {
            try scanner.startScanning()
        } catch {
            Task { failed() }
        }
    }

    @MainActor final class Coordinator: NSObject, DataScannerViewControllerDelegate {
        let parent: Scanner
        var started = false
        private var done = false

        init(_ parent: Scanner) { self.parent = parent }

        func dataScanner(_ scanner: DataScannerViewController, didAdd added: [RecognizedItem], allItems: [RecognizedItem]) {
            guard !done else { return }
            for case .barcode(let barcode) in added {
                guard let text = barcode.payloadStringValue else { continue }
                if let code = PairingCode(scanned: text) {
                    done = true
                    scanner.stopScanning()
                    UINotificationFeedbackGenerator().notificationOccurred(.success)
                    parent.found(code)
                    return
                }
                parent.other()
            }
        }

        func dataScanner(_ scanner: DataScannerViewController, becameUnavailableWithError error: DataScannerViewController.ScanningUnavailable) {
            parent.failed()
        }
    }
}
