import Photos
import SwiftUI
import WebKit

/// The archive itself is the page the computer serves; this gives it the photo library and the way back
/// to a native screen when the computer is gone.
struct ArchiveView: UIViewRepresentable {
    let host: String
    let token: String
    let onOff: () -> Void
    let onLeft: () -> Void

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.userContentController.add(Weak(context.coordinator), name: "vaultclip")
        let view = WKWebView(frame: .zero, configuration: config)
        view.navigationDelegate = context.coordinator
        view.uiDelegate = context.coordinator
        view.allowsBackForwardNavigationGestures = true
        view.allowsLinkPreview = false
        view.isOpaque = false
        view.backgroundColor = UIColor(Look.background)
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.scrollView.bounces = false
        #if DEBUG
        view.isInspectable = true
        #endif
        context.coordinator.view = view
        context.coordinator.open()
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {}

    static func dismantleUIView(_ view: WKWebView, coordinator: Coordinator) {
        view.configuration.userContentController.removeScriptMessageHandler(forName: "vaultclip")
        view.stopLoading()
    }

    /// The content controller keeps its handler alive; this breaks the circle.
    private final class Weak: NSObject, WKScriptMessageHandler {
        weak var target: Coordinator?
        init(_ target: Coordinator) { self.target = target }
        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
            target?.received(message)
        }
    }

    @MainActor final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        private let parent: ArchiveView
        weak var view: WKWebView?

        init(_ parent: ArchiveView) { self.parent = parent }

        /// The page trades the token for its own cookie and takes it out of the address.
        func open() {
            view?.load(URLRequest(url: URL(string: "http://\(parent.host)/#t=\(parent.token)")!, timeoutInterval: 10))
        }

        private func isOurs(_ url: URL?) -> Bool {
            guard let url, url.scheme == "http", let name = url.host() else { return false }
            return parent.host == (url.port.map { "\(name):\($0)" } ?? name)
        }

        func received(_ message: WKScriptMessage) {
            guard message.frameInfo.isMainFrame, isOurs(message.frameInfo.request.url), let body = message.body as? [String: Any] else { return }
            switch body["type"] as? String {
            case "off":
                parent.onOff()
            case "left":
                WKWebsiteDataStore.default().removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast) {}
                parent.onLeft()
            case "save":
                guard let id = body["id"] as? String, id.wholeMatch(of: /[\w-]{1,80}/) != nil, let format = body["format"] as? String, format.wholeMatch(of: /[a-z0-9]{2,5}/) != nil else { return }
                Task {
                    let saved = await save(id: id, name: body["name"] as? String ?? "", format: format)
                    _ = try? await view?.evaluateJavaScript("window.vaultclipShell?.saved('\(id)', \(saved.map { "\($0)" } ?? "null"))")
                }
            default:
                break
            }
        }

        /// `nil`: the person closed the sheet without choosing a place.
        private func save(id: String, name: String, format: String) async -> Bool? {
            guard let file = try? await ComputerClient.download(id, name: name, ext: format, from: parent.host, token: parent.token) else { return false }
            if format != "mp3", await PHPhotoLibrary.requestAuthorization(for: .addOnly) == .authorized {
                let saved = await Self.addToPhotos(file, isImage: format == "gif")
                if saved {
                    try? FileManager.default.removeItem(at: file.deletingLastPathComponent())
                    return true
                }
            }
            // Sound, a format Photos doesn't take, or no permission: Files and everything else still work.
            return await offer(file)
        }

        nonisolated private static func addToPhotos(_ file: URL, isImage: Bool) async -> Bool {
            do {
                try await PHPhotoLibrary.shared().performChanges {
                    PHAssetCreationRequest.forAsset().addResource(with: isImage ? .photo : .video, fileURL: file, options: nil)
                }
                return true
            } catch {
                return false
            }
        }

        private func offer(_ file: URL) async -> Bool? {
            guard var top = view?.window?.rootViewController else { return false }
            while let next = top.presentedViewController { top = next }
            return await withCheckedContinuation { done in
                let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
                sheet.popoverPresentationController?.sourceView = view
                sheet.popoverPresentationController?.sourceRect = CGRect(x: view?.bounds.maxX ?? 0, y: view?.bounds.midY ?? 0, width: 1, height: 1)
                sheet.completionWithItemsHandler = { _, completed, _, error in
                    try? FileManager.default.removeItem(at: file.deletingLastPathComponent())
                    done.resume(returning: completed ? true : error == nil ? nil : false)
                }
                top.present(sheet, animated: true)
            }
        }

        // MARK: the page stays on the computer; everything else belongs to Safari

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
            if isOurs(action.request.url) { return .allow }
            openOutside(action.request.url)
            return .cancel
        }

        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            openOutside(action.request.url)
            return nil
        }

        private func openOutside(_ url: URL?) {
            guard let url, url.scheme == "https" || url.scheme == "http" else { return }
            UIApplication.shared.open(url)
        }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: any Error) {
            if (error as NSError).code != NSURLErrorCancelled { parent.onOff() }
        }

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            open()
        }
    }
}
