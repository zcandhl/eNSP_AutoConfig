"""配置验证助手：下发后执行 display 并对照预期关键字。"""
import logging
import re
import socket
import time

from config import Config
from network_utils import _flush_buffer, _ensure_user_view, _send_and_wait

logger = logging.getLogger(__name__)

# 各技术默认验证命令与期望（可被调用方覆盖）
DEFAULT_VERIFY = {
    'vlan': {
        # eNSP 多数交换机无 brief 参数，用 display vlan
        'commands': ['display vlan'],
        'expect_from_params': ['vlan_id'],
    },
    'interface_ip': {
        'commands': ['display ip interface brief'],
        'expect_from_params': ['ip_address', 'intf_name'],
    },
    'ospf': {
        'commands': ['display ospf peer brief', 'display ospf routing'],
        'expect_from_params': ['router_id'],
    },
    'rip': {
        'commands': ['display rip route'],
        'expect_from_params': ['network'],
    },
    'bgp': {
        'commands': ['display bgp peer', 'display bgp routing-table'],
        'expect_from_params': ['peer_ip', 'as_number'],
    },
    'isis': {
        'commands': ['display isis peer', 'display isis route'],
        'expect_from_params': ['net_entity'],
    },
    'static_route': {
        'commands': ['display ip routing-table'],
        'expect_from_params': ['dest_network'],
    },
    'acl': {
        'commands': ['display acl all'],
        'expect_from_params': ['acl_num'],
    },
    'nat': {
        'commands': ['display nat session all', 'display nat outbound'],
        'expect_from_params': ['out_interface'],
    },
    'vrrp': {
        'commands': ['display vrrp brief'],
        'expect_from_params': ['virtual_ip', 'vrid'],
    },
    'stp': {
        'commands': ['display stp brief'],
        'expect_from_params': [],
    },
    'eth_trunk': {
        'commands': ['display eth-trunk'],
        'expect_from_params': ['trunk_id'],
    },
    'dhcp': {
        'commands': ['display ip pool', 'display dhcp server ip-in-use'],
        'expect_from_params': [],
    },
    'wlan': {
        'commands': ['display ap all', 'display vap ssid all'],
        'expect_from_params': ['ssid_name', 'ap_name'],
    },
    'firewall_policy': {
        'commands': ['display security-policy rule all', 'display zone'],
        'expect_from_params': ['rule_name'],
    },
    'virtual_interface': {
        'commands': ['display ip interface brief'],
        'expect_from_params': ['ip'],
    },
}


def _collect_expect(tech, params, verify_spec):
    expects = []
    for item in verify_spec.get('expect_contains', []) or []:
        if item:
            expects.append(str(item))
    for key in verify_spec.get('expect_from_params', []) or []:
        val = params.get(key)
        if not val:
            continue
        # vlan_id 可能是 "10,20"
        if key == 'vlan_id':
            for part in re.split(r'[,，\s]+', str(val)):
                if part:
                    expects.append(part)
        else:
            expects.append(str(val))
    # 去重保序
    seen = set()
    out = []
    for e in expects:
        if e not in seen:
            seen.add(e)
            out.append(e)
    return out


def run_verify(port, tech=None, params=None, verify_spec=None):
    """
    连接设备执行 display，并检查期望关键字是否出现。
    verify_spec: {commands:[], expect_contains:[], expect_from_params:[]}
    """
    params = params or {}
    spec = dict(DEFAULT_VERIFY.get(tech or '', {}))
    if verify_spec:
        spec.update(verify_spec)
    commands = spec.get('commands') or ['display current-configuration']
    expects = _collect_expect(tech, params, spec)

    host = Config.HOST
    outputs = []
    combined = ''
    last_err = None

    for attempt in range(Config.MAX_RETRIES):
        try:
            client = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            client.settimeout(Config.SOCKET_TIMEOUT)
            client.connect((host, int(port)))
            _flush_buffer(client)
            _ensure_user_view(client)
            for cmd in commands:
                out = _send_and_wait(client, cmd, timeout=Config.READ_TIMEOUT)
                outputs.append({'command': cmd, 'output': out})
                combined += out + '\n'
            client.close()
            last_err = None
            break
        except Exception as e:
            last_err = str(e)
            logger.error(f'验证采集失败: {e}')
            time.sleep(Config.RETRY_INTERVAL)

    if last_err and not outputs:
        return {
            'status': 'error',
            'msg': f'无法连接设备采集验证信息: {last_err}',
            'passed': False,
            'checks': [],
            'outputs': [],
        }

    checks = []
    all_ok = True

    # 命令本身执行失败时不得判通过（如 Wrong parameter / Unrecognized）
    error_re = re.compile(
        r'Error:|Wrong parameter|Unrecognized command|Incomplete command|Too many parameters|Ambiguous command',
        re.I,
    )
    cmd_errors = []
    for item in outputs:
        out = item.get('output') or ''
        if error_re.search(out):
            cmd_errors.append(item.get('command') or '')
            all_ok = False
            checks.append({
                'expect': '命令可执行: ' + (item.get('command') or ''),
                'found': False,
                'ok': False,
            })

    if expects:
        for exp in expects:
            found = exp in combined
            if not found:
                found = exp.lower() in combined.lower()
            checks.append({'expect': exp, 'found': found, 'ok': found})
            if not found:
                all_ok = False
    elif not cmd_errors:
        # 无期望关键字：仅当命令无报错且有输出时算“采集成功”
        has_out = bool(combined.strip()) and not error_re.search(combined)
        checks.append({
            'expect': '(无关键字：确认 display 可执行)',
            'found': has_out,
            'ok': has_out,
        })
        all_ok = has_out

    if cmd_errors:
        summary = '验证失败：display 命令报错（' + ', '.join(cmd_errors) + '）'
    elif all_ok:
        summary = '验证通过：期望关键字均已出现' if expects else '验证通过：display 命令执行正常'
    else:
        summary = '验证未完全通过：部分关键字未在输出中找到'

    return {
        'status': 'success',
        'passed': all_ok,
        'tech': tech,
        'commands': commands,
        'checks': checks,
        'outputs': outputs,
        'summary': summary,
    }


def register_verify_routes(app):
    from flask import request, jsonify

    @app.route('/api/verify_config', methods=['POST'])
    def api_verify_config():
        data = request.json or {}
        port = data.get('port')
        if not port:
            return jsonify({'status': 'error', 'msg': '未指定设备端口'})
        result = run_verify(
            port=port,
            tech=data.get('tech'),
            params=data.get('params') or {},
            verify_spec=data.get('verify') or {},
        )
        return jsonify(result)
