import Foundation

let cases: [(String, KintoURLPolicy.Destination)] = [
    ("https://shopkinto.com/dashboard.html", .account),
    ("https://shopkinto.com:443/", .account),
    ("http://shopkinto.com/", .blocked),
    ("https://shopkinto.com.evil.example/", .blocked),
    ("https://shopkinto.com@evil.example/", .blocked),
    ("https://shopkinto.com:444/", .blocked),
    ("https://www.trendyol.com/", .retailer("trendyol")),
    ("https://trendyol.com.evil.example/", .blocked),
    ("https://eviltrendyol.com/", .blocked),
    ("https://www.hepsiburada.com/", .retailer("hepsiburada")),
    ("https://www.zara.com/", .retailer("zara")),
    ("https://shop.mango.com/", .retailer("mango")),
    ("https://www.madparfum.com/", .retailer("madparfum")),
    ("https://www.madamecoco.com/", .retailer("madamecoco")),
    ("file:///private/data", .blocked),
    ("javascript:alert(1)", .blocked),
    ("https://user:pass@shopkinto.com/", .blocked)
]
for (url, expected) in cases {
    precondition(KintoURLPolicy.classify(url) == expected, "Unexpected classification: \(url)")
}
print("URL policy checks passed: \(cases.count)")

func retail(_ scheme: String, _ host: String, _ port: Int, _ main: Bool, _ tap: Bool, _ dest: String) -> Bool {
    KintoURLPolicy.canOpenRetailer(scheme: scheme, host: host, port: port, mainFrame: main, activated: tap, destination: dest)
}
let store = "https://www.trendyol.com/"
precondition(retail("https", "shopkinto.com", 443, true, true, store))
precondition(retail("https", "shopkinto.com", 0, true, true, store))
precondition(!retail("http", "shopkinto.com", 443, true, true, store))
precondition(!retail("https", "shopkinto.com.evil.test", 443, true, true, store))
precondition(!retail("https", "shopkinto.com", 444, true, true, store))
precondition(!retail("https", "shopkinto.com", 443, false, true, store))
precondition(!retail("https", "shopkinto.com", 443, true, false, store))
precondition(!retail("https", "shopkinto.com", 443, true, true, "https://trendyol.com.evil.test/"))
precondition(!retail("https", "shopkinto.com", 443, true, true, "https://shopkinto.com/"))
print("Retailer handoff security checks passed")

func external(_ origin: String, _ main: Bool, _ tap: Bool, _ target: String) -> Bool {
    KintoURLPolicy.canOpenExternal(scheme: "https", host: origin, port: 443, mainFrame: main, activated: tap, destination: target)
}
precondition(external("shopkinto.com", true, true, "https://wa.me/12345"))
precondition(external("shopkinto.com", true, true, "mailto:support@shopkinto.com"))
precondition(external("shopkinto.com", true, true, "tel:+96412345"))
precondition(external("shopkinto.com", true, true, "whatsapp://send?phone=12345"))
precondition(external("shopkinto.com", true, true, "https://unsupported-store.example/"))
precondition(!external("shopkinto.com", false, true, "https://wa.me/12345"))
precondition(!external("shopkinto.com", true, false, "https://wa.me/12345"))
precondition(!external("shopkinto.com.evil.test", true, true, "https://wa.me/12345"))
precondition(!external("shopkinto.com", true, true, "javascript:alert(1)"))
precondition(!external("shopkinto.com", true, true, "file:///etc/passwd"))
precondition(!external("shopkinto.com", true, true, "https://user:pass@evil.example/"))
precondition(!external("shopkinto.com", true, true, "https://example.com:444/"))
precondition(!external("shopkinto.com", true, true, "https://shopkinto.com/"))
precondition(!external("shopkinto.com", true, true, "https://www.trendyol.com/"))
print("External link security checks passed")

precondition(KintoURLPolicy.isDirectWhatsApp("https://wa.me/9647701234567?text=hello"))
precondition(KintoURLPolicy.isDirectWhatsApp("https://wa.me/905551234567/"))
precondition(!KintoURLPolicy.isDirectWhatsApp("http://wa.me/9647701234567"))
precondition(!KintoURLPolicy.isDirectWhatsApp("https://wa.me.evil.test/9647701234567"))
precondition(!KintoURLPolicy.isDirectWhatsApp("https://wa.me@evil.test/9647701234567"))
precondition(!KintoURLPolicy.isDirectWhatsApp("https://wa.me:444/9647701234567"))
precondition(!KintoURLPolicy.isDirectWhatsApp("https://wa.me/12345"))
precondition(!KintoURLPolicy.isDirectWhatsApp("https://wa.me/000000000"))
precondition(!KintoURLPolicy.isDirectWhatsApp("https://wa.me/9647701234567#fragment"))
print("Direct WhatsApp destination checks passed")

