import UIKit
import WebKit

// Early simulator-only foundation. Retailer product capture and order handoff are
// intentionally unavailable until each store and the cross-origin boundary are tested.
@main
final class KintoAppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        let window = UIWindow(frame: UIScreen.main.bounds)
#if !KINTO_DISTRIBUTION_CANDIDATE
        if ProcessInfo.processInfo.arguments.contains("--isolation-test") {
            window.rootViewController = IsolationTestController()
        } else if ProcessInfo.processInfo.arguments.contains("--invoice-test") {
            window.rootViewController = UINavigationController(rootViewController: BrowserController(mode: .invoiceFixture))
        } else if ProcessInfo.processInfo.arguments.contains("--reader-test") {
            window.rootViewController = ReaderTestController()
        } else {
            let accountNavigation = UINavigationController(rootViewController: BrowserController(mode: .account))
            accountNavigation.setNavigationBarHidden(true, animated: false)
            window.rootViewController = accountNavigation
        }
#else
        let accountNavigation = UINavigationController(rootViewController: BrowserController(mode: .account))
        accountNavigation.setNavigationBarHidden(true, animated: false)
        window.rootViewController = accountNavigation
#endif
        window.makeKeyAndVisible()
        self.window = window
        return true
    }
}

final class BrowserController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    enum Mode { case account, retailer(URL), invoiceFixture }
    private let mode: Mode
    private var browser: WKWebView!
    private var store: WKWebsiteDataStore?
#if !KINTO_DISTRIBUTION_CANDIDATE
    private var invoiceTestState = "initial"
#endif
    private var productReview: ProductReviewService?
    private var preparedDraft: WorldOrderHandoff.Draft?
    private var supportTapAt: TimeInterval = 0
    private var supportTapPage: String?
    private let supportWorld = WKContentWorld.world(name: "KINTO.SupportGesture")
#if !KINTO_DISTRIBUTION_CANDIDATE
    private var onDraftReady: ((WorldOrderHandoff.Draft) -> Void)?
