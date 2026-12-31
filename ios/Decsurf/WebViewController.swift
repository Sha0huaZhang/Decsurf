import UIKit
import WebKit

/// Decsurf 的 iOS / iPadOS 壳：一个铺满安全区的 WKWebView，
/// 内容来自本地 127.0.0.1 上的 www/（Vite 构建产物）。
final class WebViewController: UIViewController {
    private var webView: WKWebView!
    private var server: LocalServer?

    private let storage = StorageBridge(
        dbURL: WebViewController.documents.appendingPathComponent("decsurf.sqlite"),
        documentsURL: WebViewController.documents
    )

    /// 固定端口：origin 不变，localStorage 里的界面状态才能跨启动保留
    private static let preferredPort: UInt16 = 47613

    private static let documents = FileManager.default.urls(
        for: .documentDirectory, in: .userDomainMask
    )[0]

    private static let bridgeScript = """
    window.__decsurfNative = {
      loadDb: () => window.webkit.messageHandlers.decsurf.postMessage({ cmd: "load" }),
      saveDb: (base64) => window.webkit.messageHandlers.decsurf.postMessage({ cmd: "save", data: base64 }),
      saveFile: (name, base64) =>
        window.webkit.messageHandlers.decsurf.postMessage({ cmd: "saveFile", name: name, data: base64 }),
    };
    window.addEventListener("error", (e) =>
      window.webkit.messageHandlers.log.postMessage(`[error] ${e.message} @ ${e.filename}:${e.lineno}`));
    window.addEventListener("unhandledrejection", (e) =>
      window.webkit.messageHandlers.log.postMessage(`[reject] ${e.reason}`));
    """

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .white

        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.defaultWebpagePreferences.allowsContentJavaScript = true

        let controller = configuration.userContentController
        controller.addUserScript(
            WKUserScript(source: Self.bridgeScript, injectionTime: .atDocumentStart, forMainFrameOnly: true)
        )
        controller.addScriptMessageHandler(storage, contentWorld: .page, name: "decsurf")
        controller.add(ConsoleLogHandler(), name: "log")

        storage.onExported = { [weak self] url in
            self?.presentExport(url)
        }

        webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.scrollView.bounces = false
        webView.backgroundColor = .white
        webView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(webView)

        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: safe.topAnchor),
            webView.bottomAnchor.constraint(equalTo: safe.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: safe.trailingAnchor),
        ])

        guard let www = Bundle.main.url(forResource: "www", withExtension: nil) else {
            showFailure("找不到内置的 www 目录，请重新打包。")
            return
        }
        let server = LocalServer(root: www)
        guard let port = server.start(preferredPort: Self.preferredPort) else {
            showFailure("本地服务启动失败。")
            return
        }
        self.server = server
        guard let url = URL(string: "http://127.0.0.1:\(port)/index.html") else { return }
        webView.load(URLRequest(url: url))
    }

    private func showFailure(_ message: String) {
        let label = UILabel()
        label.numberOfLines = 0
        label.textAlignment = .center
        label.textColor = .darkGray
        label.text = message
        label.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(label)
        NSLayoutConstraint.activate([
            label.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            label.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            label.leadingAnchor.constraint(greaterThanOrEqualTo: view.leadingAnchor, constant: 24),
            label.trailingAnchor.constraint(lessThanOrEqualTo: view.trailingAnchor, constant: -24),
        ])
    }

    private func presentExport(_ url: URL) {
        let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = view
        sheet.popoverPresentationController?.sourceRect = CGRect(
            x: view.bounds.midX, y: view.bounds.midY, width: 0, height: 0
        )
        present(sheet, animated: true)
    }
}

extension WebViewController: WKNavigationDelegate {
    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        guard let url = navigationAction.request.url else {
            decisionHandler(.allow)
            return
        }
        if url.host == "127.0.0.1" {
            decisionHandler(.allow)
            return
        }
        // 外部链接交给系统浏览器，别把 WebView 带走
        if navigationAction.navigationType == .linkActivated, url.scheme != "blob", url.scheme != "data" {
            UIApplication.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }
}

extension WebViewController: WKUIDelegate {
    func webView(
        _ webView: WKWebView,
        runJavaScriptAlertPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping () -> Void
    ) {
        let alert = UIAlertController(title: "Decsurf", message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "好", style: .default) { _ in completionHandler() })
        present(alert, animated: true)
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptConfirmPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping (Bool) -> Void
    ) {
        let alert = UIAlertController(title: "Decsurf", message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "取消", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "确定", style: .default) { _ in completionHandler(true) })
        present(alert, animated: true)
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptTextInputPanelWithPrompt prompt: String,
        defaultText: String?,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping (String?) -> Void
    ) {
        // 应用目前不用 prompt，直接回原值避免卡住
        completionHandler(defaultText)
    }
}
