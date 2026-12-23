import AVFAudio
import SwiftUI

@main
struct VaultClipApp: App {
    @State private var model = Model()
    @Environment(\.scenePhase) private var phase

    init() {
        // A video someone opens on purpose has sound, also with the ring switch off.
        try? AVAudioSession.sharedInstance().setCategory(.playback)
    }

    var body: some Scene {
        WindowGroup {
            Root(model: model)
                .onChange(of: phase) { _, now in
                    if now == .active { model.returned() }
                }
        }
    }
}

@MainActor @Observable
final class Model {
    enum Screen: Equatable {
        case looking
        case connect
        case off
        case archive(host: String, token: String)
    }

    private(set) var screen: Screen = .looking
    private var search: Task<Void, Never>?

    init() {
        look()
    }

    func look() {
        search?.cancel()
        guard let computer = ComputerStore.load() else {
            screen = .connect
            return
        }
        if screen == .connect { screen = .looking }
        search = Task {
            do {
                let found = try await ComputerClient.find(computer)
                guard !Task.isCancelled else { return }
                if found.computer != computer { ComputerStore.save(found.computer) }
                screen = .archive(host: found.host, token: computer.token)
                await Self.emptyOutbox(host: found.host, token: computer.token)
            } catch ComputerError.notPaired {
                // Said by whoever is at the address now, so the computer is kept: at home it may answer again.
                if !Task.isCancelled { screen = .connect }
            } catch {
                if !Task.isCancelled { screen = .off }
            }
        }
    }

    func pair(_ code: PairingCode) async throws {
        let name = UIDevice.current.name
        let started = ContinuousClock.now
        do {
            ComputerStore.save(try await ComputerClient.pair(code, name: name))
        } catch ComputerError.unreachable where started.duration(to: .now) < .seconds(4) {
            // The first time, iOS asks for the local network and fails the request behind the question.
            try await Task.sleep(for: .seconds(1))
            for _ in 0..<120 where UIApplication.shared.applicationState != .active { try await Task.sleep(for: .seconds(0.5)) }
            ComputerStore.save(try await ComputerClient.pair(code, name: name))
        }
        look()
    }

    /// The archive lost its computer: it may have a new address by now.
    func lost() {
        screen = .looking
        look()
    }

    func forget() {
        search?.cancel()
        ComputerStore.clear()
        screen = .connect
    }

    /// Back from the background: try again when nothing was found, and send what was shared meanwhile.
    func returned() {
        if screen == .off { look() }
        if case .archive(let host, let token) = screen {
            Task { await Self.emptyOutbox(host: host, token: token) }
        }
    }

    private static func emptyOutbox(host: String, token: String) async {
        for link in Outbox.links {
            do {
                try await ComputerClient.send(link, to: host, token: token)
            } catch ComputerError.said {
                // The computer looked at it and said no; asking again changes nothing.
            } catch {
                return
            }
            Outbox.remove(link)
        }
    }
}

struct Root: View {
    let model: Model

    var body: some View {
        ZStack {
            Look.background.ignoresSafeArea()
            switch model.screen {
            case .looking:
                Mark(size: 72)
            case .connect:
                ConnectView(pair: model.pair)
            case .off:
                OffView(retry: model.look, forget: model.forget)
            case .archive(let host, let token):
                ArchiveView(host: host, token: token, onOff: model.lost, onLeft: model.forget)
                    .id(host)
                    .ignoresSafeArea()
            }
        }
        .animation(.easeOut(duration: 0.25), value: model.screen)
    }
}
