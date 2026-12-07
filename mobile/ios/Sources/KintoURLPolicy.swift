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
