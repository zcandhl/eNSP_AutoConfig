"""网络服务与安全：DHCP / 虚拟接口 / ACL / NAT / VRRP / WLAN。"""
from generators.common import annotate, join_commands, split_csv, error_result


def config_dhcp(params):
    mode = params.get('mode', 'interface')
    dev_cat = params.get('_device_category', 'unknown')

    if mode == 'interface':
        interface = params.get('interface', '')
        dns = params.get('dns', '')
        lease_day = params.get('lease_day', '')
        excluded_ip = params.get('excluded_ip', '')
        if not interface or not dns:
            return error_result('接口模式下接口名和 DNS 不能为空')
        items = [
            annotate('system-view', '进入系统视图'),
            annotate('dhcp enable', '全局启用 DHCP 服务'),
            annotate(f'interface {interface}', f'进入接口 {interface}'),
            annotate('dhcp select interface', '使用接口地址池（基于接口 IP 网段）'),
            annotate(f'dhcp server dns-list {dns}', f'下发 DNS：{dns}'),
        ]
        if lease_day:
            items.append(annotate(
                f'dhcp server lease day {lease_day}',
                f'地址租期 {lease_day} 天'
            ))
        if excluded_ip:
            if '-' in excluded_ip:
                parts = excluded_ip.split('-')
                if len(parts) == 2:
                    items.append(annotate(
                        f'dhcp server excluded-ip-address {parts[0].strip()} {parts[1].strip()}',
                        '排除不分配的地址段（如网关）'
                    ))
            else:
                items.append(annotate(
                    f'dhcp server excluded-ip-address {excluded_ip}',
                    '排除不分配的地址'
                ))
        if dev_cat in ('switch', 'l3_switch'):
            items.append(annotate('undo shutdown', '确保接口开启'))
        items.append(annotate('quit', '退出接口视图'))
        items.append(annotate('quit', '返回用户视图'))
        return join_commands(items)

    pool = params.get('pool_name', '')
    gateway = params.get('gateway', '')
    network = params.get('network', '')
    mask = params.get('mask', '')
    dns = params.get('dns', '')
    interface = params.get('interface', '')
    lease_day = params.get('lease_day', '')
    excluded_ip = params.get('excluded_ip', '')
    if not all([pool, gateway, network, mask, dns, interface]):
        return error_result('全局地址池需填写：池名、网关、网段、掩码、DNS、应用接口')

    items = [
        annotate('system-view', '进入系统视图'),
        annotate('dhcp enable', '全局启用 DHCP 服务'),
        annotate(f'ip pool {pool}', f'创建全局地址池 {pool}'),
        annotate(f'gateway-list {gateway}', f'网关地址 {gateway}'),
        annotate(f'network {network} mask {mask}', f'可分配网段 {network}/{mask}'),
        annotate(f'dns-list {dns}', f'DNS：{dns}'),
        annotate(f'excluded-ip-address {gateway}', '排除网关地址，避免分配给终端'),
    ]
    if lease_day:
        items.append(annotate(f'lease day {lease_day}', f'租期 {lease_day} 天'))
    if excluded_ip:
        if '-' in excluded_ip:
            parts = excluded_ip.split('-')
            if len(parts) == 2:
                items.append(annotate(
                    f'excluded-ip-address {parts[0].strip()} {parts[1].strip()}',
                    '排除额外地址段'
                ))
        else:
            items.append(annotate(f'excluded-ip-address {excluded_ip}', '排除额外地址'))
    items.append(annotate('quit', '退出地址池视图'))
    items.append(annotate(f'interface {interface}', f'在接口 {interface} 引用全局池'))
    items.append(annotate('dhcp select global', '接口使用全局地址池'))
    if dev_cat in ('switch', 'l3_switch'):
        items.append(annotate('undo shutdown', '确保接口开启'))
    items.append(annotate('quit', '退出接口视图'))
    items.append(annotate('quit', '返回用户视图'))
    return join_commands(items)