#endif
    init(mode: Mode) { self.mode = mode; super.init(nibName: nil, bundle: nil) }
    required init?(coder: NSCoder) { fatalError("init(coder:) is unsupported") }

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "KINTO — نسخة أولية"
        view.backgroundColor = .systemBackground
        let config = WKWebViewConfiguration()
        switch mode {
        case .account, .invoiceFixture:
            config.websiteDataStore = .default()
            config.preferences.javaScriptCanOpenWindowsAutomatically = true
            if case .account = mode {
                let script = """
                (() => {
                  document.addEventListener('click', e => {
                    if (!e.isTrusted || !e.target || typeof e.target.closest !== 'function') return;
                    if (!e.target.closest('#kinto-support-v1-panel .kinto-support-choice')) return;
                    window.webkit.messageHandlers.kintoSupportTap.postMessage('support-tap');
                  }, true);
                })();
                """
                config.userContentController.add(self, contentWorld: supportWorld, name: "kintoSupportTap")
                config.userContentController.addUserScript(WKUserScript(source: script,
                    injectionTime: .atDocumentStart, forMainFrameOnly: true, in: supportWorld))
            }
        case .retailer:
            let isolated = WKWebsiteDataStore.nonPersistent()
            store = isolated
            config.websiteDataStore = isolated
        }
        browser = WKWebView(frame: .zero, configuration: config)
        browser.navigationDelegate = self
        browser.uiDelegate = self
        browser.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(browser)
        NSLayoutConstraint.activate([
            browser.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            browser.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor),
            browser.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            browser.trailingAnchor.constraint(equalTo: view.trailingAnchor)
        ])
        switch mode {
        case .account:
            guard let home = URL(string: "https://shopkinto.com/") else { return }
            browser.load(URLRequest(url: home))
        case .invoiceFixture:
#if !KINTO_DISTRIBUTION_CANDIDATE
            let html = "<html><body>INVOICE FIXTURE</body></html>"
            browser.loadHTMLString(html, baseURL: URL(string: "https://shopkinto.com/__invoice_fixture"))
#else
            break
#endif
        case .retailer(let url):
            navigationItem.leftBarButtonItems = [
                UIBarButtonItem(title: "KINTO", style: .plain, target: self, action: #selector(close)),
                UIBarButtonItem(title: "السابق", style: .plain, target: self, action: #selector(goBackInRetailer))
            ]
            navigationItem.rightBarButtonItem = UIBarButtonItem(title: "مراجعة المنتج", style: .plain, target: self, action: #selector(reviewProduct))
            browser.load(URLRequest(url: url))
        }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard case .account = mode, message.name == "kintoSupportTap",
              message.webView === browser, message.frameInfo.isMainFrame,
              message.world == supportWorld, message.body as? String == "support-tap",
              message.frameInfo.securityOrigin.protocol.lowercased() == "https",
              message.frameInfo.securityOrigin.host.lowercased() == "shopkinto.com",
              message.frameInfo.securityOrigin.port == 0 || message.frameInfo.securityOrigin.port == 443,
              let current = browser.url?.absoluteString,
              KintoURLPolicy.classify(current) == .account else { return }
        supportTapAt = ProcessInfo.processInfo.systemUptime
        supportTapPage = current
    }

    private func consumeSupportPopup(_ action: WKNavigationAction, url: URL) -> Bool {
        let origin = action.sourceFrame.securityOrigin
        guard case .account = mode,
              KintoURLPolicy.canOpenSupportPopup(scheme: origin.protocol, host: origin.host,
                  port: origin.port, mainFrame: action.sourceFrame.isMainFrame,
                  popup: action.targetFrame == nil, destination: url.absoluteString,
                  tapPage: supportTapPage, currentPage: browser.url?.absoluteString,
                  age: ProcessInfo.processInfo.systemUptime - supportTapAt) else { return false }
        supportTapAt = 0
        supportTapPage = nil
        return true
    }

    private func openRetailer(_ url: URL) {
        guard presentedViewController == nil else { return }
        let retailer = BrowserController(mode: .retailer(url))
#if !KINTO_DISTRIBUTION_CANDIDATE
        retailer.onDraftReady = { [weak self, weak retailer] draft in
            guard let self = self, let retailer = retailer else { return }
            self.transferExperimentalDraft(draft, from: retailer)
        }
#endif
        let panel = UINavigationController(rootViewController: retailer)
        present(panel, animated: true)
    }

    private func openExternal(_ url: URL) {
        guard presentedViewController == nil else { return }
        // The caller has already verified a user-activated link from the KINTO main frame.
        if KintoURLPolicy.isDirectWhatsApp(url.absoluteString) {
            UIApplication.shared.open(url, options: [:]) { [weak self] opened in
                guard !opened, let self = self else { return }
                let failure = UIAlertController(title: "تعذر فتح واتساب", message: "لا يوجد تطبيق متاح لفتح الرابط.", preferredStyle: .alert)
                failure.addAction(UIAlertAction(title: "حسنًا", style: .cancel))
                self.present(failure, animated: true)
            }
            return
        }
        let alert = UIAlertController(title: "فتح رابط خارج KINTO", message: "سيُفتح الرابط في التطبيق أو المتصفح المناسب.", preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "إلغاء", style: .cancel))
        alert.addAction(UIAlertAction(title: "فتح", style: .default) { [weak self] _ in
            UIApplication.shared.open(url, options: [:]) { [weak self] opened in
                guard !opened, let self = self else { return }
                let failure = UIAlertController(title: "تعذر فتح الرابط", message: "لا يوجد تطبيق متاح لفتح هذا الرابط.", preferredStyle: .alert)
                failure.addAction(UIAlertAction(title: "حسنًا", style: .cancel))
                self.present(failure, animated: true)
            }
        })
        present(alert, animated: true)
    }

    @objc private func close() { productReview = nil; dismiss(animated: true) }

    @objc private func goBackInRetailer() {
        guard case .retailer = mode, browser.canGoBack else { return }
        browser.goBack()
    }

    @objc private func reviewProduct() {
        guard productReview == nil else { return }
        preparedDraft = nil
        navigationItem.rightBarButtonItem?.isEnabled = false
        let task = ProductReviewService()
        productReview = task
        task.review(browser) { [weak self] result in
            guard let self = self else { return }
            self.productReview = nil
            self.navigationItem.rightBarButtonItem?.isEnabled = true
            switch result {
            case .failure:
                let alert = UIAlertController(title: "مراجعة المنتج", message: "تعذر التحقق من المنتج أو سعره. اختر منتجًا وخياراته وأعد المحاولة.", preferredStyle: .alert)
                alert.addAction(UIAlertAction(title: "حسنًا", style: .cancel))
                self.present(alert, animated: true)
            case .success(let quote):
                let details = quote.title + "\n" + quote.options + "\nسعر القطعة: " + quote.amount + " " + quote.currency + "\nالشحن يحدده الموظف بعد المراجعة.\nلا يُطلب المنتج إلا بعد الدفع وحسب توفره."
                let alert = UIAlertController(title: "تأكيد المنتج", message: details, preferredStyle: .alert)
                alert.addTextField { field in
                    field.placeholder = "الكمية"
                    field.text = "1"
                    field.keyboardType = .numberPad
                    field.accessibilityLabel = "الكمية"
                }
                alert.addAction(UIAlertAction(title: "إلغاء", style: .cancel))
                alert.addAction(UIAlertAction(title: "تأكيد الخيارات وتجهيز المسودة", style: .default) { [weak self, weak alert] _ in
                    guard let self = self, let raw = alert?.textFields?.first?.text,
                          let quantity = Int(raw), (1...99).contains(quantity) else {
                        self?.showDraftMessage("أدخل كمية صحيحة من 1 إلى 99.")
                        return
                    }
                    self.confirmCurrentProduct(quote, quantity: quantity)
                })
                self.present(alert, animated: true)
            }
        }
    }

    // The customer may leave the confirmation dialog open while a store or
    // KINTO pricing changes. Re-read both before preparing any draft.
    private func confirmCurrentProduct(_ expected: ReviewedQuote, quantity: Int) {
        guard productReview == nil else { return }
        navigationItem.rightBarButtonItem?.isEnabled = false
        let task = ProductReviewService()
        productReview = task
        task.review(browser) { [weak self] result in
            guard let self = self else { return }
            self.productReview = nil
            self.navigationItem.rightBarButtonItem?.isEnabled = true
            guard self.viewIfLoaded?.window != nil else { return }
            guard case .success(let current) = result, current == expected else {
                self.showDraftMessage("تغيّر المنتج أو خياراته أو سعره. راجعه مجدداً قبل التأكيد.")
                return
            }
            do {
                self.preparedDraft = try current.makeDraft(quantity: quantity, confirmed: true,
                    requestKey: UUID().uuidString, fixture: false)
#if !KINTO_DISTRIBUTION_CANDIDATE
                self.offerExperimentalHandoff(verifiedQuote: current)
#else
                self.showDraftMessage("تم تجهيز مسودة مؤقتة تُحذف عند إغلاق المتجر أو مراجعة منتج آخر. لم يُرسل الطلب؛ الإرسال غير متاح في هذه النسخة.")
#endif
            } catch {
                self.showDraftMessage("تعذر تجهيز المسودة. راجع المنتج وخياراته وأعد المحاولة.")
            }
        }
    }

#if !KINTO_DISTRIBUTION_CANDIDATE
    private func offerExperimentalHandoff(verifiedQuote: ReviewedQuote) {
        guard let draft = preparedDraft, onDraftReady != nil else {
            showDraftMessage("تعذر تجهيز الانتقال للمراجعة.")
            return
        }
        let alert = UIAlertController(title: "مراجعة الطلب في KINTO",
            message: "ستنتقل إلى حساب KINTO لإكمال البيانات والمراجعة. لم يُرسل الطلب بعد.", preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "إلغاء", style: .cancel))
        alert.addAction(UIAlertAction(title: "متابعة المراجعة", style: .default) { [weak self] _ in
            self?.revalidateBeforeHandoff(verifiedQuote, draft: draft)
        })
        present(alert, animated: true)
    }

    private func revalidateBeforeHandoff(_ expected: ReviewedQuote, draft: WorldOrderHandoff.Draft) {
        guard productReview == nil, preparedDraft == draft else { return }
        navigationItem.rightBarButtonItem?.isEnabled = false
        let task = ProductReviewService()
        productReview = task
        task.review(browser) { [weak self] result in
            guard let self = self else { return }
            self.productReview = nil
            self.navigationItem.rightBarButtonItem?.isEnabled = true
            guard self.viewIfLoaded?.window != nil else { return }
            guard self.preparedDraft == draft, case .success(let current) = result,
                  current == expected, let handoff = self.onDraftReady else {
                self.preparedDraft = nil
                self.showDraftMessage("تعذّر التحقق أو تغيّر المنتج أو سعره. راجعه مجدداً قبل إرسال الطلب.")
                return
            }
            handoff(draft)
        }
    }

    private func transferExperimentalDraft(_ draft: WorldOrderHandoff.Draft, from retailer: BrowserController) {
        guard case .account = mode, let url = try? WorldOrderHandoff.reviewURL(draft),
              let page = browser.url?.absoluteString, KintoURLPolicy.classify(page) == .account,
              !browser.isLoading else {
            retailer.showDraftMessage("تعذر فتح الحساب للمراجعة. تأكد من اتصال KINTO وأعد المحاولة.")
            return
        }
        // Do not replace a pending website draft or guess whether it was submitted.
        browser.evaluateJavaScript(WorldOrderHandoff.pendingDraftCheck) { [weak self, weak retailer] result, error in
            guard let self = self, let retailer = retailer else { return }
            guard error == nil, result as? Bool == true, !self.browser.isLoading,
                  self.browser.url?.absoluteString == page, retailer.viewIfLoaded?.window != nil else {
                retailer.showDraftMessage("توجد مسودة قيد المراجعة أو تعذر التحقق منها. افتح طلبات KINTO وراجعها قبل المحاولة مجدداً.")
                return
            }
            retailer.dismiss(animated: true) {
                self.browser.load(URLRequest(url: url))
            }
        }
    }
