import UIKit
import WebKit

// Preview-only: validates untrusted reader output before any future handoff.
enum CapturedProduct {
    static func validate(_ text: String, expectedURL: String, currentURL: String, source: String) -> [String: Any]? {
        guard text.utf8.count <= 32768, expectedURL == currentURL,
              case .retailer(let actualSource) = KintoURLPolicy.classify(expectedURL),
              actualSource == source,
              let data = text.data(using: .utf8),
              let item = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              item["error"] == nil,
              item["pageUrl"] as? String == expectedURL,
              item["source"] as? String == source,
              item["currency"] as? String == "TRY",
              let title = item["title"] as? String, !title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, title.count <= 500,
              let price = item["price"] as? NSNumber, CFGetTypeID(price) != CFBooleanGetTypeID(),
              price.doubleValue.isFinite, price.doubleValue > 0,
              (item["warning"] as? String ?? "").isEmpty,
              (item["optionsPending"] as? Bool ?? false) == false
        else { return nil }
        guard let requirements = item["optionRequirements"] as? [String: Any],
              let options = item["observedOptions"] as? [String: Any] else { return nil }
        for key in ["size", "color"] where requirements[key] as? Bool == true {
            guard let value = options[key] as? String, !value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return nil }
        }
        return item
    }
}

#if !KINTO_DISTRIBUTION_CANDIDATE
// Simulator-only: Android fixtures and readers, no real retailer or server requests.
final class ReaderTestController: UIViewController, WKNavigationDelegate {
    struct Sample {
        let source: String, page: String, file: String, reader: String
    }
    private let samples: [Sample] = [
        Sample(source: "trendyol", page: "https://www.trendyol.com/fixture-p-123456", file: "fixture-product", reader: "product-reader"),
        Sample(source: "hepsiburada", page: "https://www.hepsiburada.com/kinto-fixture-p-HBCV0000TEST", file: "fixture-hepsiburada", reader: "hepsiburada-reader"),
        Sample(source: "zara", page: "https://www.zara.com/tr/tr/kinto-fixture-p00000001.html", file: "fixture-zara", reader: "zara-reader"),
        Sample(source: "madamecoco", page: "https://www.madamecoco.com/kinto-test-nt0000000001-101/", file: "fixture-madamecoco", reader: "madamecoco-reader"),
        Sample(source: "madparfum", page: "https://www.madparfum.com/urun/kinto-test/", file: "fixture-madparfum", reader: "madparfum-reader"),
        Sample(source: "mango", page: "https://shop.mango.com/tr/tr/p/kadin/test/00000001/99/00", file: "fixture-mango", reader: "mango-reader")
    ]
    private var index = 0
    private var pricingPhase = false
    private var browser: WKWebView!
    private var pricingWeb: WKWebView!
    private var orderWeb: WKWebView!
    private var reviewService: ProductReviewService?
    override func viewDidLoad() {
        super.viewDidLoad()
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        browser = WKWebView(frame: CGRect(x: 0, y: 0, width: 390, height: 844), configuration: config)
        view.addSubview(browser)
        browser.navigationDelegate = self
        loadFixture()
    }
    private func loadFixture() {
        let sample = samples[index]
        guard let path = Bundle.main.path(forResource: sample.file, ofType: "html"),
              let html = try? String(contentsOfFile: path, encoding: .utf8) else { finish("FAIL: missing " + sample.file); return }
        let csp = "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'\">"
        browser.loadHTMLString(csp + html, baseURL: URL(string: sample.page))
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if webView === orderWeb { testWebsiteOrder(webView); return }
        if pricingPhase && webView === pricingWeb { testPricing(webView); return }
        let sample = samples[index]
        guard let path = Bundle.main.path(forResource: sample.reader, ofType: "js"),
              let script = try? String(contentsOfFile: path, encoding: .utf8) else { finish("FAIL: missing reader " + sample.source); return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.3) { self.read(webView, sample: sample, script: script) }
    }
    private func read(_ webView: WKWebView, sample: Sample, script: String) {
        webView.evaluateJavaScript(script) { result, error in
            guard error == nil, let text = result as? String else { self.finish("FAIL: JavaScript " + sample.source); return }
            if sample.source == "mango" {
                guard CapturedProduct.validate(text, expectedURL: sample.page, currentURL: sample.page, source: sample.source) == nil else { self.finish("FAIL: missing mango size accepted"); return }
                // The Android reader records an actual selection only after its listener is installed.
                webView.evaluateJavaScript("document.getElementById('product.sizeSelector.available.22').click()") { _, clickError in
                    guard clickError == nil else { self.finish("FAIL: mango choice"); return }
                    webView.evaluateJavaScript(script) { second, secondError in
                        guard secondError == nil, let updated = second as? String else { self.finish("FAIL: mango reread"); return }
                        self.verify(updated, webView: webView, sample: sample)
                    }
                }
            } else { self.verify(text, webView: webView, sample: sample) }
        }
    }
    private func verify(_ text: String, webView: WKWebView, sample: Sample) {
        // Android's Zara flow asks the customer for an absent size; never guess one.
        if sample.source == "zara" {
            guard let data = text.data(using: .utf8),
                  let raw = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  raw["pageUrl"] as? String == sample.page,
                  (raw["price"] as? NSNumber)?.doubleValue == 1000,
                  let needs = raw["optionRequirements"] as? [String: Any], needs["size"] as? Bool == true,
                  let opts = raw["observedOptions"] as? [String: Any], opts["size"] as? String == "",
                  CapturedProduct.validate(text, expectedURL: sample.page, currentURL: webView.url?.absoluteString ?? "", source: sample.source) == nil
            else { finish("FAIL: Zara missing-size guard"); return }
            advance()
            return
        }
        guard let item = CapturedProduct.validate(text, expectedURL: sample.page, currentURL: webView.url?.absoluteString ?? "", source: sample.source),
              (item["price"] as? NSNumber)?.doubleValue == 1000,
              CapturedProduct.validate(text, expectedURL: sample.page, currentURL: sample.page + "?changed=1", source: sample.source) == nil,
              CapturedProduct.validate("{\"error\":\"NOT_PRODUCT\"}", expectedURL: sample.page, currentURL: sample.page, source: sample.source) == nil
        else { finish("FAIL: " + sample.source + " reader or validation: " + String(text.prefix(1200))); return }
        if sample.source == "trendyol" {
            guard let path = Bundle.main.path(forResource: "pricing-fixture", ofType: "json"),
                  let data = try? Data(contentsOf: URL(fileURLWithPath: path)) else { finish("FAIL: pricing fixture"); return }
            let service = ProductReviewService(pricingLoader: { completion in completion(data) })
            reviewService = service
            service.review(webView) { [weak self] result in
                guard let self = self else { return }
                self.reviewService = nil
                guard case .success(let quote) = result, quote.amount == "35750", quote.currency == "IQD",
                      quote.title.contains("KINTO TEST"), quote.productURL == sample.page,
                      quote.sourcePrice == "1000" else { self.finish("FAIL: product review integration"); return }
                // This is a fixture: it must never become a sendable order.
                let key = UUID().uuidString
                guard (try? quote.makeDraft(quantity: 1, confirmed: true, requestKey: key, fixture: true)) == nil,
                      (try? quote.makeDraft(quantity: 1, confirmed: false, requestKey: key, fixture: true)) == nil
                else { self.finish("FAIL: synthetic draft accepted"); return }
                // An overseas offer may be in EUR. Do not let it enter the
                // TRY-only order flow as though the number were Turkish lira.
                let changeCurrency = """
                (() => {
                  const node = document.querySelector('script[type="application/ld+json"]');
                  const product = JSON.parse(node.textContent);
                  product.offers.priceCurrency = 'EUR';
                  node.textContent = JSON.stringify(product);
                })()
                """
                guard let readerPath = Bundle.main.path(forResource: sample.reader, ofType: "js"),
                      let readerScript = try? String(contentsOfFile: readerPath, encoding: .utf8)
                else { self.finish("FAIL: currency reader"); return }
                webView.evaluateJavaScript(changeCurrency) { _, changeError in
                    guard changeError == nil else { self.finish("FAIL: currency fixture"); return }
                    webView.evaluateJavaScript(readerScript) { result, error in
                        guard error == nil, let foreignOffer = result as? String,
                              CapturedProduct.validate(foreignOffer, expectedURL: sample.page,
                                currentURL: webView.url?.absoluteString ?? "", source: sample.source) == nil
                        else { self.finish("FAIL: foreign currency accepted as TRY"); return }
                        self.advance()
                    }
                }
            }
            return
        }
        if sample.source == "hepsiburada" {
            guard let opts = item["observedOptions"] as? [String: Any], opts["size"] as? String == "L", opts["color"] as? String == "Haki" else { finish("FAIL: hepsi options"); return }
            var altered = item
            altered["observedOptions"] = ["size": "", "color": "Haki"]
            guard let d = try? JSONSerialization.data(withJSONObject: altered), let modified = String(data: d, encoding: .utf8),
                  CapturedProduct.validate(modified, expectedURL: sample.page, currentURL: sample.page, source: sample.source) == nil
            else { finish("FAIL: missing option accepted"); return }
        }
        advance()
    }
    private func advance() {
        index += 1
        if index == samples.count {
            pricingPhase = true
            let config = WKWebViewConfiguration()
            config.websiteDataStore = .nonPersistent()
            pricingWeb = WKWebView(frame: .zero, configuration: config)
            pricingWeb.navigationDelegate = self
            pricingWeb.loadHTMLString("<html><body>local pricing fixture</body></html>", baseURL: nil)
        } else { loadFixture() }
    }
    private func testPricing(_ webView: WKWebView) {
        guard let corePath = Bundle.main.path(forResource: "kinto-global-pricing-core-v1", ofType: "js"),
              let core = try? String(contentsOfFile: corePath, encoding: .utf8),
              let fixturePath = Bundle.main.path(forResource: "pricing-fixture", ofType: "json"),
              let fixture = try? String(contentsOfFile: fixturePath, encoding: .utf8),
              let parsed = try? JSONSerialization.jsonObject(with: Data(fixture.utf8)) as? [String: Any],
              parsed["schema_version"] as? Int == 1,
              parsed["enabled"] as? Bool == true,
              parsed["formula"] as? String == "usd_cross_markup_v1",
              parsed["shipping_included"] as? Bool == false
        else { finish("FAIL: synthetic pricing contract"); return }
        // The exact KINTO core runs in a local, separate WebKit view; no network.
        let script = core + """
        ;(() => {
          const c = \(fixture);
          const a = KintoGlobalPricingV1.estimate('1000', 'TRY', 1, c);
          const b = KintoGlobalPricingV1.estimate('0.01', 'TRY', 1, c);
          const usd = {...c, display_currency:'USD'};
          const d = KintoGlobalPricingV1.estimate('1', 'TRY', 1, usd);
          let rejected = false;
          try { KintoGlobalPricingV1.estimate('1000','TRY',1,{...c,enabled:false}); } catch(e) { rejected = true; }
          return a.amount === '35750' && a.currency === 'IQD' && a.shipping === null &&
                 b.amount === '1' && d.amount === '0.03' && rejected;
        })()
        """
        webView.evaluateJavaScript(script) { result, error in
            guard error == nil && (result as? Bool) == true else { self.finish("FAIL: synthetic pricing calculation"); return }
            self.startWebsiteOrderTest()
        }
    }
    // The real KINTO website scripts execute with fake session and fake RPCs.
    // CSP and a non-routable origin prevent all production requests.
    private func startWebsiteOrderTest() {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        orderWeb = WKWebView(frame: .zero, configuration: config)
        orderWeb.navigationDelegate = self
        let html = """
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'none'; script-src 'unsafe-inline'">
        <body><div id="policy"></div><button id="refresh"></button><div id="orders"></div>
        <div id="notice"></div><section id="draft" hidden><div id="draftSummary"></div>
        <input id="recipient"><input id="phone"><input id="address"><input id="accept" type="checkbox"><button id="submit"></button></section></body>
        """
        orderWeb.loadHTMLString(html, baseURL: URL(string: "https://kinto-order-test.invalid/dashboard.html"))
    }