def config_virtual_interface(params):
    vif_type = params.get('vif_type', 'vlanif')
    ip = params.get('ip', '')
    mask = params.get('mask', '')
    if not ip or not mask:
        return error_result('IP 地址和掩码不能为空')

    items = [annotate('system-view', '进入系统视图')]
    if vif_type == 'vlanif':
        vlan_id = params.get('vlan_id', '')
        if not vlan_id:
            return error_result('Vlanif 需要 VLAN ID')
        items.extend([
            annotate(f'interface Vlanif{vlan_id}', f'创建三层接口 Vlanif{vlan_id}'),
            annotate(f'ip address {ip} {mask}', f'配置网关/接口 IP {ip}/{mask}'),
            annotate('undo shutdown', '开启 Vlanif'),
            annotate('quit', '退出接口视图'),
        ])
    else:
        loop_id = params.get('loopback_id', '')
        if not loop_id and loop_id != 0:
            return error_result('Loopback 需要 ID')
        items.extend([
            annotate(f'interface LoopBack{loop_id}', f'创建 LoopBack{loop_id}'),
            annotate(f'ip address {ip} {mask}', f'配置环回地址 {ip}/{mask}'),
            annotate('quit', '退出接口视图'),
        ])
    items.append(annotate('quit', '返回用户视图'))
    return join_commands(items)


def config_acl(params):
    acl_type = params.get('acl_type', 'standard')
    acl_num = params.get('acl_num', '')
    rule_id = params.get('rule_id', '')
    src_ip = params.get('src_ip', '')
    src_wild = params.get('src_wildcard', '')
    action = params.get('acl_action', 'permit')
    apply_intf = params.get('apply_interface', '').strip()
    apply_dir = params.get('apply_direction', 'inbound').strip() or 'inbound'

    if not acl_num or not rule_id or not src_ip or not src_wild:
        return error_result('ACL 编号、规则 ID、源 IP、反掩码不能为空')

    items = [annotate('system-view', '进入系统视图')]
    if acl_type == 'standard':
        items.append(annotate(f'acl {acl_num}', f'创建标准 ACL {acl_num}（2000-2999）'))
        items.append(annotate(
            f'rule {rule_id} {action} source {src_ip} {src_wild}',
            f'规则 {rule_id}：{action} 源 {src_ip} {src_wild}'
        ))
    else:
        protocol = params.get('protocol', 'ip')
        dst_ip = params.get('dst_ip', '')
        dst_wild = params.get('dst_wildcard', '')
        dst_port = params.get('dst_port', '')
        if not dst_ip or not dst_wild:
            return error_result('扩展 ACL 需要目的 IP 和反掩码')
        items.append(annotate(f'acl {acl_num}', f'创建扩展 ACL {acl_num}（3000-3999）'))
        if dst_port:
            rule = (
                f'rule {rule_id} {action} {protocol} source {src_ip} {src_wild} '
                f'destination {dst_ip} {dst_wild} {dst_port}'
            )
        else:
            rule = (
                f'rule {rule_id} {action} {protocol} source {src_ip} {src_wild} '
                f'destination {dst_ip} {dst_wild}'
            )
        items.append(annotate(rule, f'扩展规则：基于协议/源/目的进行 {action}'))
    items.append(annotate('quit', '退出 ACL 视图'))

    if apply_intf:
        direction = 'inbound' if apply_dir.lower() in ('inbound', 'in') else 'outbound'
        dir_cn = '入方向' if direction == 'inbound' else '出方向'
        items.append(annotate(f'interface {apply_intf}', f'进入接口 {apply_intf} 应用 ACL'))
        items.append(annotate(
            f'traffic-filter {direction} acl {acl_num}',
            f'在接口{dir_cn}应用 ACL {acl_num}（过滤流量）'
        ))
        items.append(annotate('quit', '退出接口视图'))

    items.append(annotate('quit', '返回用户视图'))
    return join_commands(items)


