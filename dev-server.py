#!/usr/bin/env python3
"""EnglishVerse 开发服务器
- 关闭 HTTP 缓存，改完源码刷新浏览器即可看到最新效果
- 静态托管当前目录（含 vendor / js / css）
- 启动后自动打开浏览器
- 支持多地址绑定（如 127.0.0.1 + Tailscale 的 100.64.0.2），便于从局域网/组网设备访问

用法：
    python dev-server.py                      # 默认端口 8123，仅 127.0.0.1
    python dev-server.py 8124                 # 指定端口，仅 127.0.0.1
    python dev-server.py 8123 100.64.0.2     # 指定端口 + 额外监听地址
    python dev-server.py 8123 0.0.0.0         # 监听所有网卡
"""

import http.server
import os
import socketserver
import sys
import threading
import webbrowser


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    def guess_type(self, path):
        root, ext = os.path.splitext(path)
        if ext == ".js":
            return "text/javascript"
        return super().guess_type(path)

    def log_message(self, fmt, *args):
        pass


class ThreadedServer(socketserver.ThreadingTCPServer):
    """多线程处理，避免多设备同时访问时相互阻塞"""

    daemon_threads = True
    allow_reuse_address = False  # Windows 下必须关闭，才能检测端口占用


def bind_all(hosts, start_port, span=10):
    """为所有监听地址挑一个共同的可用端口；全部绑定成功才返回。

    返回 (port, [(host, server), ...])，失败返回 (None, None)。
    """
    for p in range(start_port, start_port + span):
        servers = []
        try:
            for h in hosts:
                servers.append((h, ThreadedServer((h, p), NoCacheHandler)))
        except OSError:
            for _, s in servers:
                s.server_close()
            continue
        return p, servers
    return None, None


def main():
    args = sys.argv[1:]
    port = 8123
    hosts = ["127.0.0.1"]
    if args:
        try:
            port = int(args[0])
        except ValueError:
            print(f"端口参数无效：{args[0]}", flush=True)
            return 1
        extra = args[1:]
        if extra:
            hosts = extra
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    # Windows 上 SO_REUSEADDR 会让多个进程同时绑定同一端口，必须关闭才能检测端口占用
    socketserver.TCPServer.allow_reuse_address = os.name != "nt"

    # 0.0.0.0 会覆盖所有网卡，再单独绑 127.0.0.1 会冲突
    if "0.0.0.0" in hosts:
        hosts = ["0.0.0.0"]
    elif "127.0.0.1" not in hosts:
        hosts = ["127.0.0.1"] + hosts

    port, servers = bind_all(hosts, port)
    if servers is None:
        print(f"端口 {port} 到 {port + 9} 均被占用，无法启动服务。请关闭占用端口的程序后重试。", flush=True)
        return 1

    print(f"EnglishVerse 开发服务已启动（监听地址 {', '.join(h for h, _ in servers)}）：", flush=True)
    for h, _ in servers:
        show = "localhost" if h == "0.0.0.0" else h
        print(f"  http://{show}:{port}/index.html", flush=True)
    print("浏览器会自动打开（推荐使用 Chrome / Edge）。", flush=True)
    print("首次按住麦克风时，浏览器会询问麦克风权限，请点“允许”。", flush=True)
    print("关闭本窗口或按 Ctrl+C 即可停止服务。", flush=True)

    threads = []
    for h, srv in servers:
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        threads.append(t)

    try:
        while True:
            for t in threads:
                t.join(0.5)
    except KeyboardInterrupt:
        print("\n服务已停止。")
    finally:
        for _, srv in servers:
            srv.shutdown()
            srv.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