#endif

    private func showDraftMessage(_ message: String) {
        let alert = UIAlertController(title: "مسودة المنتج", message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "حسنًا", style: .cancel))
        present(alert, animated: true)
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url ?? (action.targetFrame == nil ? URL(string: "about:blank") : nil) else { decisionHandler(.cancel); return }
        // Child frames follow WebKit origin rules; no native script handler is installed.
        if let frame = action.targetFrame, !frame.isMainFrame { decisionHandler(.allow); return }
        let destination = KintoURLPolicy.classify(url.absoluteString)
        if action.targetFrame == nil {
            if consumeSupportPopup(action, url: url) {
                decisionHandler(.cancel)
                openExternal(url)
                return
            }
            // WKScriptMessage delivery and popup policy callbacks can arrive in
            // either order. Wait briefly only for a valid KINTO support popup;
            // the actual open still requires the single-use trusted tap token.
            if case .account = mode, action.navigationType != .linkActivated {
                let origin = action.sourceFrame.securityOrigin
                if KintoURLPolicy.mayAwaitSupportTap(scheme: origin.protocol, host: origin.host,
                        port: origin.port, mainFrame: action.sourceFrame.isMainFrame,
                        popup: true, destination: url.absoluteString) {
                    decisionHandler(.cancel)
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [weak self, weak webView] in
                        guard let self = self, let webView = webView, self.browser === webView,
                              self.viewIfLoaded?.window != nil,
                              self.consumeSupportPopup(action, url: url) else { return }
                        self.openExternal(url)
                    }
                    return
                }
            }
            switch mode {
            case .account, .invoiceFixture:
                let origin = action.sourceFrame.securityOrigin
#if !KINTO_DISTRIBUTION_CANDIDATE
                if case .invoiceFixture = mode { invoiceTestState = "action: " + origin.protocol + "://" + origin.host + ":" + String(origin.port) + " " + url.absoluteString }
#endif
                let trusted = action.sourceFrame.isMainFrame && origin.protocol.lowercased() == "https" &&
                    origin.host.lowercased() == "shopkinto.com" && (origin.port == 0 || origin.port == 443)
                let isBlank = url.absoluteString.isEmpty || url.absoluteString == "about:blank"
                if KintoURLPolicy.canOpenRetailer(scheme: origin.protocol, host: origin.host, port: origin.port,
                                                   mainFrame: action.sourceFrame.isMainFrame,
                                                   activated: action.navigationType == .linkActivated,
                                                   destination: url.absoluteString) {
                    decisionHandler(.cancel)
                    openRetailer(url)
                    return
                }
                if KintoURLPolicy.canOpenExternal(scheme: origin.protocol, host: origin.host, port: origin.port,
                                                  mainFrame: action.sourceFrame.isMainFrame,
                                                  activated: action.navigationType == .linkActivated,
                                                  destination: url.absoluteString) {
                    decisionHandler(.cancel)
                    openExternal(url)
                    return
                }
                if trusted && (isBlank || destination == .account) { decisionHandler(.allow); return }
            case .retailer:
                let origin = action.sourceFrame.securityOrigin
                let current = browser.url?.absoluteString ?? ""
                let permitted = KintoURLPolicy.canOpenRetailerPopup(
                    scheme: origin.protocol, host: origin.host, port: origin.port,
                    mainFrame: action.sourceFrame.isMainFrame,
                    activated: action.navigationType == .linkActivated,
                    method: action.request.httpMethod ?? "GET", currentPage: current,
                    destination: url.absoluteString)
                decisionHandler(.cancel)
                if permitted { browser.load(action.request) }
                return
            }
            decisionHandler(.cancel)
            return
        }
        switch mode {
        case .account, .invoiceFixture:
            switch destination {
            case .account:
                if action.targetFrame == nil { decisionHandler(.cancel); return }
                decisionHandler(.allow)
            case .retailer:
                decisionHandler(.cancel)
                let origin = action.sourceFrame.securityOrigin
                guard KintoURLPolicy.canOpenRetailer(scheme: origin.protocol, host: origin.host, port: origin.port,
                                                    mainFrame: action.sourceFrame.isMainFrame,
                                                    activated: action.navigationType == .linkActivated,
                                                    destination: url.absoluteString) else { return }
                openRetailer(url)
            case .blocked:
                decisionHandler(.cancel)
                let origin = action.sourceFrame.securityOrigin
                if KintoURLPolicy.canOpenExternal(scheme: origin.protocol, host: origin.host, port: origin.port,
                                                   mainFrame: action.sourceFrame.isMainFrame,
                                                   activated: action.navigationType == .linkActivated,
                                                   destination: url.absoluteString) { openExternal(url) }
            }
        case .retailer:
            if case .retailer = destination, action.targetFrame != nil {
                decisionHandler(.allow)
            } else { decisionHandler(.cancel) }
        }
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        switch mode {
        case .retailer: return nil
        case .account, .invoiceFixture: break
        }
        let origin = navigationAction.sourceFrame.securityOrigin
        if let url = navigationAction.request.url, consumeSupportPopup(navigationAction, url: url) {
            openExternal(url)
            return nil
        }
        if let url = navigationAction.request.url,
           KintoURLPolicy.canOpenRetailer(scheme: origin.protocol, host: origin.host, port: origin.port,
                                           mainFrame: navigationAction.sourceFrame.isMainFrame,
                                           activated: navigationAction.navigationType == .linkActivated,
                                           destination: url.absoluteString) {
            openRetailer(url)
            return nil
        }
        if let url = navigationAction.request.url,
           KintoURLPolicy.canOpenExternal(scheme: origin.protocol, host: origin.host, port: origin.port,
                                          mainFrame: navigationAction.sourceFrame.isMainFrame,
                                          activated: navigationAction.navigationType == .linkActivated,
                                          destination: url.absoluteString) {
            openExternal(url)
            return nil
        }
