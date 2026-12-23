import XCTest

/// Run by mobile/e2e/ios.mjs, which starts the desktop app with an archive and passes its address and code.
@MainActor
final class PhoneFlows: XCTestCase {
    private var env: [String: String] { ProcessInfo.processInfo.environment }
    private let app = XCUIApplication()

    override func setUp() async throws {
        continueAfterFailure = false
    }

    private func picture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }

    private func wait(_ element: XCUIElement, _ seconds: TimeInterval = 15, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertTrue(element.waitForExistence(timeout: seconds), "\(element) görünmeli", file: file, line: line)
    }

    private var tiles: XCUIElementQuery { app.webViews.buttons.matching(NSPredicate(format: "label CONTAINS '@'")) }

    func test1_connectsWithTheCode() {
        app.launchArguments += ["-AppleLanguages", "(tr)", "-AppleLocale", "tr_TR"]
        app.launch()
        wait(app.staticTexts["Bilgisayarını bağla."])
        picture("1-connect")
        if app.buttons["Elle yaz"].exists { app.buttons["Elle yaz"].tap() }
        let address = app.textFields["address"]
        wait(address)
        address.tap()
        address.typeText(env["VAULTCLIP_ADDRESS"]!)
        let code = app.textFields["code"]
        code.tap()
        code.typeText("YANLIS22")
        app.buttons["connect"].tap()
        wait(app.staticTexts["problem"])
        XCTAssertTrue(app.staticTexts["problem"].label.contains("Kod tutmadı"))
        code.tap()
        code.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 8) + env["VAULTCLIP_CODE"]!)
        app.buttons["connect"].tap()
        wait(tiles.firstMatch)
        sleep(1)
        picture("2-archive")
    }

    func test2_remembersTheComputerAndPlays() {
        app.launch()
        wait(tiles.firstMatch)
        tiles.firstMatch.tap()
        let pause = app.webViews.buttons["Duraklat"]
        wait(pause)
        sleep(2)
        picture("3-feed")
        app.swipeUp(velocity: .fast)
        sleep(2)
        picture("4-next")
        app.webViews.buttons["Kapat"].firstMatch.tap()
        wait(tiles.firstMatch)
    }

    func test3_savesAVideoToPhotos() {
        let system = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        app.launch()
        wait(tiles.firstMatch)
        tiles.firstMatch.tap()
        let save = app.webViews.buttons["Telefona al"].firstMatch
        wait(save)
        save.tap()
        let allow = system.alerts.buttons.matching(NSPredicate(format: "label IN {'İzin Ver', 'Allow', 'Allow Adding Photos'}")).firstMatch
        if allow.waitForExistence(timeout: 6) { allow.tap() }
        wait(app.webViews.buttons["Telefonunda"].firstMatch, 20)
        picture("5-saved")
    }

    func test4_sendsALinkFromTheShareSheet() {
        let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
        safari.launch()
        safari.open(URL(string: env["VAULTCLIP_SHARE_PAGE"]!)!)
        let share = safari.webViews.buttons["Paylaş"]
        wait(share, 20)
        share.tap()
        let target = safari.descendants(matching: .any).matching(NSPredicate(format: "label == 'VaultClip' AND (elementType == %d OR elementType == %d)", XCUIElement.ElementType.cell.rawValue, XCUIElement.ElementType.button.rawValue)).firstMatch
        wait(target, 15)
        picture("6-sheet")
        target.tap()
        let result = safari.descendants(matching: .any)["result"].firstMatch
        wait(result, 15)
        let sent = NSPredicate(format: "label CONTAINS 'gönderildi' OR label CONTAINS 'Sent to'")
        expectation(for: sent, evaluatedWith: result)
        waitForExpectations(timeout: 12)
        picture("7-shared")
    }

    func test5_keepsLinksWhileTheComputerIsAway() {
        // The runner has switched the computer's phone access off for this one.
        app.launch()
        wait(app.staticTexts["Bilgisayarına ulaşılamıyor."], 30)
        picture("8-off")
        let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
        safari.launch()
        safari.open(URL(string: env["VAULTCLIP_SHARE_PAGE_LATER"]!)!)
        let share = safari.webViews.buttons["Paylaş"]
        wait(share, 20)
        share.tap()
        let target = safari.descendants(matching: .any).matching(NSPredicate(format: "label == 'VaultClip' AND (elementType == %d OR elementType == %d)", XCUIElement.ElementType.cell.rawValue, XCUIElement.ElementType.button.rawValue)).firstMatch
        wait(target, 15)
        target.tap()
        let result = safari.descendants(matching: .any)["result"].firstMatch
        wait(result, 15)
        expectation(for: NSPredicate(format: "label CONTAINS 'ulaşılamadı' OR label CONTAINS 'away'"), evaluatedWith: result)
        waitForExpectations(timeout: 15)
        picture("9-later")
    }

    func test6_deliversKeptLinksAndDisconnects() {
        app.launch()
        wait(tiles.firstMatch, 30)
        app.webViews.buttons["Gönder"].firstMatch.tap()
        wait(app.webViews.staticTexts.matching(NSPredicate(format: "label CONTAINS 'Arşivde'")).firstMatch, 20)
        sleep(1)
        picture("10-send")
        let leave = app.webViews.buttons["Bağlantıyı kesmek için basılı tut"]
        wait(leave)
        for _ in 0..<4 where !leave.isHittable { app.swipeUp() }
        leave.press(forDuration: 1.4)
        wait(app.staticTexts["Bilgisayarını bağla."])
    }
}
