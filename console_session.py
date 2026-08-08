"""
交互式 Console 会话：每端口一条 TCP 连接，读线程推送到队列供 SSE 消费。
"""
import base64
import json
import logging
import queue
import socket
import threading
import time

from config import Config

logger = logging.getLogger(__name__)

_sessions = {}
_lock = threading.Lock()


def _strip_telnet_iac(data):
    """去掉 Telnet IAC 协商字节，避免被当成乱码显示。"""
    if not data or 0xFF not in data:
        return data
    out = bytearray()
    i = 0
    n = len(data)
    while i < n:
        b = data[i]
        if b != 0xFF:
            out.append(b)
            i += 1
            continue
        # IAC
        if i + 1 >= n:
            break
        cmd = data[i + 1]
        if cmd == 0xFF:  # escaped 0xFF
            out.append(0xFF)
            i += 2
        elif cmd in (0xFB, 0xFC, 0xFD, 0xFE) and i + 2 < n:  # WILL/WONT/DO/DONT + opt
            i += 3
        elif cmd == 0xFA:  # SB ... SE
            i += 2
            while i < n:
                if data[i] == 0xFF and i + 1 < n and data[i + 1] == 0xF0:
                    i += 2
                    break
                i += 1
        else:
            i += 2
    return bytes(out)


def _bytes_to_console_text(chunk):
    """串口/Console 字节 → 文本：保留 ESC 等控制符，交前端终端模拟处理。"""
    chunk = _strip_telnet_iac(chunk)
    if not chunk:
        return ''
    # latin-1 一一对应，不把 ESC/高位字节变成 �
    return chunk.decode('latin-1', errors='ignore')


class ConsoleSession:
    def __init__(self, port):
        self.port = int(port)
        self.sock = None
        self.q = queue.Queue(maxsize=2000)
        self._stop = threading.Event()
        self._reader = None
        self.connected = False

    def open(self):
        host = Config.HOST
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        sock.settimeout(Config.SOCKET_TIMEOUT)
        sock.connect((host, self.port))
        sock.settimeout(0.2)
        self.sock = sock
        self.connected = True
        self._stop.clear()
        # 清空旧队列
        while True:
            try:
                self.q.get_nowait()
            except queue.Empty:
                break
        self._reader = threading.Thread(target=self._read_loop, name='console-%s' % self.port, daemon=True)
        self._reader.start()
        # 唤醒提示符（VRP Console 常用 CR）
        try:
            sock.sendall(b'\r')
        except Exception:
            pass
        self._push({'type': 'status', 'msg': 'connected', 'port': self.port})
        logger.info('Console 会话已连接: %s:%s', host, self.port)

    def _push(self, event):
        try:
            self.q.put_nowait(event)
        except queue.Full:
            try:
                self.q.get_nowait()
            except queue.Empty:
                pass
            try:
                self.q.put_nowait(event)
            except queue.Full:
                pass

    def _read_loop(self):
        while not self._stop.is_set() and self.sock:
            try:
                chunk = self.sock.recv(4096)
                if not chunk:
                    self._push({'type': 'status', 'msg': 'closed', 'port': self.port})
                    break
                text = _bytes_to_console_text(chunk)
                if text:
                    self._push({'type': 'data', 'data': text})
            except socket.timeout:
                continue
            except OSError as e:
                if not self._stop.is_set():
                    self._push({'type': 'error', 'msg': str(e)})
                break
            except Exception as e:
                if not self._stop.is_set():
                    self._push({'type': 'error', 'msg': str(e)})
                break
        self.connected = False

    def send(self, data):
        if not self.sock or not self.connected:
            raise RuntimeError('未连接')
        if isinstance(data, str):
            # 保留控制字符（CR/BS/ESC），按 latin-1 逐字节发送
            raw = data.encode('latin-1', errors='ignore')
        else:
            raw = bytes(data)
        if not raw:
            return
        self.sock.sendall(raw)

    def close(self):
        self._stop.set()
        sock = self.sock
        self.sock = None
        self.connected = False
        if sock:
            try:
                sock.shutdown(socket.SHUT_RDWR)
            except Exception:
                pass
            try:
                sock.close()
            except Exception:
                pass
        self._push({'type': 'status', 'msg': 'disconnected', 'port': self.port})
        logger.info('Console 会话已断开: port=%s', self.port)


def connect(port):
    port = int(port)
    with _lock:
        old = _sessions.pop(port, None)
        if old:
            try:
                old.close()
            except Exception:
                pass
        sess = ConsoleSession(port)
        try:
            sess.open()
        except Exception:
            try:
                sess.close()
            except Exception:
                pass
            raise
        _sessions[port] = sess
        return {'status': 'success', 'port': port, 'msg': '已连接'}


def disconnect(port):
    port = int(port)
    with _lock:
        sess = _sessions.pop(port, None)
    if sess:
        sess.close()
        return {'status': 'success', 'port': port, 'msg': '已断开'}
    return {'status': 'success', 'port': port, 'msg': '未连接'}


def disconnect_all():
    with _lock:
        ports = list(_sessions.keys())
    for p in ports:
        disconnect(p)


def send(port, data=None, data_b64=None):
    port = int(port)
    with _lock:
        sess = _sessions.get(port)
    if not sess or not sess.connected:
        return {'status': 'error', 'msg': '未连接，请先打开 Console'}
    if data_b64:
        raw = base64.b64decode(data_b64)
        sess.send(raw)
    else:
        sess.send(data or '')
    return {'status': 'success'}


def status(port):
    port = int(port)
    with _lock:
        sess = _sessions.get(port)
    return {
        'status': 'success',
        'port': port,
        'connected': bool(sess and sess.connected)
    }


def stream_events(port):
    """生成 SSE 事件文本行（含 data: ...）。"""
    port = int(port)
    with _lock:
        sess = _sessions.get(port)
    if not sess:
        yield 'event: error\ndata: {"msg":"会话不存在"}\n\n'
        return

    # 订阅标记：新 stream 覆盖旧 stream，避免 EventSource 重连双消费者
    token = time.time()
    sess.stream_token = token

    yield 'event: status\ndata: {"msg":"streaming","port":%d}\n\n' % port
    idle = 0
    while True:
        with _lock:
            current = _sessions.get(port)
        if current is not sess:
            yield 'event: status\ndata: {"msg":"ended"}\n\n'
            break
        if getattr(sess, 'stream_token', None) != token:
            yield 'event: status\ndata: {"msg":"superseded"}\n\n'
            break
        try:
            event = sess.q.get(timeout=0.5)
            idle = 0
            # 用 latin-1 安全的 JSON；控制字符会被 \u00XX 转义，前端可还原
            yield 'data: %s\n\n' % json.dumps(event, ensure_ascii=True)
            if event.get('type') == 'status' and event.get('msg') in ('closed', 'disconnected'):
                break
        except queue.Empty:
            idle += 1
            yield ': ping\n\n'
            if idle > 1200:
                break
            if not sess.connected and sess.q.empty():
                yield 'event: status\ndata: {"msg":"closed"}\n\n'
                break
        time.sleep(0)