def config_nat(params):
    nat_mode = params.get('nat_mode', 'easyip')
    if nat_mode == 'easyip':
        acl_num = params.get('acl_num', '')
        src_net = params.get('src_network', '')
        src_wild = params.get('src_wildcard', '')
        out_intf = params.get('out_interface', '')
        if not all([acl_num, src_net, src_wild, out_intf]):
            return error_result('ACL 编号、源网络、反掩码、出接口不能为空')
        items = [
            annotate('system-view', '进入系统视图'),
            annotate(f'acl {acl_num}', f'定义允许做 NAT 的内网流量（ACL {acl_num}）'),
            annotate(
                f'rule permit source {src_net} {src_wild}',
                f'允许源网段 {src_net} 做地址转换'
            ),
            annotate('quit', '退出 ACL 视图'),
            annotate(f'interface {out_intf}', f'在出接口 {out_intf} 上配置 NAT'),
            annotate(f'nat outbound {acl_num}', 'Easy IP：出接口地址伪装内网源地址'),
            annotate('quit', '退出接口视图'),
            annotate('quit', '返回用户视图'),
        ]
        return join_commands(items)

    out_intf = params.get('out_interface', '')
    protocol = params.get('protocol', 'tcp')
    global_port = params.get('global_port', '')
    inner_ip = params.get('inner_ip', '')
    inner_port = params.get('inner_port', '')
    if not all([out_intf, global_port, inner_ip, inner_port]):
        return error_result('出接口、公网端口、内网 IP、内网端口不能为空')
    items = [
        annotate('system-view', '进入系统视图'),
        annotate(f'interface {out_intf}', f'在 {out_intf} 配置端口映射'),
        annotate(
            f'nat server protocol {protocol} global {global_port} inside {inner_ip} {inner_port}',
            f'公网 {protocol}/{global_port} → 内网 {inner_ip}:{inner_port}'
        ),
        annotate('quit', '退出接口视图'),
        annotate('quit', '返回用户视图'),
    ]
    return join_commands(items)


def config_vrrp(params):
    interface = params.get('interface', '')
    vrid = params.get('vrid', '')
    vip = params.get('virtual_ip', '')
    priority = params.get('priority', '100')
    preempt = params.get('preempt_mode', 'enable')
    delay = params.get('preempt_delay', '0')
    auth_mode = params.get('auth_mode', '')
    auth_key = params.get('auth_key', '')
    track_interface = params.get('track_interface', '')
    track_priority_reduce = params.get('track_priority_reduce', '10')
    if not interface or not vrid or not vip:
        return error_result('接口、VRID、虚拟 IP 不能为空')

    items = [
        annotate('system-view', '进入系统视图'),
        annotate(f'interface {interface}', f'在接口 {interface} 配置 VRRP'),
        annotate(
            f'vrrp vrid {vrid} virtual-ip {vip}',
            f'创建备份组 {vrid}，虚拟网关 {vip}'
        ),
    ]
    if priority and str(priority) != '100':
        items.append(annotate(
            f'vrrp vrid {vrid} priority {priority}',
            f'优先级 {priority}（越大越倾向成为 Master）'
        ))
    if preempt == 'disable':
        items.append(annotate(
            f'vrrp vrid {vrid} preempt-mode disable',
            '禁用抢占：即使优先级更高也不抢 Master'
        ))
    elif delay and str(delay) != '0':
        items.append(annotate(
            f'vrrp vrid {vrid} preempt-mode timer delay {delay}',
            f'抢占延迟 {delay} 秒，避免震荡'
        ))
    if auth_mode and auth_key:
        items.append(annotate(
            f'vrrp vrid {vrid} authentication-mode {auth_mode} {auth_key}',
            '组内认证，防止非法设备加入'
        ))
    for intf in split_csv(track_interface):
        items.append(annotate(
            f'vrrp vrid {vrid} track interface {intf} reduced {track_priority_reduce}',
            f'追踪 {intf}：故障时优先级降低 {track_priority_reduce}'
        ))
    items.append(annotate('quit', '退出接口视图'))
    items.append(annotate('quit', '返回用户视图'))
    return join_commands(items)