func support(_ scheme: String = "https", _ host: String = "shopkinto.com", _ port: Int = 443,
             _ main: Bool = true, _ popup: Bool = true, _ dest: String = "https://wa.me/9647701234567",
             _ tap: String? = "https://shopkinto.com/global-stores.html",
             _ page: String? = "https://shopkinto.com/global-stores.html", _ age: TimeInterval = 0.2) -> Bool {
    KintoURLPolicy.canOpenSupportPopup(scheme: scheme, host: host, port: port, mainFrame: main,
        popup: popup, destination: dest, tapPage: tap, currentPage: page, age: age)
}
precondition(support())
precondition(!support("http"))
precondition(!support("https", "shopkinto.com.evil.test"))
precondition(!support("https", "shopkinto.com", 444))
precondition(!support("https", "shopkinto.com", 443, false))
precondition(!support("https", "shopkinto.com", 443, true, false))
precondition(!support("https", "shopkinto.com", 443, true, true, "https://wa.me.evil.test/9647701234567"))
precondition(!support("https", "shopkinto.com", 443, true, true, "https://wa.me/123"))
precondition(!support("https", "shopkinto.com", 443, true, true, "https://wa.me/9647701234567", nil))
precondition(!support("https", "shopkinto.com", 443, true, true, "https://wa.me/9647701234567", "https://shopkinto.com/a", "https://shopkinto.com/b"))
precondition(!support("https", "shopkinto.com", 443, true, true, "https://wa.me/9647701234567", "https://shopkinto.com/a", "https://shopkinto.com/a", 1.5))
precondition(!support("https", "shopkinto.com", 443, true, true, "https://wa.me/9647701234567", "https://shopkinto.com/a", "https://shopkinto.com/a", -1))
print("Support popup policy checks passed")

func productPopup(_ scheme: String = "https", _ host: String = "www.trendyol.com", _ port: Int = 443,
                  _ main: Bool = true, _ tap: Bool = true, _ method: String = "GET",
                  _ current: String = "https://www.trendyol.com/search",
                  _ dest: String = "https://www.trendyol.com/test-p-123456") -> Bool {
    KintoURLPolicy.canOpenRetailerPopup(scheme: scheme, host: host, port: port, mainFrame: main,
        activated: tap, method: method, currentPage: current, destination: dest)
}
precondition(productPopup())
precondition(productPopup("https", "www.trendyol.com", 0))
precondition(!productPopup("http"))
precondition(!productPopup("https", "evil.example"))
precondition(!productPopup("https", "www.trendyol.com", 444))
precondition(!productPopup("https", "www.trendyol.com", 443, false))
precondition(!productPopup("https", "www.trendyol.com", 443, true, false))
precondition(!productPopup("https", "www.trendyol.com", 443, true, true, "POST"))
precondition(!productPopup("https", "www.trendyol.com", 443, true, true, "GET", "https://www.trendyol.com/search", "https://shopkinto.com/dashboard.html"))
precondition(!productPopup("https", "www.trendyol.com", 443, true, true, "GET", "https://www.trendyol.com/search", "https://trendyol.com.evil.test/"))
precondition(!productPopup("https", "www.trendyol.com", 443, true, true, "GET", "https://www.trendyol.com/search", "https://www.hepsiburada.com/"))
print("Isolated retailer popup checks passed")

func supportCandidate(_ scheme: String = "https", _ host: String = "shopkinto.com", _ port: Int = 443,
                      _ main: Bool = true, _ popup: Bool = true,
                      _ dest: String = "https://wa.me/9647701234567") -> Bool {
    KintoURLPolicy.mayAwaitSupportTap(scheme: scheme, host: host, port: port, mainFrame: main, popup: popup, destination: dest)
}
precondition(supportCandidate())
precondition(!supportCandidate("http"))
precondition(!supportCandidate("https", "shopkinto.com.evil.test"))
precondition(!supportCandidate("https", "shopkinto.com", 444))
precondition(!supportCandidate("https", "shopkinto.com", 443, false))
precondition(!supportCandidate("https", "shopkinto.com", 443, true, false))
precondition(!supportCandidate("https", "shopkinto.com", 443, true, true, "https://wa.me.evil.test/9647701234567"))
precondition(!supportCandidate("https", "shopkinto.com", 443, true, true, "https://wa.me/123"))
print("Delayed support popup candidate checks passed")

