import Foundation
import Network

/// 把 App 内置的 www/ 目录用 127.0.0.1 上的本地 HTTP 服务器提供出来。
///
/// 为什么不用 file:// 或 WKURLSchemeHandler：WASM 的 fetch、ES module 和 IndexedDB
/// 在 file:// 下会被拦，自定义 scheme 又拿不到稳定的 origin。走真正的 http，
/// 行为就和桌面浏览器 + Electron（app:// 协议）一致。
final class LocalServer {
    private let root: URL
    private let queue = DispatchQueue(label: "com.shaohuazhang.decsurf.server")
    private var listener: NWListener?
    private(set) var port: UInt16 = 0

    init(root: URL) {
        self.root = root
    }

    /// 优先监听固定端口（这样网站数据的 origin 跨启动不变），被占用时退回系统分配。
    func start(preferredPort: UInt16) -> UInt16? {
        if let p = listen(port: preferredPort) { return p }
        return listen(port: 0)
    }

    private func listen(port: UInt16) -> UInt16? {
        let params = NWParameters.tcp
        params.allowLocalEndpointReuse = true
        let endpoint: NWEndpoint.Port = port == 0 ? .any : (NWEndpoint.Port(rawValue: port) ?? .any)
        guard let listener = try? NWListener(using: params, on: endpoint) else { return nil }

        let ready = DispatchSemaphore(value: 0)
        var bound: UInt16?
        listener.stateUpdateHandler = { state in
            switch state {
            case .ready:
                bound = listener.port?.rawValue
                ready.signal()
            case .failed, .cancelled:
                ready.signal()
            default:
                break
            }
        }
        listener.newConnectionHandler = { [weak self] connection in
            self?.accept(connection)
        }
        listener.start(queue: queue)
        _ = ready.wait(timeout: .now() + 3)

        if let bound {
            self.listener = listener
            self.port = bound
            return bound
        }
        listener.cancel()
        return nil
    }

    private func accept(_ connection: NWConnection) {
        connection.start(queue: queue)
        receive(connection, buffer: Data())
    }

    private func receive(_ connection: NWConnection, buffer: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 64 * 1024) { data, _, isComplete, error in
            var buf = buffer
            if let data { buf.append(data) }
            if let end = buf.range(of: Data("\r\n\r\n".utf8)) {
                let head = String(decoding: buf[..<end.lowerBound], as: UTF8.self)
                self.respond(connection, requestHead: head)
                return
            }
            if isComplete || error != nil || buf.count > 1 << 20 {
                connection.cancel()
                return
            }
            self.receive(connection, buffer: buf)
        }
    }

    private func respond(_ connection: NWConnection, requestHead: String) {
        let firstLine = requestHead.split(separator: "\r\n", maxSplits: 1).first.map(String.init) ?? ""
        let parts = firstLine.split(separator: " ")
        let method = parts.first.map(String.init) ?? "GET"
        var path = parts.count > 1 ? String(parts[1]) : "/"
        if let q = path.firstIndex(of: "?") { path = String(path[..<q]) }

        guard method == "GET" || method == "HEAD" else {
            send(connection, status: "405 Method Not Allowed", type: "text/plain", body: Data())
            return
        }

        let relative = path == "/" || path.isEmpty ? "index.html" : String(path.dropFirst())
        let fileURL = root.appendingPathComponent(relative).standardizedFileURL
        let rootPath = root.standardizedFileURL.path

        guard fileURL.path.hasPrefix(rootPath),
              let data = try? Data(contentsOf: fileURL) else {
            send(connection, status: "404 Not Found", type: "text/plain",
                 body: Data("not found: \(relative)".utf8))
            return
        }
        send(connection, status: "200 OK", type: mimeType(fileURL.pathExtension), body: data,
             headOnly: method == "HEAD")
    }

    private func send(
        _ connection: NWConnection,
        status: String,
        type: String,
        body: Data,
        headOnly: Bool = false
    ) {
        let head = "HTTP/1.1 \(status)\r\n"
            + "Content-Type: \(type)\r\n"
            + "Content-Length: \(body.count)\r\n"
            + "Cache-Control: no-store\r\n"
            + "Connection: close\r\n\r\n"
        var payload = Data(head.utf8)
        if !headOnly { payload.append(body) }
        connection.send(content: payload, completion: .contentProcessed { _ in connection.cancel() })
    }

    private func mimeType(_ ext: String) -> String {
        switch ext.lowercased() {
        case "html", "htm": return "text/html; charset=utf-8"
        case "js", "mjs": return "text/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "json", "webmanifest": return "application/json; charset=utf-8"
        case "wasm": return "application/wasm"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "svg": return "image/svg+xml"
        case "ico": return "image/x-icon"
        case "woff2": return "font/woff2"
        case "txt": return "text/plain; charset=utf-8"
        default: return "application/octet-stream"
        }
    }
}
