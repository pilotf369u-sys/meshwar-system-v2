import Vision
import AVFoundation
import UserNotifications
import UIKit
import Security
import CryptoKit
import WebKit
import OSLog

// The first release focuses on local shopping. External ordering remains out of scope.
@main
final class KintoAppDelegate: UIResponder, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    private weak var account: BrowserController?
    private var pendingNotificationURL: URL?
    private var lastNotification: (id: String, at: Date)?

    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        application.shortcutItems = [
            UIApplicationShortcutItem(type: "local", localizedTitle: "المتاجر المحلية", localizedSubtitle: nil,
                                      icon: UIApplicationShortcutIcon(systemImageName: "bag"), userInfo: nil),
            UIApplicationShortcutItem(type: "notices", localizedTitle: "الإشعارات", localizedSubtitle: nil,
                                      icon: UIApplicationShortcutIcon(systemImageName: "bell"), userInfo: nil),
            UIApplicationShortcutItem(type: "orders", localizedTitle: "متابعة طلباتي", localizedSubtitle: nil,
                                      icon: UIApplicationShortcutIcon(systemImageName: "shippingbox"), userInfo: nil)
        ]
        return true
    }

    func application(_ application: UIApplication, configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let configuration = UISceneConfiguration(name: "Default Configuration", sessionRole: connectingSceneSession.role)
        configuration.delegateClass = KintoSceneDelegate.self
        return configuration
    }

    func attachAccount(_ controller: BrowserController) {
        account = controller
        if let url = pendingNotificationURL {
            pendingNotificationURL = nil
            _ = controller.openShortcut(url)
        }
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        account?.pushResult(deviceToken.map { String(format: "%02x", $0) }.joined())
    }
    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        account?.pushResult(nil)
    }
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner,.sound])
    }
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                withCompletionHandler completionHandler: @escaping () -> Void) {
        DispatchQueue.main.async {
            self.routeNotification(response)
            completionHandler()
        }
    }

    // Scene connection and the notification delegate can both deliver the cold-start response.
    func routeNotification(_ response: UNNotificationResponse) {
        let notificationID = response.notification.request.identifier
        if let last = lastNotification, last.id == notificationID, Date().timeIntervalSince(last.at) < 2 { return }
        let requested = response.notification.request.content.userInfo["section"] as? String ?? ""
        let role = response.notification.request.content.userInfo["role"] as? String ?? "customer"
        let path: String
        switch role {
        case "customer":
            let section = ["admin","orders","prices","stores"].contains(requested) ? requested : "orders"
            path = "/dashboard.html?tab=notifications&notice=" + section
        case "vendor":
            guard ["orders","admin"].contains(requested) else { return }
            path = "/vendor-dashboard-v2.html?notice=" + requested
        case "employee":
            guard ["orders","messages"].contains(requested) else { return }
            path = "/external-shipping-shell.html?screen=employee&notice=" + requested
        case "admin":
            guard ["orders","alerts"].contains(requested) else { return }
            path = "/external-shipping-shell.html?screen=admin&section=" + (requested == "alerts" ? "customers" : "orders")
        default: return
        }
        if let url = URL(string:"https://shopkinto.com" + path) {
            lastNotification = (notificationID, Date())
            if let controller = account {
                _ = controller.openShortcut(url)
            } else {
                pendingNotificationURL = url
            }
        }
    }

    func routeShortcut(_ item: UIApplicationShortcutItem) -> Bool {
        guard let controller = account,
              let path = ["notices":"dashboard.html?tab=notifications","local":"local-stores.html","orders":"dashboard.html?tab=activeOrders"][item.type],
              let url = URL(string: "https://shopkinto.com/" + path) else { return false }
        return controller.openShortcut(url)
    }

    func routePublicActivity(_ userActivity: NSUserActivity) -> Bool {
        guard userActivity.activityType == NSUserActivityTypeBrowsingWeb,
              let raw = userActivity.webpageURL,
              let safe = KintoURLPolicy.publicStoreLink(raw),
              let account = account else { return false }
        account.openPublicStoreLink(safe)
        return true
    }
}

// iOS 27 requires scene-based window ownership. Process services remain on the app delegate.
@objc(KintoSceneDelegate)
final class KintoSceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private var app: KintoAppDelegate? { UIApplication.shared.delegate as? KintoAppDelegate }
    private var account: BrowserController? {
        (window?.rootViewController as? UINavigationController)?.viewControllers.first as? BrowserController
    }
    private let log = Logger(subsystem: "com.shopkinto.ios", category: "lifecycle")

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: windowScene)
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
        self.window = window
        if let account = account { app?.attachAccount(account) }
        if let shortcut = connectionOptions.shortcutItem { _ = app?.routeShortcut(shortcut) }
        if let response = connectionOptions.notificationResponse { app?.routeNotification(response) }
        for activity in connectionOptions.userActivities { _ = app?.routePublicActivity(activity) }
        window.makeKeyAndVisible()
        if window.rootViewController != nil { log.notice("KINTO_SCENE_READY") }
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        account?.refreshAutoPush()
        if window?.rootViewController != nil { log.notice("KINTO_SCENE_ACTIVE") }
    }

    func windowScene(_ windowScene: UIWindowScene, performActionFor shortcutItem: UIApplicationShortcutItem,
                     completionHandler: @escaping (Bool) -> Void) {
        completionHandler(app?.routeShortcut(shortcutItem) ?? false)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        _ = app?.routePublicActivity(userActivity)
    }
}

