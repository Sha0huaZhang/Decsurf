import Foundation
import WebKit

/// JS ⇄ 原生：把 sqlite 的字节流存到 Documents/decsurf.sqlite，
/// 导出 JSON 时也由原生写文件并弹分享面板。
///
/// 这样数据不依赖 WKWebView 的网站数据（系统清缓存会连带清掉），
/// 也没法通过 `<a download>`（WebView 里不生效）拿到文件。
final class StorageBridge: NSObject, WKScriptMessageHandlerWithReply {
    private let dbURL: URL
    private let documentsURL: URL

    /// 导出完成后回调（在主线程），由 UI 层弹分享面板
    var onExported: ((URL) -> Void)?

    init(dbURL: URL, documentsURL: URL) {
        self.dbURL = dbURL
        self.documentsURL = documentsURL
    }

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage,
        replyHandler: @escaping (Any?, String?) -> Void
    ) {
        guard let body = message.body as? [String: Any],
              let command = body["cmd"] as? String else {
            replyHandler(nil, "bad message")
            return
        }

        switch command {
        case "load":
            let data = try? Data(contentsOf: dbURL)
            replyHandler(data?.base64EncodedString(), nil)

        case "save":
            guard let text = body["data"] as? String, let data = Data(base64Encoded: text) else {
                replyHandler(nil, "bad payload")
                return
            }
            do {
                try data.write(to: dbURL, options: .atomic)
                replyHandler(nil, nil)
            } catch {
                replyHandler(nil, "write failed: \(error.localizedDescription)")
            }

        case "saveFile":
            guard let text = body["data"] as? String, let data = Data(base64Encoded: text) else {
                replyHandler(nil, "bad payload")
                return
            }
            let raw = (body["name"] as? String) ?? "decsurf.json"
            let name = (raw as NSString).lastPathComponent
            let url = documentsURL.appendingPathComponent(name.isEmpty ? "decsurf.json" : name)
            do {
                try data.write(to: url, options: .atomic)
                onExported?(url)
                replyHandler(nil, nil)
            } catch {
                replyHandler(nil, "write failed: \(error.localizedDescription)")
            }

        default:
            replyHandler(nil, "unknown command \(command)")
        }
    }
}

/// 只把 JS 的报错打到系统日志，方便用 Xcode / Console 排查 iOS 上的问题。
final class ConsoleLogHandler: NSObject, WKScriptMessageHandler {
    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        NSLog("Decsurf JS: %@", String(describing: message.body))
    }
}
