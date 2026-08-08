"""
网络通信工具模块
封装与华为设备的 socket 通信公共函数
"""
import socket
import time
import re
import logging

from config import Config

logger = logging.getLogger(__name__)

PROMPT_PATTERN = re.compile(r'[<\[][^\s\]>]+[>\]]')
ERROR_PATTERNS = (
    'Error:',
    'error:',
    '% Wrong parameter',
    '% Incomplete command',
    '% Ambiguous command',
    '% Too many parameters',
    '% Unrecognized command',
    '% Invalid',
)


def _is_prompt_line(line):
    """判断是否为设备提示符行"""
    stripped = line.strip()
    if not stripped:
        return False
    if PROMPT_PATTERN.search(stripped):
        return True
    if stripped.endswith('#') or stripped.endswith('>'):
        return True
    return False


def _has_command_error(text):
    """检测命令回显中是否包含错误信息"""
    return any(p in text for p in ERROR_PATTERNS)


def _flush_buffer(client, timeout=None):
    """清空 socket 缓冲区"""
    timeout = timeout if timeout is not None else Config.FLUSH_TIMEOUT
    client.settimeout(timeout)
    try:
        while True:
            chunk = client.recv(4096)
            if not chunk:
                break
            text = chunk.decode('ascii', errors='ignore')
            if '---- More ----' in text:
                client.sendall(b" ")
    except socket.timeout:
        pass


def _wait_for_prompt(client, timeout=8, initial_output=b''):
    """快速轮询等待设备提示符，无固定 sleep 延迟"""
    output = initial_output
    deadline = time.time() + timeout
    poll = Config.PROMPT_POLL_INTERVAL
    client.settimeout(poll)

    while time.time() < deadline:
        try:
            chunk = client.recv(4096)
            if not chunk:
                break
            output += chunk
            text = output.decode('ascii', errors='ignore')
            if '---- More ----' in text:
                client.sendall(b' ')
                continue
            lines = text.split('\n')
            if lines and _is_prompt_line(lines[-1]):
                break
        except socket.timeout:
            continue

    result = output.decode('ascii', errors='ignore')
    return result.replace('---- More ----', '')


def _execute_command(client, cmd, timeout=None):
    """发送单条命令并等待提示符返回，配置下发专用"""
    timeout = timeout if timeout is not None else Config.CMD_TIMEOUT
    client.sendall(cmd.encode('ascii') + b"\r\n")
    return _wait_for_prompt(client, timeout=timeout)


def _handle_more_prompt(client, output_so_far=b'', timeout=3):
    """处理分页提示（---- More ----）"""
    output = output_so_far
    client.settimeout(Config.PROMPT_POLL_INTERVAL)
    start = time.time()
    while time.time() - start < timeout:
        try:
            chunk = client.recv(4096)
            if not chunk:
                break
            output += chunk
            text = output.decode('ascii', errors='ignore')
            if '---- More ----' in text:
                client.sendall(b' ')
                continue
            lines = text.strip().split('\n')
            if lines and _is_prompt_line(lines[-1]):
                break
        except socket.timeout:
            continue
    result = output.decode('ascii', errors='ignore')
    return result.replace('---- More ----', '')


def _send_and_wait(client, cmd, timeout=8):
    """发送命令并等待返回"""
    client.sendall(cmd.encode('ascii') + b"\n")
    return _handle_more_prompt(client, timeout=timeout)


def _ensure_user_view(client):
    """确保回到用户视图"""
    client.sendall(b"\n")
    output = _wait_for_prompt(client, timeout=1.5)
    lines = output.strip().split('\n') if output.strip() else ['']
    last_line = lines[-1] if lines else ''
    if _is_prompt_line(last_line) and not last_line.strip().startswith('<'):
        for _ in range(5):
            client.sendall(b"quit\r\n")
            out = _wait_for_prompt(client, timeout=1.0)
            last = out.strip().split('\n')[-1] if out.strip() else ''
            if last.strip().startswith('<') or last.strip().endswith('>'):
                break
    # screen-length 仅在用户视图有效，在此处关闭分页
    client.sendall(b"screen-length 0 temporary\r\n")
    _wait_for_prompt(client, timeout=1.0)
    _flush_buffer(client)


def send_command(client, cmd, wait_prompt=True, timeout=5):
    """发送命令到设备"""
    if cmd:
        client.sendall(cmd.encode('ascii') + b"\n")
    if not wait_prompt:
        return ""
    return _wait_for_prompt(client, timeout=timeout)


def _is_prompt_at_user_view(client):
    """检查是否在用户视图"""
    client.sendall(b"\n")
    output = _wait_for_prompt(client, timeout=1.0)
    lines = output.strip().split('\n') if output.strip() else []
    if lines:
        last_line = lines[-1].strip()
        return last_line.startswith('<') and '#' not in last_line
    return False