def config_wlan(params):
    ssid_profile = params.get('ssid_profile_name', '')
    ssid_name = params.get('ssid_name', '')
    sec_profile = params.get('security_profile_name', '')
    vap_profile = params.get('vap_profile_name', '')
    svlan = params.get('service_vlan', '')
    ap_group = params.get('ap_group_name', '')

    missing = []
    if not ssid_profile or not ssid_name:
        missing.append('SSID 模板名与 SSID 名称')
    if not sec_profile:
        missing.append('安全模板名')
    if not vap_profile or not svlan:
        missing.append('VAP 模板名与业务 VLAN')
    if not ap_group:
        missing.append('AP 组名')
    if missing:
        return error_result('WLAN 最小配置需填写：' + '；'.join(missing))

    sec_mode = params.get('security_mode', 'wpa2_psk')
    if sec_mode in ('psk', 'wpa2_psk', 'wpa3_sae') and not params.get('psk_password'):
        return error_result('加密模式需要填写 PSK/口令')

    forward_mode = params.get('forward_mode', 'tunnel') or 'tunnel'
    country = params.get('country_code', '') or params.get('country', '')
    radio_24 = params.get('enable_radio_24', '1')
    radio_5 = params.get('enable_radio_5', '1')
    channel_24 = params.get('channel_24', '')
    channel_5 = params.get('channel_5', '')
    power_24 = params.get('power_24', '')
    power_5 = params.get('power_5', '')
    ap_id = params.get('ap_id', '0') or '0'
    ap_mac = params.get('ap_mac', '')
    ap_name = params.get('ap_name', '')
    wlan_id = params.get('wlan_id', '1') or '1'

    items = [annotate('system-view', '进入系统视图')]
    src_intf = params.get('ac_source_interface', '')
    if src_intf:
        items.append(annotate(
            f'capwap source interface {src_intf}',
            f'指定 AC 源接口 {src_intf}（AP 与 AC 建立 CAPWAP）'
        ))
    items.append(annotate('wlan', '进入 WLAN 视图'))

    domain = params.get('domain_profile_name', '') or 'default'
    items.append(annotate(
        f'regulatory-domain-profile name {domain}',
        '配置域管理模板（国家码/信道范围）'
    ))
    if country:
        items.append(annotate(
            f'country-code {country}',
            f'设置国家码 {country}（影响可用信道）'
        ))
    items.append(annotate('quit', '退出域模板'))

    items.append(annotate(f'ssid-profile name {ssid_profile}', f'创建 SSID 模板 {ssid_profile}'))
    items.append(annotate(f'ssid {ssid_name}', f'无线网络名称（SSID）为 {ssid_name}'))
    items.append(annotate('quit', '退出 SSID 模板'))

    items.append(annotate(f'security-profile name {sec_profile}', f'创建安全模板 {sec_profile}'))
    psk = params.get('psk_password', '')
    if sec_mode in ('open',):
        items.append(annotate('security open', '开放认证（仅实验/演示）'))
    elif sec_mode in ('wpa3_sae', 'wpa3'):
        items.append(annotate(
            f'security wpa3 sae pass-phrase {psk} aes',
            'WPA3-SAE 个人级加密（更安全）'
        ))
    else:
        # wpa2_psk / psk 默认
        items.append(annotate(
            f'security wpa2 psk pass-phrase {psk} aes',
            'WPA2-PSK + AES，课程实验最常用'
        ))
    items.append(annotate('quit', '退出安全模板'))

    items.append(annotate(f'vap-profile name {vap_profile}', f'创建 VAP 模板 {vap_profile}'))
    if forward_mode == 'direct':
        items.append(annotate('forward-mode direct-forward', '直接转发：业务流量不回 AC'))
    else:
        items.append(annotate('forward-mode tunnel', '隧道转发：业务流量经 CAPWAP 回 AC'))
    items.append(annotate(f'service-vlan vlan-id {svlan}', f'业务 VLAN {svlan}'))
    items.append(annotate(f'ssid-profile {ssid_profile}', '绑定 SSID 模板'))
    items.append(annotate(f'security-profile {sec_profile}', '绑定安全模板'))
    items.append(annotate('quit', '退出 VAP 模板'))

    items.append(annotate(f'ap-group name {ap_group}', f'创建/进入 AP 组 {ap_group}'))
    items.append(annotate(
        f'regulatory-domain-profile {domain}',
        'AP 组引用域管理模板'
    ))
    # 射频开关与信道/功率（组级常见写法，兼容教学）
    if str(radio_24) not in ('0', 'false', 'off', 'no'):
        items.append(annotate('radio 0', '进入 2.4G 射频'))
        if channel_24:
            items.append(annotate(f'channel {channel_24}', f'2.4G 信道 {channel_24}'))
        if power_24:
            items.append(annotate(f'eirp {power_24}', f'2.4G 功率/EIRP {power_24}'))
        items.append(annotate('quit', '退出 radio 0'))
        items.append(annotate(
            f'vap-profile {vap_profile} wlan {wlan_id} radio 0',
            '在 2.4G 射频绑定 VAP'
        ))
    if str(radio_5) not in ('0', 'false', 'off', 'no'):
        items.append(annotate('radio 1', '进入 5G 射频'))
        if channel_5:
            items.append(annotate(f'channel {channel_5}', f'5G 信道 {channel_5}'))
        if power_5:
            items.append(annotate(f'eirp {power_5}', f'5G 功率/EIRP {power_5}'))
        items.append(annotate('quit', '退出 radio 1'))
        items.append(annotate(
            f'vap-profile {vap_profile} wlan {wlan_id} radio 1',
            '在 5G 射频绑定 VAP'
        ))
    items.append(annotate('quit', '退出 AP 组'))

    if ap_mac:
        items.append(annotate(
            f'ap-id {ap_id} ap-mac {ap_mac}',
            f'按 MAC 添加 AP（ID={ap_id}）使其可上线'
        ))
        if ap_name:
            items.append(annotate(f'ap-name {ap_name}', f'命名 AP 为 {ap_name}'))
        items.append(annotate(f'ap-group {ap_group}', f'加入 AP 组 {ap_group}'))
        items.append(annotate('quit', '退出 AP 配置'))

    items.append(annotate('quit', '退出 WLAN 视图'))
    items.append(annotate('return', '返回用户视图'))
    return join_commands(items)