#if !KINTO_DISTRIBUTION_CANDIDATE
        if case .invoiceFixture = mode { invoiceTestState = "popup: " + origin.protocol + "://" + origin.host + ":" + String(origin.port) + " main=" + String(navigationAction.sourceFrame.isMainFrame) + " modal=" + String(presentedViewController != nil) + " url=" + (navigationAction.request.url?.absoluteString ?? "<nil>") }
#endif
        guard webView === browser, presentedViewController == nil, navigationAction.sourceFrame.isMainFrame,
              origin.protocol.lowercased() == "https", origin.host.lowercased() == "shopkinto.com",
              origin.port == 0 || origin.port == 443 else { return nil }
        let address = navigationAction.request.url?.absoluteString ?? "about:blank"
        guard address.isEmpty || address == "about:blank" || KintoURLPolicy.classify(address) == .account else { return nil }
        let document = InvoiceDocumentController(configuration: configuration)
        let nav = UINavigationController(rootViewController: document)
        present(nav, animated: true)
#if !KINTO_DISTRIBUTION_CANDIDATE
        if case .invoiceFixture = mode {
            DispatchQueue.main.asyncAfter(deadline: .now() + 3) {
                document.web.evaluateJavaScript("Boolean(document.body && document.body.innerText.includes('KINTO SYNTHETIC INVOICE') && document.getElementById('kinto-app-invoice-layout'))") { result, error in
                    self.recordInvoiceTest(error == nil && (result as? Bool) == true)
                }
            }
        }
#endif
        return document.web
    }

#if !KINTO_DISTRIBUTION_CANDIDATE
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if case .invoiceFixture = mode {
            invoiceTestState = "fixture loaded"
            DispatchQueue.main.asyncAfter(deadline: .now() + 15) { self.recordInvoiceTimeout() }
            webView.evaluateJavaScript("const p=window.open('', '_blank'); if(p){p.document.open();p.document.write('<html><head></head><body><div class=invoice><div class=invoice-head>KINTO SYNTHETIC INVOICE</div></div></body></html>');p.document.close();}")
        }
    }

    private func recordInvoiceTimeout() {
        let directory = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        let path = directory.appendingPathComponent("invoice-result.txt")
        if !FileManager.default.fileExists(atPath: path.path) {
            try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            try? ("FAIL: " + invoiceTestState).write(to: path, atomically: true, encoding: .utf8)
        }
    }

    private func recordInvoiceTest(_ ok: Bool) {
        let directory = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        try? (ok ? "PASS" : "FAIL: popup content").write(to: directory.appendingPathComponent("invoice-result.txt"), atomically: true, encoding: .utf8)
    }#endif

}
