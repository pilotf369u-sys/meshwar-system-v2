import Foundation

// Preliminary URL classification only. Integrate only after device security review.
enum KintoURLPolicy {
    enum Destination: Equatable { case account, retailer(String), blocked }

    static func canOpenRetailer(scheme: String, host: String, port: Int,
                                mainFrame: Bool, activated: Bool, destination: String) -> Bool {
        guard mainFrame, activated, scheme.lowercased() == "https",
              host.lowercased() == "shopkinto.com", port == 0 || port == 443 else { return false }
        if case .retailer = classify(destination) { return true }
        return false
    }

    // A store may open a product in a new tab. Keep an explicitly tapped
    // same-store HTTPS link in the existing isolated retailer view.
    static func canOpenRetailerPopup(scheme: String, host: String, port: Int,
                                     mainFrame: Bool, activated: Bool, method: String,
                                     currentPage: String, destination: String) -> Bool {
        guard mainFrame, activated, method.uppercased() == "GET",
              scheme.lowercased() == "https", port == 0 || port == 443,
              let origin = URLComponents(string: currentPage),
              origin.host?.lowercased() == host.lowercased(),
              case .retailer(let source) = classify(currentPage),
              case .retailer(let target) = classify(destination), source == target else { return false }
        return true
    }

    static func canOpenExternal(scheme: String, host: String, port: Int,
                                mainFrame: Bool, activated: Bool, destination: String) -> Bool {
        guard mainFrame, activated, scheme.lowercased() == "https",
              host.lowercased() == "shopkinto.com", port == 0 || port == 443,
              destination.utf8.count <= 4096,
              !destination.unicodeScalars.contains(where: { CharacterSet.controlCharacters.contains($0) }),
              let parts = URLComponents(string: destination),
              let targetScheme = parts.scheme?.lowercased() else { return false }
        switch targetScheme {
        case "https":
            guard parts.user == nil, parts.password == nil, parts.port == nil || parts.port == 443,
                  let host = parts.host, !host.isEmpty, !host.hasSuffix(".") else { return false }
            return classify(destination) == .blocked
        case "mailto", "tel":
            return !parts.path.isEmpty && parts.host == nil && parts.user == nil && parts.password == nil
        case "whatsapp":
            return parts.host?.lowercased() == "send" && parts.user == nil && parts.password == nil && parts.port == nil
        default: return false
        }
    }

    // Only this narrow popup class can wait briefly for the trusted tap message.
    static func mayAwaitSupportTap(scheme: String, host: String, port: Int,
                                   mainFrame: Bool, popup: Bool, destination: String) -> Bool {
        mainFrame && popup && scheme.lowercased() == "https" &&
        host.lowercased() == "shopkinto.com" && (port == 0 || port == 443) &&
        isDirectWhatsApp(destination)
    }

    // A short-lived gesture from the isolated support script only authorizes
    // a single valid WhatsApp popup from the same trusted top-level page.
    static func canOpenSupportPopup(scheme: String, host: String, port: Int,
                                    mainFrame: Bool, popup: Bool, destination: String,
                                    tapPage: String?, currentPage: String?, age: TimeInterval) -> Bool {
        guard mainFrame, popup, scheme.lowercased() == "https",
              host.lowercased() == "shopkinto.com", port == 0 || port == 443,
              let tapPage = tapPage, tapPage == currentPage, classify(tapPage) == .account,
              age >= 0, age < 1.5, isDirectWhatsApp(destination) else { return false }
        return true
    }

    // Read only the public support settings; never pass a customer session to a store.
    static func supportURL(settingsData: Data) -> URL? {
        guard settingsData.count <= 65536,
              let json = try? JSONSerialization.jsonObject(with: settingsData, options: [.fragmentsAllowed]) else { return nil }
        func unwrap(_ value: Any, depth: Int) -> [String: Any]? {
            guard depth < 6 else { return nil }
            if let list = value as? [Any] { return list.first.flatMap { unwrap($0, depth: depth + 1) } }
            if let text = value as? String, let data = text.data(using: .utf8),
               let nested = try? JSONSerialization.jsonObject(with: data, options: [.fragmentsAllowed]) {
                return unwrap(nested, depth: depth + 1)
            }
            guard let dict = value as? [String: Any] else { return nil }
            if let nested = dict["value"], !(nested is NSNull) { return unwrap(nested, depth: depth + 1) }
            return dict
        }
        guard let settings = unwrap(json, depth: 0) else { return nil }
        let active = settings["whatsapp_active"]
        guard (active as? Bool) == true || (active as? String) == "true" else { return nil }
        func digits(_ raw: String) -> String? {
            var result = String(String.UnicodeScalarView(raw.unicodeScalars.filter { $0.value >= 48 && $0.value <= 57 }))
            if result.hasPrefix("00") { result.removeFirst(2) }
            guard result.range(of: "^[1-9][0-9]{8,14}$", options: .regularExpression) != nil else { return nil }
            return result
        }
        let storedPhone = (settings["support_phone"] as? String) ?? (settings["support_phone"] as? NSNumber)?.stringValue ?? ""
        var phone = digits(storedPhone)
        if phone == nil, let raw = settings["whatsapp_url"] as? String,
           let url = URLComponents(string: raw), url.scheme?.lowercased() == "https",
           url.user == nil, url.password == nil, url.port == nil || url.port == 443,
           let host = url.host?.lowercased(),
           host == "wa.me" || host.hasSuffix(".wa.me") || host == "whatsapp.com" || host.hasSuffix(".whatsapp.com") {
            let supplied = url.queryItems?.first(where: { $0.name == "phone" })?.value ??
                (host == "wa.me" ? url.path.split(separator: "/").first.map(String.init) : nil)
            if let supplied = supplied { phone = digits(supplied) }
        }
        guard let phone = phone else { return nil }
        var parts = URLComponents()
        parts.scheme = "https"; parts.host = "wa.me"; parts.path = "/" + phone
        parts.queryItems = [URLQueryItem(name: "text", value: "مرحباً، أحتاج مساعدة من فريق KINTO.")]
        guard let url = parts.url, isDirectWhatsApp(url.absoluteString) else { return nil }
        return url
    }