    private func testWebsiteOrder(_ webView: WKWebView) {
        guard let corePath = Bundle.main.path(forResource: "kinto-world-core-v1", ofType: "js"),
              let core = try? String(contentsOfFile: corePath, encoding: .utf8),
              let workspacePath = Bundle.main.path(forResource: "kinto-world-workspace-v1", ofType: "js"),
              let workspace = try? String(contentsOfFile: workspacePath, encoding: .utf8) else {
            finish("FAIL: website order fixture missing"); return
        }
        let key = "12345678-1234-4234-8234-123456789abc"
        let draft = WorldOrderHandoff.Draft(url: "https://www.trendyol.com/fixture-p-123456",
            title: "Synthetic Product", image: "", price: "1000", size: "L", color: "Black",
            requestKey: key, quantity: 1, optionsConfirmed: true, fixture: false)
        guard let url = try? WorldOrderHandoff.reviewURL(draft),
              let fragment = URLComponents(url: url, resolvingAgainstBaseURL: false)?.fragment,
              fragment.hasPrefix("draft=") else { finish("FAIL: native draft URL"); return }
        let payload = String(fragment.dropFirst(6))
        guard let encoded = payload.data(using: .utf8)?.base64EncodedString() else {
            finish("FAIL: fixture encoding"); return
        }
        let setup = """
        window.KintoCustomerSessionV150={read:()=>({token:'synthetic-only'})};
        window.__requests=[]; window.__testResult='pending';
        window.fetch=async (url, options)=> {
          if(String(url).endsWith('/kinto_world_list_v1')) return {ok:true,json:async()=>[]};
          if(String(url).endsWith('/kinto_world_submit_v1')) {
            window.__requests.push(JSON.parse(options.body));
            if(window.__requests.length===1) return {ok:false,json:async()=>({message:'SIMULATED_OFFLINE'})};
            return {ok:true,json:async()=>({id:'synthetic-receipt',reference:'TEST-1'})};
          }
          throw Error('BLOCKED_NETWORK');
        };
        sessionStorage.setItem('kinto_world_pending_handoff_v1',atob('\(encoded)'));
        """
        webView.evaluateJavaScript(core + "\n" + setup + "\n" + workspace) { _, error in
            guard error == nil else { self.finish("FAIL: website scripts"); return }
            let exercise = """
            (() => {
              document.getElementById('recipient').value='Test User';
              document.getElementById('phone').value='123456789';
              document.getElementById('address').value='Synthetic address 123';
              document.getElementById('accept').checked=true;
              setTimeout(()=>document.getElementById('submit').click(),300);
              setTimeout(()=>document.getElementById('submit').click(),900);
              setTimeout(()=>{
                const a=window.__requests;
                window.__testResult = a.length===2 && a[0].p_request_key==='\(key)' &&
                  JSON.stringify(a[0])===JSON.stringify(a[1]) &&
                  sessionStorage.getItem('kinto_world_review_draft_v1')===null &&
                  document.getElementById('notice').textContent.includes('TEST-1') ? 'PASS' : 'FAIL';
              },1700);
            })()
            """
            webView.evaluateJavaScript(exercise) { _, error in
                guard error == nil else { self.finish("FAIL: exercise setup"); return }
                DispatchQueue.main.asyncAfter(deadline: .now() + 3) {
                    webView.evaluateJavaScript("window.__testResult") { value, error in
                        self.finish(error == nil && (value as? String) == "PASS" ? "PASS" : "FAIL: website order retry")
                    }
                }
            }
        }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { finish("FAIL: navigation") }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { finish("FAIL: provisional navigation") }
    private func finish(_ result: String) {
        let directory = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        try? result.write(to: directory.appendingPathComponent("reader-result.txt"), atomically: true, encoding: .utf8)
    }
}

#endif

#if !KINTO_DISTRIBUTION_CANDIDATE
// Read-only simulator diagnostic. No account, cart, purchase, or KINTO backend.
final class LiveRetailerProbeController: UIViewController, WKNavigationDelegate {
    private var browser: WKWebView!
    private var done = false
    override func viewDidLoad() {
        super.viewDidLoad()
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        browser = WKWebView(frame: CGRect(x: 0, y: 0, width: 390, height: 844), configuration: config)
        view.addSubview(browser)
        browser.navigationDelegate = self
        browser.load(URLRequest(url: URL(string: "https://www.trendyol.com/calvoro/yuksek-kaymaz-kaucuk-taban-fermuarli-ici-kurklu-su-gecirmez-kislik-kadin-bot-p-1194096430")!))
        DispatchQueue.main.asyncAfter(deadline: .now() + 50) { self.finish("TIMEOUT") }
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 10) {
            guard !self.done, let current = webView.url,
                  current.scheme == "https", let host = current.host,
                  host == "trendyol.com" || host.hasSuffix(".trendyol.com"),
                  let path = Bundle.main.path(forResource: "product-reader", ofType: "js"),
                  let reader = try? String(contentsOfFile: path, encoding: .utf8)
            else { self.finish("UNEXPECTED_DESTINATION"); return }
            let diagnostic = """
            (() => {
              const text = document.body?.innerText || '';
              return JSON.stringify({
                url: location.origin + location.pathname,
                language: document.documentElement.lang || '',
                hasTL: /(?:₺|\\bTL\\b|\\bTRY\\b)/i.test(text),
                hasUSD: /(?:\\$|\\bUSD\\b)/i.test(text),
                hasEUR: /(?:€|\\bEUR\\b)/i.test(text),
                title: (document.title || '').slice(0,120),
                countryPageText: location.pathname.includes('select-country') ? text.slice(0,1800) : '',
                turkeyLinks: location.pathname.includes('select-country') ? Array.from(document.querySelectorAll('a')).filter(a => /türkiye|turkey|türkei/i.test(a.textContent || '')).map(a => ({text: (a.textContent || '').trim().slice(0,80), href: a.href.split('?')[0]})).slice(0,5) : []
              });
            })()
            """
            webView.evaluateJavaScript(diagnostic) { value, error in
                guard error == nil, let info = value as? String else { self.finish("DIAGNOSTIC_ERROR"); return }
                webView.evaluateJavaScript(reader) { result, readerError in
                    guard readerError == nil, let raw = result as? String,
                          let data = raw.data(using: .utf8),
                          let item = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
                    else { self.finish(info + "\\nREADER_ERROR"); return }
                    let summary: [String: Any] = ["readerError": item["error"] as? String ?? "",
                        "warning": item["warning"] as? String ?? "",
                        "hasPrice": (item["price"] as? NSNumber) != nil,
                        "hasTitle": !(item["title"] as? String ?? "").isEmpty,
                        "validated": CapturedProduct.validate(raw, expectedURL: current.absoluteString,
                          currentURL: webView.url?.absoluteString ?? "", source: "trendyol") != nil]
                    let resultData = (try? JSONSerialization.data(withJSONObject: summary)) ?? Data()
                    self.finish(info + "\\n" + (String(data: resultData, encoding: .utf8) ?? "{}"))
                }
            }
        }
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        finish("NAVIGATION_FAILED: " + String((error as NSError).code))
    }
    private func finish(_ result: String) {
        guard !done else { return }
        done = true
        let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        try? result.write(to: dir.appendingPathComponent("live-retailer-result.txt"), atomically: true, encoding: .utf8)
    }
}
#endif