def config_firewall_policy(params):
    """华为 USG/防火墙安全域与安全策略（课程常用基线）。"""
    trust_intf = params.get('trust_interface', '')
    untrust_intf = params.get('untrust_interface', '')
    rule_name = params.get('rule_name', 'permit_all') or 'permit_all'
    action = params.get('policy_action', 'permit') or 'permit'
    src_zone = params.get('source_zone', 'trust') or 'trust'
    dst_zone = params.get('destination_zone', 'untrust') or 'untrust'
    service = params.get('service', '')
    src_address = params.get('source_address', '')
    dst_address = params.get('destination_address', '')

    if not trust_intf and not untrust_intf and not params.get('rule_only'):
        return error_result('请至少配置信任/非信任区接口，或仅配置策略规则')

    items = [annotate('system-view', '进入系统视图')]
    if trust_intf:
        items.append(annotate('firewall zone trust', '进入信任安全域 trust'))
        items.append(annotate(
            f'add interface {trust_intf}',
            f'将内网口 {trust_intf} 加入 trust'
        ))
        items.append(annotate('quit', '退出 trust 域'))
    if untrust_intf:
        items.append(annotate('firewall zone untrust', '进入非信任安全域 untrust'))
        items.append(annotate(
            f'add interface {untrust_intf}',
            f'将外网口 {untrust_intf} 加入 untrust'
        ))
        items.append(annotate('quit', '退出 untrust 域'))

    items.append(annotate('security-policy', '进入安全策略视图'))
    items.append(annotate(f'rule name {rule_name}', f'创建策略规则 {rule_name}'))
    items.append(annotate(f'source-zone {src_zone}', f'源安全域 {src_zone}'))
    items.append(annotate(f'destination-zone {dst_zone}', f'目的安全域 {dst_zone}'))
    if src_address:
        items.append(annotate(
            f'source-address {src_address}',
            f'匹配源地址 {src_address}'
        ))
    if dst_address:
        items.append(annotate(
            f'destination-address {dst_address}',
            f'匹配目的地址 {dst_address}'
        ))
    if service:
        items.append(annotate(f'service {service}', f'匹配服务 {service}'))
    items.append(annotate(
        f'action {action}',
        'permit 放行 / deny 拒绝'
    ))
    items.append(annotate('quit', '退出规则'))
    items.append(annotate('quit', '退出安全策略'))
    items.append(annotate('quit', '返回用户视图'))
    return join_commands(items)