    // Mirrors the published Android rule: direct open only for a valid wa.me phone link.
    static func isDirectWhatsApp(_ raw: String) -> Bool {
        guard raw.utf8.count <= 4096,
              let parts = URLComponents(string: raw),
              parts.scheme?.lowercased() == "https",
              parts.host?.lowercased() == "wa.me",
              parts.user == nil, parts.password == nil, parts.port == nil,
              parts.fragment == nil else { return false }
        return parts.percentEncodedPath.range(of: "^/[1-9][0-9]{8,14}/?$", options: .regularExpression) != nil
    }

    // Universal links are untrusted input. Accept only the existing public
    // storefront/product share format; account and payment routes are excluded.
    static func publicStoreLink(_ url: URL) -> URL? {
        let raw = url.absoluteString
        guard raw.utf8.count <= 2048,
              !raw.unicodeScalars.contains(where: { CharacterSet.controlCharacters.contains($0) }),
              let parts = URLComponents(url: url, resolvingAgainstBaseURL: false),
              parts.scheme?.lowercased() == "https",
              parts.host?.lowercased() == "shopkinto.com",
              parts.user == nil, parts.password == nil,
              parts.port == nil || parts.port == 443,
              parts.fragment == nil else { return nil }
        // Exact canonical 22-character UUID encoding. No query, encoded path,
        // image endpoint or extra path segment can enter the native handler.
        if parts.percentEncodedPath == parts.path,
           parts.path.range(of: "^/[ps]/[A-Za-z0-9_-]{21}[AQgw]$", options: .regularExpression) != nil {
            guard parts.percentEncodedQuery == nil else { return nil }
            return url
        }
        guard parts.path == "/store.html",
              let query = parts.queryItems, query.count >= 1, query.count <= 2 else { return nil }
        var seen = Set<String>()
        for item in query {
            guard ["storeId", "productId"].contains(item.name),
                  seen.insert(item.name).inserted,
                  let value = item.value, !value.isEmpty, value.utf8.count <= 80,
                  value.range(of: "^[A-Za-z0-9_-]+$", options: .regularExpression) != nil
            else { return nil }
        }
        guard seen.contains("storeId") else { return nil }
        return url
    }

    enum AccountBackAction: Equatable { case none, history, directory }

    // Prevent native Back from resurrecting a login or switching to a different
    // staff role. The storefront has a directory fallback even on a cold link.
    private static func accountBackScope(_ url: URL) -> String? {
        guard classify(url.absoluteString) == .account,
              let parts = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return nil }
        let path = parts.path
        if ["/", "/index.html", "/local-stores.html", "/store.html", "/dashboard.html",
            "/about-kinto.html", "/contact-kinto.html", "/privacy-app-kinto.html",
            "/privacy-kinto.html", "/returns-kinto.html", "/terms-kinto.html",
            "/account-deletion.html", "/kinto-digital-services.html"].contains(path) {
            // Staff customer-inspection pages must not enter shopping history.
            if (parts.queryItems ?? []).contains(where: { $0.name.lowercased() == "viewedby" }) { return nil }
            return "customer"
        }
        if publicStoreLink(url) != nil { return "customer" }
        if ["/vendor-dashboard.html", "/vendor-dashboard-v2.html"].contains(path) { return "vendor" }
        if path == "/employee-dashboard.html" { return "employee" }
        if path == "/admin-dashboard.html" { return "admin" }
        if path == "/external-shipping-shell.html" {
            let screens = (parts.queryItems ?? []).filter { $0.name == "screen" }
            if screens.count == 1, let screen = screens.first?.value,
               ["employee", "admin"].contains(screen) { return screen }
        }
        return nil
    }

    static func accountBackAction(current: URL, previous: URL?) -> AccountBackAction {
        guard let scope = accountBackScope(current) else { return .none }
        // Shopping directory is a root, not a route back to a stale store.
        if ["/", "/index.html", "/local-stores.html"].contains(current.path) { return .none }
        if let previous = previous, accountBackScope(previous) == scope { return .history }
        if scope == "customer" && (current.path == "/store.html" || publicStoreLink(current) != nil) {
            return .directory
        }
        return .none
    }

    static func classify(_ raw: String) -> Destination {
        guard let url = URLComponents(string: raw),
              url.scheme?.lowercased() == "https",
              url.user == nil, url.password == nil,
              url.port == nil || url.port == 443,
              let host = url.host?.lowercased(), !host.hasSuffix(".")
        else { return .blocked }
        if host == "shopkinto.com" { return .account }
        if host == "trendyol.com" || host.hasSuffix(".trendyol.com") { return .retailer("trendyol") }
        if ["hepsiburada.com", "www.hepsiburada.com", "m.hepsiburada.com"].contains(host) { return .retailer("hepsiburada") }
        if ["zara.com", "www.zara.com"].contains(host) { return .retailer("zara") }
        if host == "shop.mango.com" { return .retailer("mango") }
        if ["madparfum.com", "www.madparfum.com"].contains(host) { return .retailer("madparfum") }
        if ["madamecoco.com", "www.madamecoco.com"].contains(host) { return .retailer("madamecoco") }
        return .blocked
    }
}