func supportSettings(_ json: String) -> URL? {
    KintoURLPolicy.supportURL(settingsData: Data(json.utf8))
}
let configured = supportSettings(#"{"whatsapp_active":true,"support_phone":"+90 555 123 4567"}"#)
precondition(configured?.host == "wa.me" && configured?.path == "/905551234567")
precondition(URLComponents(url: configured!, resolvingAgainstBaseURL: false)?.queryItems?.first?.value == "مرحباً، أحتاج مساعدة من فريق KINTO.")
precondition(supportSettings(#"[{"value":{"whatsapp_active":"true","support_phone":"009647701234567"}}]"#)?.path == "/9647701234567")
precondition(supportSettings(#"{"whatsapp_active":true,"whatsapp_url":"https://api.whatsapp.com/send?phone=905551234567"}"#)?.path == "/905551234567")
precondition(supportSettings(#"{"whatsapp_active":true,"support_phone":905551234567}"#)?.path == "/905551234567")
precondition(supportSettings(#"{"whatsapp_active":false,"support_phone":"905551234567"}"#) == nil)
precondition(supportSettings(#"{"whatsapp_active":true,"support_phone":"123"}"#) == nil)
precondition(supportSettings(#"{"whatsapp_active":true,"whatsapp_url":"https://wa.me.evil.test/905551234567"}"#) == nil)
precondition(supportSettings(#"{"whatsapp_active":true,"whatsapp_url":"https://wa.me@evil.test/905551234567"}"#) == nil)
precondition(supportSettings("invalid") == nil)
print("Retailer WhatsApp settings checks passed")

func storeLink(_ text: String) -> Bool {
    guard let url = URL(string: text) else { return false }
    return KintoURLPolicy.publicStoreLink(url) != nil
}
precondition(storeLink("https://shopkinto.com/store.html?storeId=store-123"))
precondition(storeLink("https://shopkinto.com/store.html?storeId=abc-123&productId=xyz_456"))
precondition(!storeLink("https://shopkinto.com.evil.test/store.html?storeId=store-123"))
precondition(!storeLink("http://shopkinto.com/store.html?storeId=store-123"))
precondition(!storeLink("https://name@shopkinto.com/store.html?storeId=store-123"))
precondition(!storeLink("https://shopkinto.com:444/store.html?storeId=store-123"))
precondition(!storeLink("https://shopkinto.com/dashboard.html?storeId=store-123"))
precondition(!storeLink("https://shopkinto.com/store.html?productId=1"))
precondition(!storeLink("https://shopkinto.com/store.html?storeId=1&storeId=2"))
precondition(!storeLink("https://shopkinto.com/store.html?storeId=1&token=secret"))
precondition(!storeLink("https://shopkinto.com/store.html?storeId=1#fragment"))
precondition(storeLink("https://shopkinto.com/p/AAAAAAAAAAAAAAAAAAAAAA"))
precondition(storeLink("https://shopkinto.com/s/AAAAAAAAAAAAAAAAAAAAAQ"))
precondition(!storeLink("https://shopkinto.com/p/AAAAAAAAAAAAAAAAAAAAAB"))
precondition(!storeLink("https://shopkinto.com/p/AAAAAAAAAAAAAAAAAAAAAA?token=secret"))
precondition(!storeLink("https://shopkinto.com/s/AAAAAAAAAAAAAAAAAAAAAA/image"))
precondition(!storeLink("https://shopkinto.com/p/%41AAAAAAAAAAAAAAAAAAAAA"))
precondition(!storeLink("https://shopkinto.com/p/AAAAAAAAAAAAAAAAAAAAAA#fragment"))
precondition(!storeLink("https://shopkinto.com.evil.test/p/AAAAAAAAAAAAAAAAAAAAAA"))
print("Universal link validation checks passed")


// Native account Back: actual history, cold-link fallback and role isolation.
func back(_ current: String, _ previous: String?) -> KintoURLPolicy.AccountBackAction {
    return KintoURLPolicy.accountBackAction(current: URL(string: current)!, previous: previous.flatMap { URL(string: $0) })
}
let backSite = "https://shopkinto.com"
let backStore = backSite + "/store.html?storeId=sample"
precondition(back(backStore, backSite + "/local-stores.html") == .history)
precondition(back(backStore, nil) == .directory)
precondition(back(backStore, backSite + "/login.html") == .directory)
precondition(back(backStore, backSite + "/vendor-dashboard.html") == .directory)
precondition(back(backStore, backStore) == .history) // product dialog's same-document layer
precondition(back(backSite + "/local-stores.html", backStore) == .none)
precondition(back(backSite + "/login.html", backStore) == .none)
precondition(back(backSite + "/dashboard.html?viewedBy=admin", backStore) == .none)
precondition(back(backSite + "/vendor-dashboard.html", backSite + "/dashboard.html") == .none)
precondition(back(backSite + "/external-shipping-shell.html?screen=employee", backSite + "/employee-dashboard.html") == .history)
precondition(back(backSite + "/external-shipping-shell.html?screen=admin", backSite + "/employee-dashboard.html") == .none)
precondition(back("https://shopkinto.com.evil.example/store.html", backStore) == .none)
print("Native Back policy: 12 checks passed")