// Native, account-scoped APNs registration. Never persist an account session token.
private final class KintoAutoPush: NSObject, URLSessionTaskDelegate {
    private struct Binding: Codable {
        let role: String
        let digest: String
        let device: String
        let proof: String
        let environment: String
        var confirmed: Bool
        var pendingDetach: Bool
    }
    private static let keychainQuery: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "com.shopkinto.ios.push.v4",
        kSecAttrAccount as String: "device-binding"
    ]
    private let endpoint = "https://hsmmbloouskqdnptiiad.supabase.co/rest/v1/rpc/"
    private let publicKey = "sb_publishable_6_IDhNRdtxboDuCfBeAulQ_RRrBqpFH"
    private weak var web: WKWebView?
    private var timer: Timer?
    private var loaded = false
    private var binding: Binding?
    private var permission: Bool?
    private var checkingPermission = false
    private var apnsRequested = false
    private var apnsToken: String?
    private var reading = false
    private var rpcBusy = false
    private var nextRPC: TimeInterval = 0
    private var observed: (role: String, digest: String)?
    private var blocked: (role: String, digest: String?)?
    private var pendingOffers: (digest: String, value: Bool)?
    private var offerCompletion: ((Bool)->Void)?
    private let context = #"""
    const valid = role => {
      try {
        let raw;
        if(role==='customer'){
          if(localStorage.getItem('kinto_customer_logged_out_v150')==='1')return null;
          raw=sessionStorage.getItem('kinto_customer_review_session_v132')||localStorage.getItem('kinto_customer_session_v150');
        }else if(role==='employee')raw=sessionStorage.getItem('kinto_employee_session_v143');
        else if(role==='admin')raw=sessionStorage.getItem('kinto_admin_session_v147');
        else if(role==='vendor')raw=sessionStorage.getItem('meshwar_vendor_session_v95');
        else return null;
        const s=JSON.parse(raw||'null');
        if(typeof s?.token!=='string'||!s.token.trim()||s.token.length>2048)return null;
        if(!s.expiresAt||!Number.isFinite(Date.parse(s.expiresAt))||Date.parse(s.expiresAt)<=Date.now())return null;
        return s.token;
      }catch{return null}
    };
    if(location.origin!=='https://shopkinto.com'||window!==top)return null;
    const routes={'/dashboard.html':'customer','/employee-dashboard.html':'employee','/admin-dashboard.html':'admin','/vendor-dashboard.html':'vendor','/vendor-dashboard-v2.html':'vendor'};
    let role=routes[location.pathname]||null;
    if(location.pathname==='/external-shipping-shell.html'){
      try{
        const screens=new URLSearchParams(location.search).getAll('screen');
        const expected=screens.length===1&&['employee','admin'].includes(screens[0])?screens[0]:null;
        const frame=document.getElementById('app')?.contentWindow;
        if(expected&&frame?.location.origin===location.origin&&frame.location.pathname==='/'+expected+'-dashboard.html')role=expected;
      }catch{role=null}
    }
    if(role==='customer'&&((typeof staffCustomerReadOnlyV151!=='undefined'&&staffCustomerReadOnlyV151)||[...new URLSearchParams(location.search).keys()].some(x=>/^viewedby$/i.test(x))))role=null;
    if(role==='vendor'&&location.pathname==='/vendor-dashboard.html'){
      try{
        const frame=document.getElementById('vendorFrame')?.contentWindow;
        if(!frame||frame.location.origin!==location.origin||frame.location.pathname!=='/vendor-dashboard-v2.html')role=null;
      }catch{role=null}
    }
    return {role:role||'',token:valid(role)||'',previous:valid(previousRole)||''};
    """#
    init(web: WKWebView) {
        self.web = web
        super.init()
        timer = Timer.scheduledTimer(withTimeInterval: 3, repeats: true) { [weak self] _ in self?.sync() }
    }
    deinit { timer?.invalidate() }
    private func hash(_ input: String) -> String {
        SHA256.hash(data: Data(input.utf8)).map { String(format:"%02x",$0) }.joined()
    }
    private func readBinding() -> Bool {
        if loaded { return true }
        var q = Self.keychainQuery
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var found: CFTypeRef?
        let status = SecItemCopyMatching(q as CFDictionary, &found)
        if status == errSecItemNotFound { loaded = true; return true }
        guard status == errSecSuccess, let data = found as? Data,
              let value = try? JSONDecoder().decode(Binding.self,from:data) else { return false }
        binding = value
        loaded = true
        return true
    }
    @discardableResult private func save(_ value: Binding) -> Bool {
        guard let data = try? JSONEncoder().encode(value) else { return false }
        let attrs: [String:Any] = [kSecValueData as String:data]
        var status = SecItemUpdate(Self.keychainQuery as CFDictionary,attrs as CFDictionary)
        if status == errSecItemNotFound {
            var q = Self.keychainQuery
            q[kSecValueData as String] = data
            q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            status = SecItemAdd(q as CFDictionary,nil)
        }
        if status == errSecSuccess { binding = value; loaded = true; return true }
        return false
    }
    private func clearBinding() -> Bool {
        let status = SecItemDelete(Self.keychainQuery as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { return false }
        binding = nil
        return true
    }
    private var active: Bool { UIApplication.shared.applicationState == .active }
    private var now: TimeInterval { ProcessInfo.processInfo.systemUptime }
    func becameActive() {
        permission = nil
        apnsRequested = false
        apnsToken = nil
        nextRPC = 0
        sync()
    }
    func receivedToken(_ token: String?) {
        apnsToken = token
        apnsRequested = false
        if token == nil { nextRPC = now + 30 }
        sync()
    }
    func logout(_ role: String) {
        guard readBinding() else { return }
        let digest = binding?.role == role ? binding?.digest : (observed?.role == role ? observed?.digest : nil)
        blocked = (role,digest)
        cancelOffers()
        if binding?.role == role { markDetach() }
        sync()
    }
    func setOffers(_ value: Bool, completion: @escaping (Bool)->Void) {
        // Offers are never enabled by automatic registration: only this explicit customer choice.
        guard let web = web, web.url?.path == "/dashboard.html",
              web.url?.scheme == "https", web.url?.host == "shopkinto.com" else { completion(false); return }
        web.callAsyncJavaScript(context,arguments:["previousRole":""],in:nil,in:.page) { [weak self] result in
            guard let self = self, let data = (try? result.get()) as? [String:String],
                  data["role"] == "customer", let token = data["token"], !token.isEmpty else { completion(false); return }
            self.offerCompletion?(false)
            self.offerCompletion = completion
            self.pendingOffers = (self.hash(token),value)
            self.nextRPC = 0
            self.sync()
        }
    }
    func sync() {
        guard active, readBinding(), !rpcBusy, !reading else { return }
        if let b = binding, b.pendingDetach { detach(b); return }
        guard let web = web, let url = web.url, url.scheme == "https", url.host == "shopkinto.com", url.port == nil || url.port == 443 else { return }
        reading = true
        web.callAsyncJavaScript(context,arguments:["previousRole":binding?.role ?? ""],in:nil,in:.page) { [weak self, weak web] result in
            guard let self = self else { return }
            self.reading = false
            guard self.active, web?.url == url, let data = (try? result.get()) as? [String:String] else { return }
            self.reconcile(data)
        }
    }
    private func reconcile(_ data: [String:String]) {
        let role = data["role"] ?? ""
        let token = data["token"] ?? ""
        let previous = data["previous"] ?? ""
        let candidate = ["customer","employee","vendor","admin"].contains(role) && !token.isEmpty
        let digest = candidate ? hash(token) : ""
        observed = candidate ? (role,digest) : nil
        if let b = blocked {
            if !candidate || role != b.role || (b.digest != nil && digest != b.digest) { blocked = nil }
        }
        if let b = binding {
            if b.pendingDetach || previous.isEmpty || hash(previous) != b.digest ||
                (candidate && (role != b.role || digest != b.digest)) ||
                (apnsToken != nil && apnsToken != b.device) || permission == false {
                markDetach()
                if let pending = binding, pending.pendingDetach { detach(pending) }
                return
            }
        }
        guard candidate, blocked == nil else { return }
        if let choice = pendingOffers, choice.digest != digest { cancelOffers() }
        guard permission == true else {
            if permission == nil { checkPermission() }
            else { cancelOffers() }
            return
        }
        guard let device = apnsToken else {
            if !apnsRequested && now >= nextRPC {
                apnsRequested = true
                UIApplication.shared.registerForRemoteNotifications()
            }
            return
        }
        guard now >= nextRPC else { return }
#if KINTO_APNS_SANDBOX
        let environment = "sandbox"
#else
        let environment = "production"
#endif
        if binding == nil {
            var bytes = [UInt8](repeating:0,count:32)
            guard SecRandomCopyBytes(kSecRandomDefault,bytes.count,&bytes) == errSecSuccess else { return }
            let proof = bytes.map{String(format:"%02x",$0)}.joined()
            let b = Binding(role:role,digest:digest,device:device,proof:proof,environment:environment,confirmed:false,pendingDetach:false)
            guard save(b) else { return } // durable proof before any network write
        }
        guard let b = binding, !b.pendingDetach else { return }
        let offer = role == "customer" ? pendingOffers?.value : nil
        if b.confirmed && offer == nil { return }
        var payload: [String:Any] = ["p_role":role,"p_session_token":token,"p_device":device,"p_environment":environment,"p_proof":b.proof]
        if let offer = offer { payload["p_offers"] = offer }
        rpcBusy = true
        rpc("kinto_register_ios_v4",payload) { [weak self] ok in
            guard let self = self else { return }
            self.rpcBusy = false
            self.nextRPC = ok ? 0 : self.now + 30
            if ok, var fresh = self.binding, fresh.proof == b.proof, !fresh.pendingDetach {
                fresh.confirmed = true
                _ = self.save(fresh)
                if let offer = offer, self.pendingOffers?.value == offer && self.pendingOffers?.digest == digest {
                    self.pendingOffers = nil
                    self.offerCompletion?(true)
                    self.offerCompletion = nil
                }
            }
            self.sync()
        }
    }
    private func checkPermission() {
        guard !checkingPermission else { return }
        checkingPermission = true
        let center = UNUserNotificationCenter.current()
        center.getNotificationSettings { [weak self] settings in
            DispatchQueue.main.async {
                guard let self = self else { return }
                if settings.authorizationStatus == .notDetermined && self.active && self.blocked == nil {
                    center.requestAuthorization(options:[.alert,.sound,.badge]) { allowed,_ in
                        DispatchQueue.main.async {
                            self.checkingPermission = false
                            self.permission = allowed
                            self.sync()
                        }
                    }
                } else {
                    self.checkingPermission = false
                    self.permission = [.authorized,.provisional,.ephemeral].contains(settings.authorizationStatus)
                    self.sync()
                }
            }
        }
    }
    private func cancelOffers() {
        pendingOffers = nil
        offerCompletion?(false)
        offerCompletion = nil
    }
    private func markDetach() {
        guard var b = binding else { return }
        b.pendingDetach = true
        // Even if keychain write fails, keep pending in memory and attempt revocation.
        if !save(b) { binding = b }
        cancelOffers()
        nextRPC = 0
        UNUserNotificationCenter.current().removeAllDeliveredNotifications()
    }
    private func detach(_ b: Binding) {
        guard !rpcBusy, now >= nextRPC else { return }
        rpcBusy = true
        rpc("kinto_detach_ios_v4",["p_device":b.device,"p_environment":b.environment,"p_proof":b.proof]) { [weak self] ok in
            guard let self = self else { return }
            self.rpcBusy = false
            if ok && self.binding?.proof == b.proof && self.clearBinding() {
                self.nextRPC = 0
                self.sync()
            } else { self.nextRPC = self.now + 30 }
        }
    }
    private func rpc(_ name: String,_ payload: [String:Any],_ finished: @escaping (Bool)->Void) {
        guard ["kinto_register_ios_v4","kinto_detach_ios_v4"].contains(name),
              let url = URL(string:endpoint+name), let body = try? JSONSerialization.data(withJSONObject:payload) else { finished(false); return }
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.httpCookieStorage = nil
        config.urlCredentialStorage = nil
        config.urlCache = nil
        config.timeoutIntervalForRequest = 10
        config.timeoutIntervalForResource = 15
        let session = URLSession(configuration:config,delegate:self,delegateQueue:nil)
        var request = URLRequest(url:url)
        request.httpMethod = "POST"
        request.httpBody = body
        request.setValue(publicKey,forHTTPHeaderField:"apikey")
        request.setValue("Bearer "+publicKey,forHTTPHeaderField:"Authorization")
        request.setValue("application/json",forHTTPHeaderField:"Content-Type")
        session.dataTask(with:request) { data,response,error in
            session.finishTasksAndInvalidate()
            let ok = error == nil && (response as? HTTPURLResponse)?.statusCode == 200 &&
                data.flatMap { (try? JSONSerialization.jsonObject(with:$0,options:.fragmentsAllowed)) as? Bool } == true
            DispatchQueue.main.async { finished(ok) }
        }.resume()
    }
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
}

// A tap fetches only the existing public support settings, without cookies,
// account tokens, persistent cache or allowing redirects.
final class RetailerSupportLoader: NSObject, URLSessionTaskDelegate {
    static let shared = RetailerSupportLoader()
    private var cachedURL: URL?
    private var cachedAt: TimeInterval = 0
    private let publicKey = "sb_publishable_6_IDhNRdtxboDuCfBeAulQ_RRrBqpFH"

    func load(_ completion: @escaping (URL?) -> Void) {
        if let url = cachedURL, ProcessInfo.processInfo.systemUptime - cachedAt < 300 {
            completion(url); return
        }
        guard let endpoint = URL(string: "https://hsmmbloouskqdnptiiad.supabase.co/rest/v1/rpc/get_site_settings") else {
            completion(nil); return
        }
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.httpCookieStorage = nil
        config.urlCredentialStorage = nil
        config.urlCache = nil
        config.timeoutIntervalForRequest = 10
        config.timeoutIntervalForResource = 15
        let session = URLSession(configuration: config, delegate: self, delegateQueue: nil)
        var request = URLRequest(url: endpoint)
        request.httpMethod = "POST"
        request.httpBody = Data("{}".utf8)
        request.setValue(publicKey, forHTTPHeaderField: "apikey")
        request.setValue("Bearer " + publicKey, forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        session.dataTask(with: request) { data, response, error in
            session.finishTasksAndInvalidate()
            let status = (response as? HTTPURLResponse)?.statusCode
            let url = error == nil && status == 200 ? data.flatMap { KintoURLPolicy.supportURL(settingsData: $0) } : nil
            DispatchQueue.main.async {
                if let url = url {
                    self.cachedURL = url
                    self.cachedAt = ProcessInfo.processInfo.systemUptime
                }
                completion(url)
            }
        }.resume()
    }

    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

// Native button uses the same white WhatsApp glyph as the KINTO support button.
final class RetailerSupportButton: UIButton {
    override func draw(_ rect: CGRect) {
        guard let context = UIGraphicsGetCurrentContext() else { return }
        context.saveGState()
        context.scaleBy(x: bounds.width / 48, y: bounds.height / 48)
        let bubble = UIBezierPath()
        bubble.move(to: CGPoint(x: 12, y: 35))
        bubble.addLine(to: CGPoint(x: 9, y: 41))
        bubble.addLine(to: CGPoint(x: 17, y: 39))
        bubble.addCurve(to: CGPoint(x: 38, y: 34), controlPoint1: CGPoint(x: 22, y: 42), controlPoint2: CGPoint(x: 33, y: 41))
        bubble.addCurve(to: CGPoint(x: 24, y: 7), controlPoint1: CGPoint(x: 47, y: 21), controlPoint2: CGPoint(x: 37, y: 7))
        bubble.addCurve(to: CGPoint(x: 12, y: 35), controlPoint1: CGPoint(x: 10, y: 7), controlPoint2: CGPoint(x: 3, y: 22))
        bubble.close()
        UIColor.white.setStroke()
        bubble.lineWidth = 2.7; bubble.lineCapStyle = .round; bubble.lineJoinStyle = .round
        bubble.stroke()
        let phone = UIBezierPath()
        phone.move(to: CGPoint(x: 17.7, y: 16.8))
        phone.addCurve(to: CGPoint(x: 14.4, y: 19.1), controlPoint1: CGPoint(x: 16.4, y: 15), controlPoint2: CGPoint(x: 14.5, y: 17.2))
        phone.addCurve(to: CGPoint(x: 29.6, y: 34), controlPoint1: CGPoint(x: 14.2, y: 26), controlPoint2: CGPoint(x: 22.5, y: 34))
        phone.addCurve(to: CGPoint(x: 32.5, y: 29.8), controlPoint1: CGPoint(x: 32.4, y: 34), controlPoint2: CGPoint(x: 34.8, y: 31.5))
        phone.addLine(to: CGPoint(x: 28, y: 27.5)); phone.addLine(to: CGPoint(x: 25.3, y: 30.3))
        phone.addCurve(to: CGPoint(x: 17.8, y: 22.8), controlPoint1: CGPoint(x: 22.1, y: 28.9), controlPoint2: CGPoint(x: 19.3, y: 26))
        phone.addLine(to: CGPoint(x: 20.4, y: 20.3)); phone.close()
        UIColor.white.setFill(); phone.fill()
        context.restoreGState()
    }
}

final class BrowserController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
    enum Mode { case account, retailer(URL), invoiceFixture }
    private let mode: Mode
    private var browser: WKWebView!
    private var store: WKWebsiteDataStore?
    private var pendingPublicStoreLink: URL?

    private var localReady = false
    private var launchTarget: URL?
    private let retry = UIButton(type: .system)
    private let accountBackBar = UIView()
    private let accountBackButton = UIButton(type: .system)
    private var accountBackHeight: NSLayoutConstraint?
    private var accountBackObservations: [NSKeyValueObservation] = []
    private var accountBackGestures: [UIScreenEdgePanGestureRecognizer] = []
    private var accountBackNavigating = false
    func openShortcut(_ url: URL) -> Bool {
        guard case .account = mode, presentedViewController == nil else { return false }
        if localReady { browser.load(URLRequest(url: url)) }
        else { launchTarget = url }
        return true
    }

    // Compile rules before loading the first document, including on a cold shortcut launch.
    private func startLocalShopping() {
        retry.isHidden = true
        let rules = #"""
        [
          {"trigger":{"url-filter":".*/js/kinto-world-panels-.*","resource-type":["script"]},"action":{"type":"block"}},
          {"trigger":{"url-filter":".*/js/kinto-world-draft-handoff-.*","resource-type":["script"]},"action":{"type":"block"}},
          {"trigger":{"url-filter":".*"},"action":{"type":"css-display-none","selector":"a[href*='global-stores.html'],a[href*='global-order-review.html'],#kintoWorldEmbedded"}}
        ]
        """#
        WKContentRuleListStore.default().compileContentRuleList(forIdentifier: "KINTO-local-1",
            encodedContentRuleList: rules) { [weak self] list, _ in
            guard let self = self else { return }
            guard let list = list else { self.retry.isHidden = false; return }
            self.browser.configuration.userContentController.add(list)
            self.localReady = true
#if !KINTO_DISTRIBUTION_CANDIDATE
            if ProcessInfo.processInfo.arguments.contains("--deletion-fixture") {
                // Offline fixture: no real customer session, backend call or deletion.
                let html = """
                <html><body><a id="outside" href="global-stores.html">global</a><a id="inside" href="local-stores.html">local</a><div class="dashboard-header"></div><section id="notifications"><h2></h2></section>
                <div id="kintoReviewsList"><article class="kinto-review-item"><button data-helpful-review="12345678-1234-1234-1234-123456789abc"></button></article></div><script>
                window.__deletionCalls = [];
                window.KintoCustomerSessionV150 = { read: () => ({token: 'synthetic-token'}) };
                window.ensureCustomerPortalSupabase = async () => ({
                  rpc: async (name, args) => {
                    window.__deletionCalls.push({name, args});
                    return {data:{ok:true,status:'pending',request_id:7,requested_at:'2026-01-01'}};
                  }
                });
                </script></body></html>
                """
                self.browser.loadHTMLString(html, baseURL: URL(string: "https://shopkinto.com/dashboard.html"))
                return
            }
#endif
            let start = self.launchTarget ?? URL(string: "https://shopkinto.com/local-stores.html")!
            self.launchTarget = nil
            self.browser.load(URLRequest(url: start))
        }
    }

    @objc private func retryShopping() {
        retry.isHidden = true
        if localReady {
            browser.load(URLRequest(url: URL(string: "https://shopkinto.com/local-stores.html")!))
        } else { startLocalShopping() }
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        guard webView === browser, case .account = mode, (error as NSError).code != NSURLErrorCancelled else { return }
        retry.isHidden = false
        accountBackNavigating = false
        updateAccountBack()
    }
    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        if webView === browser {
            retry.isHidden = true
            accountBackNavigating = false
            updateAccountBack()
        }
    }

    func openPublicStoreLink(_ url: URL) {
        guard case .account = mode, let safe = KintoURLPolicy.publicStoreLink(url) else { return }
        pendingPublicStoreLink = safe
        openPendingPublicStoreLink()
    }
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        if case .account = mode, browser != nil, view.window != nil {
            Logger(subsystem: "com.shopkinto.ios", category: "lifecycle").notice("KINTO_ACCOUNT_VIEW_VISIBLE")
        }
        openPendingPublicStoreLink()
    }
    private func openPendingPublicStoreLink() {
        guard isViewLoaded, view.window != nil,
              presentedViewController == nil,
              navigationController?.presentedViewController == nil,
              let url = pendingPublicStoreLink, browser != nil else { return }
        pendingPublicStoreLink = nil
        browser.load(URLRequest(url: url))
    }
#if !KINTO_DISTRIBUTION_CANDIDATE
    private var invoiceTestState = "initial"
    private var nativeHandoffFixtureStarted = false
    private var nativeHandoffFixturePassedPendingCheck = false
    private var nativeHandoffFixture: Bool {
        ProcessInfo.processInfo.arguments.contains("--native-handoff-test")
    }
#endif
    private var productReview: ProductReviewService?
    private var preparedDraft: WorldOrderHandoff.Draft?
    private var supportTapAt: TimeInterval = 0
    private var supportTapPage: String?
    private let deviceWorld = WKContentWorld.world(name: "KINTO.Device")
    private func deviceNotice(_ text: String, settings: Bool = false) {
        guard presentedViewController == nil else { return }
        let alert = UIAlertController(title: "KINTO", message: text, preferredStyle: .alert)
        if settings {
            alert.addAction(UIAlertAction(title: "الإعدادات", style: .default) { _ in
                if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
            })
        }
        alert.addAction(UIAlertAction(title: "حسناً", style: .cancel))
        present(alert, animated: true)
    }
    private var photoCallback: ((UIImage) -> Void)?
    private func pickImage(camera: Bool, callback: @escaping (UIImage) -> Void) {
        guard presentedViewController == nil else { return }
        let picker = UIImagePickerController()
        picker.delegate = self
        picker.modalPresentationStyle = .fullScreen
        picker.sourceType = camera ? .camera : .photoLibrary
        if camera && UIImagePickerController.isCameraDeviceAvailable(.rear) { picker.cameraDevice = .rear }
        if !camera && traitCollection.userInterfaceIdiom == .pad {
            picker.modalPresentationStyle = .popover
            picker.popoverPresentationController?.sourceView = view
            picker.popoverPresentationController?.sourceRect = CGRect(x:view.bounds.midX,y:view.bounds.midY,width:1,height:1)
        }
        photoCallback = callback
        present(picker, animated: true)
    }
    func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
        photoCallback = nil
        picker.dismiss(animated: true)
    }
    func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey:Any]) {
        let callback = photoCallback
        photoCallback = nil
        picker.dismiss(animated: true) {
            if let image = info[.originalImage] as? UIImage { callback?(image) }
        }
    }
    private func normalizedPhoto(_ image: UIImage, limit: CGFloat) -> UIImage {
        let scale = min(1, limit / max(image.size.width,image.size.height))
        let size = CGSize(width: max(1,image.size.width*scale), height: max(1,image.size.height*scale))
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        return UIGraphicsImageRenderer(size: size,format: format).image { _ in
            image.draw(in: CGRect(origin:.zero,size:size))
        }
    }
    private func reviewPhoto(_ current: URL, camera: Bool) {
        pickImage(camera: camera) { [weak self] image in
            guard let self = self, self.browser.url == current else { return }
            let photo = self.normalizedPhoto(image, limit:320)
            guard let data = photo.jpegData(compressionQuality:0.82) else { return }
            let attach = """
            const field = document.querySelector('#productReviewModal.is-open #reviewCameraInput');
            if(!field || field!==window.kintoPhotoTarget)return false;
            delete window.kintoPhotoTarget;
            const bytes=Uint8Array.from(atob(encoded),x=>x.charCodeAt(0));
            const transfer=new DataTransfer();
            transfer.items.add(new File([bytes],'review.jpg',{type:'image/jpeg'}));
            field.files=transfer.files;
            field.dispatchEvent(new Event('change',{bubbles:true}));
            return true;
            """
            self.browser.callAsyncJavaScript(attach, arguments:["encoded":data.base64EncodedString()], in:nil, in:self.deviceWorld) { [weak self] result in
                if (try? result.get()) as? Bool != true { self?.deviceNotice("تعذّر إرفاق الصورة. أعد فتح التقييم.") }
            }
        }
    }
    private func usePhotoInstead(_ reason: String, callback: @escaping () -> Void) {
        let dialog = UIAlertController(title:"الكاميرا غير متاحة", message:reason, preferredStyle:.alert)
        dialog.addAction(UIAlertAction(title:"اختيار صورة",style:.default) { _ in callback() })
        dialog.addAction(UIAlertAction(title:"إلغاء",style:.cancel))
        present(dialog,animated:true)
    }
    private func barcodeImage(_ deliver: @escaping (String) -> Void) {
        pickImage(camera:false) { [weak self] image in
            guard let self = self, let cg = self.normalizedPhoto(image,limit:2048).cgImage else { return }
            DispatchQueue.global(qos:.userInitiated).async {
                let request = VNDetectBarcodesRequest()
                try? VNImageRequestHandler(cgImage:cg,options:[:]).perform([request])
                let codes = Set((request.results ?? []).compactMap { $0.payloadStringValue }.filter {
                    $0.range(of:"^[A-Za-z0-9._/+ -]{1,128}$",options:.regularExpression) != nil
                })
                DispatchQueue.main.async {
                    if codes.count == 1, let code = codes.first { deliver(code) }
                    else { self.deviceNotice("اختر صورة واضحة لباركود واحد أو أدخل الرقم يدوياً.") }
                }
            }
        }
    }
    private func testAlert() {
        let center = UNUserNotificationCenter.current()
        center.requestAuthorization(options:[.alert,.sound]) { [weak self] allowed,_ in
            DispatchQueue.main.async {
                guard allowed else { self?.deviceNotice("اسمح بالتنبيهات من إعدادات الجهاز.",settings:true); return }
                let content = UNMutableNotificationContent()
                content.title = "KINTO • اختبار محلي"
                content.body = "هذا اختبار عرض فقط. لا يوجد طلب جديد."
                content.userInfo = ["section":"orders"]
                content.sound = .default
                center.add(UNNotificationRequest(identifier:"kinto-local-test",content:content,trigger:UNTimeIntervalNotificationTrigger(timeInterval:3,repeats:false))) { error in
                    if error != nil { DispatchQueue.main.async { self?.deviceNotice("تعذّر جدولة الاختبار.") } }
                }
            }
        }
    }
    private func deviceAction(_ message: WKScriptMessage) {
        let frame = message.frameInfo
        let origin = frame.securityOrigin
        guard case .account = mode, message.webView === browser, message.world == deviceWorld,
              origin.protocol == "https", origin.host == "shopkinto.com", [0,443].contains(origin.port),
              let current = browser.url, KintoURLPolicy.classify(current.absoluteString) == .account,
              let action = message.body as? String, presentedViewController == nil else { return }
        let accountPage = frame.isMainFrame && current.path == "/dashboard.html"
        if accountPage && action == "testAlert" { testAlert(); return }
        let trustedVendorFrame = !frame.isMainFrame && current.path == "/vendor-dashboard.html" &&
            frame.request.url?.path == "/vendor-dashboard-v2.html"
        let role = pushRole(current)
        let trustedStaffFrame = !frame.isMainFrame && current.path == "/external-shipping-shell.html" &&
            (role == "employee" || role == "admin") &&
            frame.request.url?.path == "/" + (role ?? "") + "-dashboard.html"
        if (frame.isMainFrame || trustedVendorFrame || trustedStaffFrame), let role = role, action == "pushLogout" {
            autoPush?.logout(role)
            return
        }
        if accountPage && action == "push" {
#if targetEnvironment(simulator)
            deviceNotice("نسخة المحاكي لا تتصل بخادم إشعارات Apple. استخدم اختبار التنبيه المحلي.")
#else
            chooseOffers()
#endif
            return
        }
        let review = accountPage && action == "reviewPhoto"
        let directory = frame.isMainFrame && ["/","","/index.html","/local-stores.html"].contains(current.path)
        guard review || (action == "scan" && (directory || ["/store.html","/vendor-dashboard.html","/vendor-dashboard-v2.html"].contains(current.path))) else { return }
        let deliver: (String) -> Void = { [weak self] code in
                    guard let self = self, self.browser.url == current else { return }
                    if directory {
                        let searchScript = """
                        const input=document.getElementById('storeSearch') || document.getElementById('kintoV172LocalSearch');
                        if(!input)return;
                        document.getElementById('iosBarcodeResults')?.remove();
                        const box=document.createElement('section');
                        box.id='iosBarcodeResults';
                        box.dir='rtl';
                        box.style.cssText='background:#073e33;color:white;border-radius:12px;padding:12px;display:grid;gap:8px;grid-column:1/-1;width:100%;box-sizing:border-box';
                        const close=document.createElement('button');
                        close.textContent='إغلاق النتائج';close.type='button';close.onclick=()=>box.remove();
                        close.style.cssText='color:white;background:transparent;border:1px solid #bfaa62;min-height:44px;border-radius:10px';
                        const label=document.createElement('div');label.setAttribute('role','status');
                        label.textContent='جاري البحث عن الباركود '+value;
                        box.append(label,close);
                        const host=input.closest('.kinto-v172-search-wrap') || input.closest('.hero-card') || input.parentElement;
                        host.after(box);
                        try {
                         const sb=location.pathname==='/local-stores.html'?await window.ensureKintoSupabase():await window.ensureMainSupabase();
                         const variants=[value];
                         if(/^0[0-9]{12}$/.test(value))variants.push(value.slice(1));
                         const ids=new Map();
                         for(const barcode of variants){
                           const result=await sb.from('local_products').select('id,product_name,store_id,stock_quantity,is_out_of_stock').eq('barcode',barcode).limit(100);
                           if(result.error)throw result.error;
                           for(const p of result.data||[])if(p.id&&p.store_id&&!ids.has(p.id))ids.set(p.id,p);
                           if(ids.size)break;
                         }
                         const stores=new Map();
                         const keys=[...new Set([...ids.values()].map(p=>p.store_id))];
                         for(let i=0;i<keys.length;i+=20){
                           const result=await sb.from('kinto_local_stores_public_v1').select('id,store_name').eq('status','active').in('id',keys.slice(i,i+20));
                           if(result.error)throw result.error;
                           for(const row of result.data||[])stores.set(row.id,row.store_name);
                         }
                         let n=0;
                         for(const p of ids.values()){
                           if(!stores.has(p.store_id))continue;
                           const a=document.createElement('a');
                           a.href='/store.html?'+new URLSearchParams({storeId:p.store_id,productId:p.id});
                           a.textContent=stores.get(p.store_id)+' — '+p.product_name+(p.is_out_of_stock||p.stock_quantity===0?' · نفد المخزون':'');
                           a.style.cssText='color:#ffdf83;padding:12px;text-decoration:underline;overflow-wrap:anywhere';
                           box.insertBefore(a,close);n++;
                         }
                         label.textContent=n?'نتائج الباركود '+value:'ما لقينا منتج مطابق للباركود '+value;
                        } catch {label.textContent='تعذّر البحث عن الباركود. تحقّق من الاتصال وحاول مجدداً.'}
                        """
                        self.browser.callAsyncJavaScript(searchScript, arguments: ["value":code], in: frame, in: .page) { [weak self] result in
                            if case .failure = result { self?.deviceNotice("تعذّر البحث عن الباركود. حاول مجدداً.") }
                        }
                        return
                    }
                    self.browser.callAsyncJavaScript("window.kintoReceiveCode(value)", arguments: ["value":code],
                        in: frame, in: self.deviceWorld, completionHandler: nil)
                }
        guard UIImagePickerController.isSourceTypeAvailable(.camera) else {
            usePhotoInstead(review ? "اختر صورة للمنتج من ألبوم الجهاز." : "اختر صورة فيها باركود واحد لقراءته من الألبوم.") { [weak self] in
                guard let self = self, self.browser.url == current else { return }
                if review { self.reviewPhoto(current,camera:false) }
                else { self.barcodeImage(deliver) }
            }
            return
        }
        AVCaptureDevice.requestAccess(for:.video) { [weak self] allowed in
            DispatchQueue.main.async {
                guard let self = self, self.browser.url == current, self.presentedViewController == nil else { return }
                guard allowed else { self.deviceNotice("اسمح باستخدام الكاميرا من إعدادات الجهاز.",settings:true); return }
                if review { self.reviewPhoto(current,camera:true); return }
                let camera = BarcodeCamera()
                camera.modalPresentationStyle = .fullScreen
                camera.deliver = deliver
                self.present(camera, animated: true)
            }
        }
    }
    private var autoPush: KintoAutoPush?
    private func pushRole(_ url: URL) -> String? {
        switch url.path {
        case "/dashboard.html": return "customer"
        case "/vendor-dashboard.html", "/vendor-dashboard-v2.html": return "vendor"
        case "/employee-dashboard.html": return "employee"
        case "/admin-dashboard.html": return "admin"
        case "/external-shipping-shell.html":
            let screens = URLComponents(url:url,resolvingAgainstBaseURL:false)?.queryItems?.filter { $0.name == "screen" } ?? []
            guard screens.count == 1, let role = screens.first?.value, ["employee","admin"].contains(role) else { return nil }
            return role
        default: return nil
        }
    }

    func refreshAutoPush() { autoPush?.becameActive() }
    func pushResult(_ token: String?) { autoPush?.receivedToken(token) }
    private func chooseOffers() {
        let sheet = UIAlertController(title:"خيارات العروض",message:"إشعارات الطلبات والتقييمات تلقائية عند السماح من إعدادات الآيفون. يمكنك اختيار إشعارات العروض والمتاجر والتخفيضات.",preferredStyle:.alert)
        for (title,value) in [("تفعيل عروض حسابي",true),("إيقاف عروض حسابي",false)] {
            sheet.addAction(UIAlertAction(title:title,style:.default) { [weak self] _ in
                self?.autoPush?.setOffers(value) { [weak self] ok in
                    self?.deviceNotice(ok ? "تم حفظ اختيار العروض." : "لم يتأكد حفظ الاختيار. تحقق من الاتصال وإعدادات الإشعارات.")
                }
            })
        }
        sheet.addAction(UIAlertAction(title:"إلغاء",style:.cancel))
        present(sheet,animated:true)
    }
    private let supportWorld = WKContentWorld.world(name: "KINTO.SupportGesture")
    private var onDraftReady: ((WorldOrderHandoff.Draft) -> Void)?
    init(mode: Mode) { self.mode = mode; super.init(nibName: nil, bundle: nil) }
    required init?(coder: NSCoder) { fatalError("init(coder:) is unsupported") }

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "KINTO"
        view.backgroundColor = .systemBackground
        let config = WKWebViewConfiguration()
        switch mode {
        case .account, .invoiceFixture:
            config.websiteDataStore = .default()
#if !KINTO_DISTRIBUTION_CANDIDATE
            if nativeHandoffFixture || ProcessInfo.processInfo.arguments.contains("--deletion-fixture") { config.websiteDataStore = .nonPersistent() }
#endif
            config.preferences.javaScriptCanOpenWindowsAutomatically = true
            if case .account = mode {
                // Presentation-only CSS for trusted KINTO dashboards in the iOS web view.
                // It does not replace website controls, handlers, or data.
                let compactLayout = #"""
                (() => {
                  if (location.origin !== 'https://shopkinto.com') return;
                  let css = '';
                  const path = location.pathname;
                  if (path === '/vendor-dashboard-v2.html') {
                    if (window !== top) {
                      try { if (top.location.origin !== location.origin || top.location.pathname !== '/vendor-dashboard.html' || top.document.getElementById('vendorFrame')?.contentWindow !== window) return; } catch { return; }
                    }
                    css = `@media (max-width: 640px) {
                  html body .vendor-orders-table-wrap, html body .vendor-orders-table-wrap .vendor-responsive-table,
                  html body #ordersBody, html body #ordersBody > tr {
                    box-sizing:border-box !important; display:block !important;
                    width:100% !important; min-width:0 !important; max-width:100% !important;
                  }
                  html body #ordersBody > tr > td {
                    box-sizing: border-box !important; min-width: 0 !important; max-width: 100% !important;
                    width: 100% !important; font-size: 14px !important; line-height: 1.4 !important;
                    grid-template-columns: minmax(64px, 27%) minmax(0, 1fr) !important;
                    overflow-wrap: break-word !important; word-break: normal !important;
                  }
                  html body #ordersBody > tr > td::before {
                    font-size: 12px !important; line-height: 1.4 !important; word-break: normal !important; overflow-wrap: normal !important;
                  }
                  html body #ordersBody > tr > td:is([data-label="رقم الطلب"],[data-label="الشحن"],[data-label="الحالة"],[data-label="توصيل مجاني"],[data-label="الإجراء"],[colspan]) {
                    display:flex !important; flex-direction:column !important; align-items:stretch !important;
                    width:100% !important; gap:6px !important;
                  }
                  html body #ordersBody > tr > td[colspan]::before { display:none !important; }
                  html body #ordersBody [data-vendor-shipping-editor],
                  html body #ordersBody [data-vendor-shipping-snapshot],
                  html body #ordersBody td[data-label="الحالة"] > div {
                    box-sizing:border-box !important; width:100% !important; min-width:0 !important; max-width:100% !important;
                    margin-inline:0 !important; padding:8px !important;
                  }
                  html body #ordersBody [data-vendor-shipping-editor] > div:first-child {
                    display:grid !important; grid-template-columns:minmax(0,1fr) !important; gap:8px !important;
                  }
                  html body #ordersBody [data-vendor-shipping-editor] > div { min-width:0 !important; flex-wrap:wrap !important; gap:8px !important; }
                  html body #ordersBody [data-vendor-shipping-editor] label,
                  html body #ordersBody .vendor-handoff-deduction label {
                    display:flex !important; flex-wrap:wrap !important; align-items:center !important; gap:6px !important;
                    font-size:13px !important; white-space:normal !important; word-break:normal !important;
                  }
                  html body #ordersBody :is(select,input:not([type="checkbox"]):not([type="radio"]),button) {
                    box-sizing:border-box !important; min-width:0 !important; max-width:100% !important; min-height:44px !important;
                    font-size:16px !important; line-height:1.3 !important; white-space:normal !important;
                    word-break:normal !important; overflow-wrap:normal !important;
                  }
                  html body #ordersBody select { width:100% !important; text-overflow:ellipsis !important; }
                  html body #ordersBody [data-vendor-shipping-editor] input[data-role="fee"] { flex:1 1 100px !important; width:100% !important; }
                  html body #ordersBody [data-vendor-shipping-editor] input[type="checkbox"] { flex:0 0 auto !important; width:20px !important; height:20px !important; }
                  html body #ordersBody [data-vendor-shipping-editor] button,
                  html body #ordersBody td[data-label="الإجراء"] button { flex:1 1 120px !important; }
                  html body #ordersBody .vendor-handoff-deduction { flex-wrap:wrap !important; align-items:center !important; gap:8px !important; }
                }`;
                  } else if (['/employee-dashboard.html','/admin-dashboard.html'].includes(path)) {
                    if (window !== top) {
                      try {
                        const screen = new URLSearchParams(top.location.search).getAll('screen');
                        if (top.location.origin !== location.origin || top.location.pathname !== '/external-shipping-shell.html' ||
                            screen.length !== 1 || path !== '/' + screen[0] + '-dashboard.html' || top.document.getElementById('app')?.contentWindow !== window) return;
                      } catch { return; }
                    }
                    css = `@media (max-width: 640px) {
                  html body #ordersPanel, html body #ordersListPanel { min-width:0 !important; max-width:100% !important; }
                  html body #ordersPanel #pipelineOrdersBody td { font-size:13px !important; line-height:1.4 !important; }
                  html body #ordersPanel #pipelineOrdersBody td :is(input,select,button,.btn) { min-height:44px !important; max-width:100% !important; min-width:0 !important; font-size:16px !important; }
                  html body #ordersListPanel .table-wrap { width:100% !important; max-width:100% !important; overflow-x:auto !important; -webkit-overflow-scrolling:touch; }
                  html body #ordersListPanel .table-wrap table { min-width:1400px !important; table-layout:fixed !important; }
                  html body #ordersListPanel td :is(input,select,button) { min-height:40px !important; font-size:16px !important; }
                }
                @media (max-width: 380px) {
                  html body #ordersPanel #pipelineOrdersBody tr { grid-template-columns:minmax(0,1fr) !important; }
                  html body #ordersPanel #pipelineOrdersBody td.order-branch { grid-area:auto !important; }
                }`;
                  }
                  if (!css || document.getElementById('kinto-ios-compact-layout')) return;
                  const style = document.createElement('style');
                  style.id = 'kinto-ios-compact-layout';
                  style.textContent = css;
                  (document.head || document.documentElement).appendChild(style);
                })();
                """#
                config.userContentController.addUserScript(WKUserScript(
                    source: compactLayout, injectionTime: .atDocumentEnd, forMainFrameOnly: false, in: deviceWorld))
                var deviceScript = """
                (() => {
                  if (location.origin !== 'https://shopkinto.com') return;
                  const directory = window===top && ['/','/index.html','/local-stores.html'].includes(location.pathname);
                  const store = location.pathname === '/store.html';
                  const vendor = ['/vendor-dashboard.html','/vendor-dashboard-v2.html'].includes(location.pathname);
                  const vendorPush = (()=>{try{return location.pathname==='/vendor-dashboard-v2.html' &&
                    (window===top || (top.location.origin===location.origin && top.location.pathname==='/vendor-dashboard.html' &&
                    top.document.getElementById('vendorFrame')?.contentWindow===window))}catch{return false}})();
                  const staff = (()=>{try{
                    if(!['/employee-dashboard.html','/admin-dashboard.html'].includes(location.pathname))return false;
                    if(window===top)return true;
                    const screen=new URLSearchParams(top.location.search).getAll('screen');
                    return top.location.origin===location.origin && top.location.pathname==='/external-shipping-shell.html' &&
                      screen.length===1 && ['employee','admin'].includes(screen[0]) && location.pathname==='/'+screen[0]+'-dashboard.html' &&
                      top.document.getElementById('app')?.contentWindow===window;
                  }catch{return false}})();
                  const customer = location.pathname === '/dashboard.html' && window === top &&
                    ![...new URLSearchParams(location.search).keys()].some(x => /^viewedby$/i.test(x));
                  const post = x => window.webkit.messageHandlers.kintoDevice.postMessage(x);
                  const byId = id => document.getElementById(id);
                  function append(input,id,title) {
                    if (!input || byId(id)) return;
                    const b = document.createElement('button');
                    b.id=id; b.type='button'; b.textContent=title;
                    b.style.cssText='min-height:44px;padding:7px 10px;border:1px solid #bca254;border-radius:12px;background:#073e33;color:white;font:inherit';
                    input.after(b);
                  }
                  const directoryId = location.pathname==='/local-stores.html'?'storeSearch':'kintoV172LocalSearch';
                  const requested=new URLSearchParams((vendorPush||staff) && window!==top?top.location.search:location.search).get('notice');
                  const panels={admin:'kintoAdminNoticePanelV430',orders:'kintoOrderNoticePanelV430',prices:'kintoPricePanel',stores:'kintoFollowPanel'};
                  let selected=false;
                  const paint=()=>{
                    if(directory) append(byId(directoryId),'iosDirectoryScan','📷 مسح باركود منتج');
                    if(customer && !selected && Object.prototype.hasOwnProperty.call(panels,requested)){
                      const tab=document.querySelector('#kintoNoticeSubtabsV430 button[aria-controls="'+panels[requested]+'"]');
                      if(tab){selected=true;tab.click()}
                    }
                    if(store) append(byId('mwGlobalStoreSearchBtn'),'iosStoreScan','مسح');
                    if(vendor) append(byId('productBarcode'),'iosProductScan','مسح الباركود');
                    if(customer) append(byId('notifications')?.querySelector('.panel-head,h2') || byId('notificationsContainer'),'iosNotify','خيارات العروض');
                    if(!selected && vendorPush && requested==='admin' && byId('vendorTabBtn-notifications')) {
                      selected=true;byId('vendorTabBtn-notifications').click();
                    }
                    if(!selected && staff && location.pathname==='/employee-dashboard.html' && requested==='messages' && byId('messageBell')){
                      selected=true;byId('messageBell').click();
                    }
                    if(customer && window.__kintoLocalTesting) append(byId('iosNotify'),'iosLocalTest','تجربة تنبيه محلي بعد ٣ ثوانٍ');
                  };
                  if(!directory && !store && !vendor && !customer && !staff) return;
                  paint();
                  new MutationObserver(list=>{if(list.some(c=>c.addedNodes.length))paint()}).observe(document,{subtree:true,childList:true});
                  const ids=directory?{iosDirectoryScan:directoryId}:store?{iosStoreScan:'mwGlobalStoreSearchInput'}:
                    vendor?{vendorProductCameraBtn:'vendorSmartProductSearch',vendorOrderCameraBtn:'vendorOrderSmartSearch',iosProductScan:'productBarcode'}:{};
                  let pending;
                  document.addEventListener('click',e=>{
                    if(!e.isTrusted)return;
                    const control=e.target.closest?.('button,a');
                    if(control && ((customer && control.id==='customerLogoutBtn') ||
                       (staff && control.matches('.logout-link,button[onclick^="employeeVerifiedLogout"]')) ||
                       (vendorPush && control.matches('button[onclick="vendorLogout()"]'))))post('pushLogout');
                    const b=e.target.closest?.('button');
                    if(!b)return;
                    if(customer && b.id==='reviewCameraBtn' && byId('reviewCameraInput')){
                      e.preventDefault(); e.stopImmediatePropagation();
                      window.kintoPhotoTarget=byId('reviewCameraInput');
                      post('reviewPhoto'); return;
                    }
                    if(customer && b.id==='iosLocalTest'){post('testAlert');return}
                    if(customer && b.id==='iosNotify'){post('push');return}
                    if(!Object.prototype.hasOwnProperty.call(ids,b.id))return;
                    const input=byId(ids[b.id]);
                    if(!input)return;
                    e.preventDefault(); e.stopImmediatePropagation();
                    pending=input;
                    post('scan');
                  },true);
                  window.kintoReceiveCode=code=>{
                    const input=pending; pending=null;
                    if(!input?.isConnected || typeof code!=='string' || !code || code.length>128)return;
                    input.value=code;
                    input.dispatchEvent(new Event('input',{bubbles:true}));
                    input.dispatchEvent(new Event('change',{bubbles:true}));
                    if(store)byId('mwGlobalStoreSearchBtn')?.click();
                    else if(input.id!=='productBarcode')input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
                  };
                })();
                """
#if targetEnvironment(simulator)
                deviceScript = "window.__kintoLocalTesting=true;" + deviceScript
#endif
                config.userContentController.add(self, contentWorld: deviceWorld, name: "kintoDevice")
                config.userContentController.addUserScript(WKUserScript(source: deviceScript,
                    injectionTime: .atDocumentStart, forMainFrameOnly: false, in: deviceWorld))
                let script = """
                (() => {
                  if (location.origin !== 'https://shopkinto.com') return;
                  // Review and share controls run in the isolated support world.
                  const send = value => window.webkit.messageHandlers.kintoSupportTap.postMessage(value);
                  function decorateReviews() {
                    document.querySelectorAll('#kintoReviewsList .kinto-review-item [data-helpful-review]').forEach(anchor => {
                      const id = anchor.dataset.helpfulReview;
                      const item = anchor.closest('.kinto-review-item');
                      if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id) ||
                          item.querySelector('[data-kinto-report]')) return;
                      const button = document.createElement('button');
                      button.type = 'button';
                      button.dataset.kintoReport = id;
                      button.style.cssText = 'min-height:44px;padding:8px 14px;margin:4px;border:1px solid #953626;border-radius:12px;background:white;color:#822516;font:inherit';
                      button.textContent = 'إبلاغ عن التقييم أو الصورة';
                      button.addEventListener('click', event => {
                        if (!event.isTrusted) return;
                        event.stopPropagation();
                        send('report:' + id);
                      });
                      anchor.after(button);
                    });
                  }
                  new MutationObserver(changes => {
                    if (changes.some(change => change.addedNodes.length)) decorateReviews();
                  }).observe(document,{childList:true,subtree:true});
                  decorateReviews();
                  document.addEventListener('click', event => {
                    if (!event.isTrusted) return;
                    const b = event.target.closest?.('[data-share-store-id],#kintoStoreShareButton,[data-share-product-id]');
                    if (!b) return;
                    const store = b.dataset.shareStoreId || b.closest('.local-v3-card')?.dataset.productStoreId ||
                      new URLSearchParams(location.search).get('storeId');
                    const product = b.dataset.shareProductId;
                    const valid = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(id);
                    if (!valid(store) || (b.hasAttribute('data-share-product-id') && !valid(product))) return;
                    const compact = id => {
                      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id||'')) return '';
                      const bytes=id.split('-').join('').match(/../g).map(x=>String.fromCharCode(parseInt(x,16))).join('');
                      return btoa(bytes).split('+').join('-').split('/').join('_').split('=')[0];
                    };
                    const compactStore=compact(store),compactProduct=product?compact(product):'';
                    const shortened=compactStore&&(!product||compactProduct);
                    const url = new URL(shortened ? 'https://shopkinto.com/'+(product?'p/'+compactProduct:'s/'+compactStore) : 'https://shopkinto.com/store.html');
                    if (!shortened) {
                      url.searchParams.set('storeId', store);
                      if (product) url.searchParams.set('productId', product);
                    }
                    event.preventDefault();
                    event.stopImmediatePropagation();
                    send('share:' + url.href);
                  }, true);
                  document.addEventListener('click', e => {
                    if (!e.isTrusted || !e.target || typeof e.target.closest !== 'function') return;
                    if (!e.target.closest('#kinto-support-v1-panel .kinto-support-choice')) return;
                    window.webkit.messageHandlers.kintoSupportTap.postMessage('support-tap');
                  }, true);
                })();
                """
                // The account menu is built dynamically by the trusted storefront.
                // Keep synthetic session injection strictly outside the release build.
                if let file = Bundle.main.url(forResource: "ios-deletion-candidate", withExtension: "js"),
                   let candidate = try? String(contentsOf: file, encoding: .utf8) {
                    var mount = "\nwindow.KintoDeletionCandidate.bindAccountMenu();"
#if !KINTO_DISTRIBUTION_CANDIDATE
                    if ProcessInfo.processInfo.arguments.contains("--deletion-fixture") {
                        mount = "\nwindow.KintoDeletionCandidate.bindAccountMenu(true);"
                    }
#endif
                    config.userContentController.addUserScript(WKUserScript(
                        source: candidate + mount, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
                }
                // Hide only the retired floating product-request shortcut on
                // the trusted global-store directory. Keep all shopping paths.
                let hideRetiredGlobalShortcut = """
                (() => {
                  if (location.origin !== 'https://shopkinto.com' ||
                      location.pathname !== '/global-stores.html') return;
                  const style = document.createElement('style');
                  style.textContent = 'a.floating-order[href="index.html?openOrder=1"] { display: none !important; }';
                  (document.head || document.documentElement).appendChild(style);
                })();
                """
                config.userContentController.addUserScript(WKUserScript(
                    source: hideRetiredGlobalShortcut, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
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
#if !targetEnvironment(simulator)
        if case .account = mode { autoPush = KintoAutoPush(web:browser); autoPush?.becameActive() }
#endif
        browser.uiDelegate = self
        if case .account = mode { browser.allowsBackForwardNavigationGestures = false }
        else { browser.allowsBackForwardNavigationGestures = true }
        browser.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(browser)
        retry.isHidden = true
        retry.setTitle("تعذّر الاتصال · إعادة فتح المتاجر", for: .normal)
        retry.backgroundColor = .systemBackground
        retry.layer.cornerRadius = 12
        retry.translatesAutoresizingMaskIntoConstraints = false
        retry.addTarget(self, action: #selector(retryShopping), for: .touchUpInside)
        view.addSubview(retry)
        NSLayoutConstraint.activate([
            retry.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            retry.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            retry.heightAnchor.constraint(greaterThanOrEqualToConstant: 52),
            retry.widthAnchor.constraint(equalTo: view.safeAreaLayoutGuide.widthAnchor, multiplier: 0.9)
        ])
        var browserTop = view.safeAreaLayoutGuide.topAnchor
        if case .account = mode {
            installAccountBackBar()
            browserTop = accountBackBar.bottomAnchor
        }
        NSLayoutConstraint.activate([
            browser.topAnchor.constraint(equalTo: browserTop),
            browser.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor),
            browser.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            browser.trailingAnchor.constraint(equalTo: view.trailingAnchor)
        ])
        switch mode {
        case .account:
#if !KINTO_DISTRIBUTION_CANDIDATE
            if ProcessInfo.processInfo.arguments.contains("--deletion-fixture") {
                startLocalShopping()
            } else if nativeHandoffFixture {
                browser.loadHTMLString("<html><body>synthetic account</body></html>", baseURL: URL(string: "https://shopkinto.com/__native_handoff_fixture"))
            } else {
                startLocalShopping()
            }
#else
            startLocalShopping()
#endif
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
            // Global-store ordering is deferred until live retailer pricing is verified.
            // Browsing remains isolated from the customer's KINTO session.
            let browsingOnly = UIBarButtonItem(title: "التصفح فقط", style: .plain, target: nil, action: nil)
            browsingOnly.isEnabled = false
            navigationItem.rightBarButtonItem = browsingOnly
#if !KINTO_DISTRIBUTION_CANDIDATE
            if nativeHandoffFixture {
                browser.loadHTMLString("<html><body>synthetic retailer</body></html>", baseURL: url)
            } else { browser.load(URLRequest(url: url)) }
#else
            browser.load(URLRequest(url: url))
#endif
            installRetailerSupportButton()
        }
    }

    // Only the top-level trusted KINTO page can display website dialogs.
    // Retailer and embedded content cannot prompt for customer information.
    private func canShowAccountDialog(_ webView: WKWebView, frame: WKFrameInfo) -> Bool {
        guard case .account = mode, webView === browser, frame.isMainFrame,
              frame.securityOrigin.protocol.lowercased() == "https",
              frame.securityOrigin.host.lowercased() == "shopkinto.com",
              frame.securityOrigin.port == 0 || frame.securityOrigin.port == 443,
              let page = browser.url?.absoluteString, KintoURLPolicy.classify(page) == .account,
              viewIfLoaded?.window != nil, presentedViewController == nil else { return false }
        return true
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        guard canShowAccountDialog(webView, frame: frame) else { completionHandler(); return }
        let alert = UIAlertController(title: "KINTO", message: String(message.prefix(2000)), preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "حسنًا", style: .default) { _ in completionHandler() })
        present(alert, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        guard canShowAccountDialog(webView, frame: frame) else { completionHandler(false); return }
        let alert = UIAlertController(title: "KINTO", message: String(message.prefix(2000)), preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "إلغاء", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "تأكيد", style: .default) { _ in completionHandler(true) })
        present(alert, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String,
                 defaultText: String?, initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping (String?) -> Void) {
        guard canShowAccountDialog(webView, frame: frame) else { completionHandler(nil); return }
        let alert = UIAlertController(title: "KINTO", message: String(prompt.prefix(2000)), preferredStyle: .alert)
        alert.addTextField { $0.text = defaultText.map { String($0.prefix(1000)) } }
        alert.addAction(UIAlertAction(title: "إلغاء", style: .cancel) { _ in completionHandler(nil) })
        alert.addAction(UIAlertAction(title: "تأكيد", style: .default) { [weak alert] _ in
            completionHandler(alert?.textFields?.first?.text)
        })
        present(alert, animated: true)
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        if message.name == "kintoDevice" { deviceAction(message); return }
        guard case .account = mode, message.name == "kintoSupportTap",
              message.webView === browser, message.frameInfo.isMainFrame,
              message.world == supportWorld, let action = message.body as? String,
              message.frameInfo.securityOrigin.protocol.lowercased() == "https",
              message.frameInfo.securityOrigin.host.lowercased() == "shopkinto.com",
              message.frameInfo.securityOrigin.port == 0 || message.frameInfo.securityOrigin.port == 443,
              let current = browser.url?.absoluteString,
              KintoURLPolicy.classify(current) == .account else { return }
        if action.hasPrefix("report:"), let id = UUID(uuidString: String(action.dropFirst(7))) {
            showReport(id)
            return
        }
        if action.hasPrefix("share:"), let url = URL(string: String(action.dropFirst(6))),
           let safe = KintoURLPolicy.publicStoreLink(url), presentedViewController == nil {
            let sheet = UIActivityViewController(activityItems: [safe], applicationActivities: nil)
            sheet.popoverPresentationController?.sourceView = view
            sheet.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
            present(sheet, animated: true)
            return
        }
        guard action == "support-tap" else { return }
        supportTapAt = ProcessInfo.processInfo.systemUptime
        supportTapPage = current
    }

    private func showReport(_ id: UUID) {
        guard presentedViewController == nil else { return }
        let address = "support@shopkinto.com"
        let subject = "KINTO review " + id.uuidString.lowercased()
        let alert = UIAlertController(title: "إبلاغ الإدارة", message: "اختر السبب ثم أرسل الرسالة إلى " + address + " من تطبيق البريد. يمكنك طلب حظر الكاتب. لا ترفق معلومات شخصية.", preferredStyle: .alert)
        for reason in ["تعليق مسيء", "صورة مسيئة", "إزعاج أو طلب حظر الكاتب", "سبب آخر"] {
            alert.addAction(UIAlertAction(title: reason, style: .default) { [weak self] _ in
                var mail = URLComponents()
                mail.scheme = "mailto"
                mail.path = address
                mail.queryItems = [URLQueryItem(name: "subject", value: subject), URLQueryItem(name: "body", value: reason)]
                guard let url = mail.url else { return }
                UIApplication.shared.open(url, options: [:]) { opened in
                    if !opened { self?.reportFallback(address, subject + " — " + reason) }
                }
            })
        }
        alert.addAction(UIAlertAction(title: "نسخ بيانات البلاغ للإرسال يدوياً", style: .default) { _ in
            UIPasteboard.general.string = address + " — " + subject
        })
        alert.addAction(UIAlertAction(title: "إلغاء", style: .cancel))
        present(alert, animated: true)
    }

    private func reportFallback(_ address: String, _ text: String) {
        let alert = UIAlertController(title: "لم يُرسل البلاغ", message: "تعذّر فتح البريد. أرسل رقم التقييم والسبب إلى " + address + " من بريدك.", preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "نسخ العنوان والبلاغ", style: .default) { _ in
            UIPasteboard.general.string = address + " — " + text
        })
        alert.addAction(UIAlertAction(title: "إغلاق", style: .cancel))
        present(alert, animated: true)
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
#if !KINTO_DISTRIBUTION_CANDIDATE
        guard nativeHandoffFixture else { return }
        guard presentedViewController == nil else { return }
        let retailer = BrowserController(mode: .retailer(url))
        retailer.onDraftReady = { [weak self, weak retailer] draft in
            guard let self = self, let retailer = retailer else { return }
            self.transferDraftForReview(draft, from: retailer)
        }
        let panel = UINavigationController(rootViewController: retailer)
        present(panel, animated: true)
#endif
    }

    private func installRetailerSupportButton() {
        let button = RetailerSupportButton(type: .custom)
        button.backgroundColor = UIColor(red: 0x25 / 255.0, green: 0xD3 / 255.0, blue: 0x66 / 255.0, alpha: 1)
        button.layer.cornerRadius = 22
        button.layer.borderWidth = 1
        button.layer.borderColor = UIColor(red: 0xDA / 255.0, green: 0xBF / 255.0, blue: 0x76 / 255.0, alpha: 1).cgColor
        button.accessibilityLabel = "مساعدة KINTO عبر واتساب"
        button.translatesAutoresizingMaskIntoConstraints = false
        button.addTarget(self, action: #selector(openRetailerSupport(_:)), for: .touchUpInside)
        view.addSubview(button)
        NSLayoutConstraint.activate([
            button.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor, constant: 12),
            button.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -20),
            button.widthAnchor.constraint(equalToConstant: 44),
            button.heightAnchor.constraint(equalToConstant: 44)
        ])
    }

    @objc private func openRetailerSupport(_ sender: UIButton) {
        guard case .retailer = mode, sender.isEnabled else { return }
        sender.isEnabled = false
        RetailerSupportLoader.shared.load { [weak self, weak sender] url in
            sender?.isEnabled = true
            guard let self = self, self.viewIfLoaded?.window != nil else { return }
            guard let url = url else {
                let alert = UIAlertController(title: "الدعم غير متاح", message: "تعذر فتح واتساب الآن. حاول لاحقاً.", preferredStyle: .alert)
                alert.addAction(UIAlertAction(title: "حسناً", style: .cancel))
                self.present(alert, animated: true)
                return
            }
            self.openExternal(url)
        }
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

    // A native back target independent of the mobile website's hidden header.
    // History is limited to trusted pages in the current shopping/staff context.
    private func accountBackAction() -> KintoURLPolicy.AccountBackAction {
        guard case .account = mode, let current = browser?.url else { return .none }
        let previous = browser.canGoBack ? browser.backForwardList.backItem?.url : nil
        return KintoURLPolicy.accountBackAction(current: current, previous: previous)
    }

    private func installAccountBackBar() {
        accountBackBar.translatesAutoresizingMaskIntoConstraints = false
        accountBackBar.backgroundColor = UIColor(red: 10/255, green: 47/255, blue: 35/255, alpha: 1)
        accountBackBar.isHidden = true
        accountBackButton.translatesAutoresizingMaskIntoConstraints = false
        accountBackButton.semanticContentAttribute = .forceRightToLeft
        accountBackButton.setTitle("رجوع", for: .normal)
        accountBackButton.setImage(UIImage(systemName: "chevron.right"), for: .normal)
        accountBackButton.tintColor = UIColor(red: 247/255, green: 213/255, blue: 104/255, alpha: 1)
        accountBackButton.setTitleColor(accountBackButton.tintColor, for: .normal)
        accountBackButton.titleLabel?.font = .systemFont(ofSize: 16, weight: .semibold)
        accountBackButton.accessibilityLabel = "رجوع إلى الصفحة السابقة"
        accountBackButton.addTarget(self, action: #selector(goBackInAccount), for: .touchUpInside)
        accountBackBar.addSubview(accountBackButton)
        view.addSubview(accountBackBar)
        let height = accountBackBar.heightAnchor.constraint(equalToConstant: 0)
        accountBackHeight = height
        NSLayoutConstraint.activate([
            accountBackBar.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            accountBackBar.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor),
            accountBackBar.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor),
            height,
            accountBackButton.trailingAnchor.constraint(equalTo: accountBackBar.trailingAnchor, constant: -12),
            accountBackButton.centerYAnchor.constraint(equalTo: accountBackBar.centerYAnchor),
            accountBackButton.widthAnchor.constraint(greaterThanOrEqualToConstant: 88),
            accountBackButton.heightAnchor.constraint(equalToConstant: 44)
        ])
        // Explicit edge gestures work even when a shared link has no WebKit history.
        // Only enabled when the scoped native Back button has a valid destination.
        for edge in [UIRectEdge.left, .right] {
            let recognizer = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(accountEdgeBack(_:)))
            recognizer.edges = edge
            recognizer.isEnabled = false
            browser.addGestureRecognizer(recognizer)
            browser.scrollView.panGestureRecognizer.require(toFail: recognizer)
            accountBackGestures.append(recognizer)
        }
        accountBackObservations = [
            browser.observe(\.canGoBack, options: [.new]) { [weak self] _, _ in
                DispatchQueue.main.async { self?.updateAccountBack() }
            },
            browser.observe(\.url, options: [.new]) { [weak self] _, _ in
                DispatchQueue.main.async { self?.updateAccountBack() }
            }
        ]
        updateAccountBack()
    }

    private func updateAccountBack() {
        guard case .account = mode, accountBackHeight != nil else { return }
        let show = accountBackAction() != .none
        accountBackBar.isHidden = !show
        accountBackHeight?.constant = show ? 44 : 0
        accountBackButton.isEnabled = show && !accountBackNavigating
        for gesture in accountBackGestures {
            // Don't toggle a recognizer while conveying an unchanged decision.
            let enabled = show && !accountBackNavigating
            if gesture.isEnabled != enabled { gesture.isEnabled = enabled }
        }
    }

    @objc private func accountEdgeBack(_ recognizer: UIScreenEdgePanGestureRecognizer) {
        guard recognizer.state == .ended else { return }
        let travel = recognizer.translation(in: browser)
        let horizontal = recognizer.edges == .right ? -travel.x : travel.x
        guard horizontal > 45, horizontal > abs(travel.y) else { return }
        goBackInAccount()
    }

    @objc private func goBackInAccount() {
        guard !accountBackNavigating, presentedViewController == nil else { return }
        switch accountBackAction() {
        case .none: return
        case .history: browser.goBack()
        case .directory:
            browser.load(URLRequest(url: URL(string: "https://shopkinto.com/local-stores.html")!))
        }
        // Same-document WebKit history (e.g. product dialog) need not commit.
        accountBackNavigating = true
        updateAccountBack()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self] in
            self?.accountBackNavigating = false
            self?.updateAccountBack()
        }
    }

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
            case .failure(let error):
                let reason: String
                if let failure = error as? ProductReviewService.Failure {
                    switch failure {
                    case .unavailable(.product): reason = "تعذر قراءة بيانات المنتج أو خياراته من المتجر."
                    case .unavailable(.pricing): reason = "تعذر تحميل إعدادات التسعير. تحقق من الاتصال وحاول مجددًا."
                    case .unavailable(.calculation): reason = "تعذر حساب السعر. حاول مجددًا."
                    case .unavailable(.recheck): reason = "تعذر التحقق من ثبات المنتج وخياراته. راجعها وحاول مجددًا."
                    }
                } else { reason = "تعذر التحقق من المنتج أو سعره. حاول مجددًا." }
                let alert = UIAlertController(title: "مراجعة المنتج", message: reason, preferredStyle: .alert)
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
                alert.addAction(UIAlertAction(title: "تأكيد ومتابعة الطلب", style: .default) { [weak self, weak alert] _ in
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
                guard let draft = self.preparedDraft, let handoff = self.onDraftReady else {
                    self.showDraftMessage("تعذر فتح صفحة مراجعة الطلب. حاول مجدداً.")
                    return
                }
                handoff(draft)
            } catch {
                self.showDraftMessage("تعذر تجهيز المسودة. راجع المنتج وخياراته وأعد المحاولة.")
            }
        }
    }

    private func transferDraftForReview(_ draft: WorldOrderHandoff.Draft, from retailer: BrowserController) {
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

    private func showDraftMessage(_ message: String) {
        let alert = UIAlertController(title: "مراجعة المنتج", message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "حسنًا", style: .cancel))
        present(alert, animated: true)
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url ?? (action.targetFrame == nil ? URL(string: "about:blank") : nil) else { decisionHandler(.cancel); return }
        if case .account = mode, ["global-stores.html","global-order-review.html"].contains(url.lastPathComponent.lowercased()) {
            decisionHandler(.cancel)
            return
        }
#if !KINTO_DISTRIBUTION_CANDIDATE
        if nativeHandoffFixture && url.path == "/dashboard.html" {
            let fragment = URLComponents(url: url, resolvingAgainstBaseURL: false)?.fragment ?? ""
            let raw = fragment.hasPrefix("draft=") ? String(fragment.dropFirst(6)) : ""
            let obj = (try? JSONSerialization.jsonObject(with: Data(raw.utf8))) as? [String: Any]
            let items = obj?["items"] as? [[String: Any]]
            let ok = nativeHandoffFixturePassedPendingCheck &&
                obj?["requestKey"] as? String == "12345678-1234-4234-8234-123456789abc" &&
                items?.count == 1 && items?.first?["title"] as? String == "Synthetic Product"
            decisionHandler(.cancel)
            recordNativeHandoffFixture(ok ? "PASS" : "FAIL: native handoff payload")
            return
        }
#endif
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
        if ProcessInfo.processInfo.arguments.contains("--deletion-fixture"), case .account = mode {
            runDeletionFixture()
        }
        if nativeHandoffFixture, case .account = mode, !nativeHandoffFixtureStarted {
            nativeHandoffFixtureStarted = true
            runNativeHandoffFixture()
        }
        if case .invoiceFixture = mode {
            invoiceTestState = "fixture loaded"
            DispatchQueue.main.asyncAfter(deadline: .now() + 15) { self.recordInvoiceTimeout() }
            webView.evaluateJavaScript("const p=window.open('', '_blank'); if(p){p.document.open();p.document.write('<html><head></head><body><div class=invoice><div class=invoice-head>KINTO SYNTHETIC INVOICE</div></div></body></html>');p.document.close();}")
        }
    }

    private func runDeletionFixture() {
        // Bypass the consent dialog only in synthetic tests; actual users see confirmation.
        let click = """
        (() => {
          window.confirm = () => true;
          const button = document.querySelector('[data-kinto-delete-account] button');
          if (!button) return false;
          button.click();
          return true;
        })()
        """
        browser.evaluateJavaScript(click) { result, error in
            guard error == nil, (result as? Bool) == true else {
                self.recordDeletionFixture("FAIL: missing button"); return
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) {
                let check = """
                (() => {
                  const status = document.querySelector('[data-kinto-delete-account] [role=status]');
                  const call = window.__deletionCalls && window.__deletionCalls[0];
                  return Boolean(document.getElementById('iosLocalTest') && document.getElementById('iosNotify') && document.querySelectorAll('[data-kinto-report]').length === 1 && getComputedStyle(document.querySelector('#outside')).display === 'none' &&
                    getComputedStyle(document.querySelector('#inside')).display !== 'none' &&
                    status && status.textContent.includes('لم يُحذف الحساب بعد') &&
                    window.__deletionCalls.length === 1 &&
                    call.name === 'kinto_ios_request_account_deletion_v1' &&
                    call.args.p_session_token === 'synthetic-token');
                })()
                """
                self.browser.evaluateJavaScript(check) { result, error in
                    self.recordDeletionFixture(error == nil && (result as? Bool) == true ? "PASS" : "FAIL: receipt")
                }
            }
        }
    }

    private func recordDeletionFixture(_ result: String) {
        let directory = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        try? result.write(to: directory.appendingPathComponent("deletion-result.txt"), atomically: true, encoding: .utf8)
    }

    private func runNativeHandoffFixture() {
        let sampleURL = URL(string: "https://www.trendyol.com/fixture-p-123456")!
        let draft = WorldOrderHandoff.Draft(url: sampleURL.absoluteString, title: "Synthetic Product",
            image: "", price: "1000", size: "L", color: "Black",
            requestKey: "12345678-1234-4234-8234-123456789abc", quantity: 1,
            optionsConfirmed: true, fixture: false)
        // Never contact a real server. WKWebView uses synthetic HTML and a nonpersistent store.
        browser.evaluateJavaScript("sessionStorage.setItem('kinto_world_review_draft_v1','existing'); true") { _, error in
            guard error == nil else { self.recordNativeHandoffFixture("FAIL: seed pending"); return }
            self.openRetailer(sampleURL)
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
                guard let nav = self.presentedViewController as? UINavigationController,
                      let retailer = nav.viewControllers.first as? BrowserController,
                      let handoff = retailer.onDraftReady else {
                    self.recordNativeHandoffFixture("FAIL: retailer not presented"); return
                }
                handoff(draft)
                DispatchQueue.main.asyncAfter(deadline: .now() + 1) {
                    guard let alert = retailer.presentedViewController as? UIAlertController else {
                        self.recordNativeHandoffFixture("FAIL: pending was not blocked"); return
                    }
                    self.nativeHandoffFixturePassedPendingCheck = true
                    alert.dismiss(animated: false) {
                        self.browser.evaluateJavaScript("sessionStorage.removeItem('kinto_world_review_draft_v1'); true") { _, error in
                            guard error == nil else { self.recordNativeHandoffFixture("FAIL: pending cleanup"); return }
                            handoff(draft)
                        }
                    }
                }
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 20) {
            let file = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("native-handoff-result.txt")
            if !FileManager.default.fileExists(atPath: file.path) { self.recordNativeHandoffFixture("FAIL: timeout") }
        }
    }

    private func recordNativeHandoffFixture(_ result: String) {
        let directory = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        try? result.write(to: directory.appendingPathComponent("native-handoff-result.txt"), atomically: true, encoding: .utf8)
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

final class BarcodeCamera: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
    let session = AVCaptureSession()
    let queue = DispatchQueue(label: "com.shopkinto.camera")
    var preview: AVCaptureVideoPreviewLayer?
    var deliver: ((String) -> Void)?
    private var done = false

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        let cancel = UIButton(type: .system)
        cancel.setTitle("إغلاق الماسح", for: .normal)
        cancel.backgroundColor = .systemBackground
        cancel.layer.cornerRadius = 12
        cancel.addTarget(self, action: #selector(closeCamera), for: .touchUpInside)
        let hint = UILabel()
        hint.text = "وجّه الكاميرا نحو باركود واحد"
        hint.backgroundColor = UIColor.black.withAlphaComponent(0.7)
        hint.textColor = .white
        for control in [cancel as UIView, hint as UIView] {
            control.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(control)
            control.centerXAnchor.constraint(equalTo: view.centerXAnchor).isActive = true
        }
        NSLayoutConstraint.activate([
            cancel.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -24),
            cancel.widthAnchor.constraint(equalToConstant: 170), cancel.heightAnchor.constraint(equalToConstant: 52),
            hint.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 30)])
        guard let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back),
              let input = try? AVCaptureDeviceInput(device: device), session.canAddInput(input) else { hint.text = "الكاميرا غير متاحة، أدخل الرقم يدوياً"; return }
        session.addInput(input)
        let output = AVCaptureMetadataOutput()
        guard session.canAddOutput(output) else { hint.text = "الماسح غير متاح"; return }
        session.addOutput(output)
        output.setMetadataObjectsDelegate(self, queue: .main)
        let formats: [AVMetadataObject.ObjectType] = [.ean8,.ean13,.upce,.code128,.code39,.code93,.itf14,.interleaved2of5,.qr,.dataMatrix]
        output.metadataObjectTypes = formats.filter { output.availableMetadataObjectTypes.contains($0) }
        let layer = AVCaptureVideoPreviewLayer(session: session)
        layer.videoGravity = .resizeAspectFill
        view.layer.insertSublayer(layer, at: 0)
        preview = layer
    }
    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        preview?.frame = view.bounds
        if let orientation = view.window?.windowScene?.interfaceOrientation,
           let rotation = AVCaptureVideoOrientation(rawValue: orientation.rawValue),
           preview?.connection?.isVideoOrientationSupported == true { preview?.connection?.videoOrientation = rotation }
    }
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        if preview != nil { queue.async { [session] in session.startRunning() } }
    }
    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        queue.async { [session] in session.stopRunning() }
    }
    @objc func closeCamera() { done = true; dismiss(animated: true) }
    func metadataOutput(_ output: AVCaptureMetadataOutput, didOutput objects: [AVMetadataObject], from connection: AVCaptureConnection) {
        guard !done, objects.count == 1,
              let value = (objects.first as? AVMetadataMachineReadableCodeObject)?.stringValue,
              value.range(of: "^[A-Za-z0-9._/+ -]{1,128}$", options: .regularExpression) != nil else { return }
        done = true
        let callback = deliver
        dismiss(animated: true) { callback?(value) }
    }
}
