"""三层与路由：接口 IP / 静态路由 / RIP / OSPF / BGP / IS-IS。"""
from generators.common import annotate, join_commands, split_csv, split_lines, error_result


def config_interface_ip(params):
    intf = params.get('intf_name', '')
    ip = params.get('ip_address', '')
    mask = params.get('mask', '')
    desc = params.get('intf_desc', '')
    shutdown = params.get('intf_shutdown', 'undo_shutdown')
    dot1q_vid = params.get('dot1q_vid', '') or params.get('vlan_id', '')
    dev_cat = params.get('_device_category', 'unknown')
    if not intf or not ip or not mask:
        return error_result('接口名、IP 地址、掩码不能为空')

    items = [
        annotate('system-view', '进入系统视图'),
        annotate(f'interface {intf}', f'进入接口 {intf}'),
    ]
    intf_lower = intf.lower()
    # 子接口：封装 Dot1Q（单臂路由）
    if '.' in intf and dot1q_vid:
        items.append(annotate(
            f'dot1q termination vid {dot1q_vid}',
            f'子接口封装 VLAN {dot1q_vid}（单臂路由常用）'
        ))
        items.append(annotate(
            'arp broadcast enable',
            '子接口开启 ARP 广播，保证终端可学到网关'
        ))
    elif dev_cat in ('switch', 'l3_switch') and not intf_lower.startswith(
        ('vlanif', 'loopback', 'null')
    ) and '.' not in intf:
        items.append(annotate(
            'undo portswitch',
            '三层交换机物理口默认二层，需关闭二层才能配 IP'
        ))
    if desc:
        items.append(annotate(f'description {desc}', '设置接口描述'))
    items.append(annotate(f'ip address {ip} {mask}', f'配置接口 IP {ip}/{mask}'))
    if shutdown == 'shutdown':
        items.append(annotate('shutdown', '关闭接口'))
    else:
        items.append(annotate('undo shutdown', '开启接口'))
    items.append(annotate('quit', '退出接口视图'))
    items.append(annotate('quit', '返回用户视图'))
    return join_commands(items)


def _parse_static_routes(params):
    """支持单条字段，或多行 routes 文本：dest mask next_hop|out_intf"""
    routes = []
    multi = params.get('routes', '')
    if multi:
        for line in split_lines(multi):
            parts = line.split()
            if len(parts) < 3:
                continue
            dest, mask, third = parts[0], parts[1], parts[2]
            entry = {'dest': dest, 'mask': mask}
            if third[0].isdigit() or '.' in third:
                # 下一跳 IP 或出接口（接口名通常含字母）
                if any(c.isalpha() for c in third):
                    entry['out_interface'] = third
                else:
                    entry['next_hop'] = third
                    if len(parts) >= 4:
                        entry['out_interface'] = parts[3]
            else:
                entry['out_interface'] = third
            routes.append(entry)
    if not routes:
        dest = params.get('dest_network', '')
        mask = params.get('mask', '')
        if dest and mask:
            routes.append({
                'dest': dest,
                'mask': mask,
                'next_hop': params.get('next_hop', '').strip(),
                'out_interface': params.get('out_interface', '').strip(),
            })
    return routes


def config_static_route(params):
    routes = _parse_static_routes(params)
    if not routes:
        return error_result('目的网络和掩码不能为空（可填单条或多行路由）')

    items = [annotate('system-view', '进入系统视图')]
    for r in routes:
        dest, mask = r['dest'], r['mask']
        next_hop = (r.get('next_hop') or '').strip()
        out_intf = (r.get('out_interface') or '').strip()
        if next_hop and out_intf:
            cmd = f'ip route-static {dest} {mask} {out_intf} {next_hop}'
            explain = f'静态路由：到 {dest}/{mask} 经 {out_intf} 下一跳 {next_hop}'
        elif next_hop:
            cmd = f'ip route-static {dest} {mask} {next_hop}'
            explain = f'静态路由：到 {dest}/{mask}，下一跳 {next_hop}'
        elif out_intf:
            cmd = f'ip route-static {dest} {mask} {out_intf}'
            explain = f'静态路由：到 {dest}/{mask}，出接口 {out_intf}'
        else:
            return error_result('每条静态路由需填写下一跳 IP 或出接口')
        items.append(annotate(cmd, explain))
    items.append(annotate('quit', '返回用户视图'))
    return join_commands(items)


def config_rip(params):
    proc = params.get('process_id', '1') or '1'
    version = params.get('rip_version', '2') or '2'
    networks = split_lines(params.get('networks', '')) or split_csv(params.get('network', ''))
    silent = split_csv(params.get('silent_intf', '') or params.get('silent_interfaces', ''))
    if not networks:
        return error_result('宣告网络不能为空（可填多个，每行或逗号分隔）')

    items = [
        annotate('system-view', '进入系统视图'),
        annotate(f'rip {proc}', f'启动 RIP 进程 {proc}'),
        annotate(f'version {version}', f'使用 RIP 版本 {version}（推荐 v2）'),
    ]
    if str(version) == '2':
        items.append(annotate('undo summary', '关闭自动汇总，保留子网信息'))
    for net in networks:
        # 允许 "192.168.1.0" 或带掩码忽略第二段
        net_addr = net.split()[0]
        items.append(annotate(f'network {net_addr}', f'在网段 {net_addr} 上启用 RIP'))
    for intf in silent:
        items.append(annotate(
            f'silent-interface {intf}',
            f'接口 {intf} 只接收不发送 RIP 更新（常用于用户侧）'
        ))
    items.append(annotate('quit', '退出 RIP 视图'))
    items.append(annotate('quit', '返回用户视图'))
    return join_commands(items)


def config_ospf(params):
    proc = params.get('process_id', '1') or '1'
    rid = params.get('router_id', '')
    area_type = params.get('area_type', 'normal')
    silent_intf = params.get('silent_intf', '')

    # 多 area / 多 network：networks 文本，每行 "area network wildcard [type]"
    # 或兼容旧字段 area_id + network + wildcard_mask
    net_lines = split_lines(params.get('networks', ''))
    entries = []
    if net_lines:
        for line in net_lines:
            parts = line.split()
            if len(parts) >= 3:
                entries.append({
                    'area': parts[0],
                    'network': parts[1],
                    'wildcard': parts[2],
                    'type': parts[3] if len(parts) >= 4 else area_type,
                })
            elif len(parts) == 2:
                entries.append({
                    'area': params.get('area_id', '0'),
                    'network': parts[0],
                    'wildcard': parts[1],
                    'type': area_type,
                })
    else:
        area = params.get('area_id', '0')
        network = params.get('network', '')
        wildcard = params.get('wildcard_mask', '')
        if network and wildcard:
            entries.append({
                'area': area,
                'network': network,
                'wildcard': wildcard,
                'type': area_type,
            })

    if not rid:
        return error_result('Router ID 不能为空')
    if not entries:
        return error_result('宣告网段不能为空（可填多行：区域 网段 反掩码）')

    items = [
        annotate('system-view', '进入系统视图'),
        annotate(f'ospf {proc} router-id {rid}', f'启动 OSPF 进程 {proc}，Router-ID={rid}'),
    ]
    # 按 area 分组
    by_area = {}
    for e in entries:
        by_area.setdefault(e['area'], []).append(e)

    for area, nets in by_area.items():
        items.append(annotate(f'area {area}', f'进入 OSPF 区域 {area}'))
        atype = nets[0].get('type', 'normal')
        if atype == 'stub':
            items.append(annotate('stub', '配置为 Stub 区域（不进外部 LSA）'))
        elif atype == 'nssa':
            items.append(annotate('nssa', '配置为 NSSA 区域'))
        for e in nets:
            items.append(annotate(
                f"network {e['network']} {e['wildcard']}",
                f"宣告网段 {e['network']}（反掩码 {e['wildcard']}）到区域 {area}"
            ))
        items.append(annotate('quit', '退出区域视图'))

    for intf in split_csv(silent_intf):
        items.append(annotate(
            f'silent-interface {intf}',
            f'静默接口 {intf}：不发送 Hello，适合连接终端的网段'
        ))
    items.append(annotate('quit', '退出 OSPF 视图'))
    items.append(annotate('quit', '返回用户视图'))
    return join_commands(items)


def config_bgp(params):
    as_num = params.get('as_number', '')
    rid = params.get('router_id', '')
    peers_text = params.get('peers', '')
    networks_text = params.get('networks', '')
    ebgp_max_hop = params.get('ebgp_max_hop', '')
    update_source = params.get('update_source', '') or params.get('connect_interface', '')
    import_direct = params.get('import_direct', '')
    import_ospf = params.get('import_ospf', '')
    peer_description = params.get('peer_description', '')

    peers = []
    if peers_text:
        for line in split_lines(peers_text):
            parts = line.split()
            if len(parts) >= 2:
                peers.append({'ip': parts[0], 'as': parts[1]})
    if not peers and params.get('peer_ip') and params.get('peer_as'):
        peers.append({'ip': params['peer_ip'], 'as': params['peer_as']})

    networks = []
    if networks_text:
        for line in split_lines(networks_text):
            parts = line.split()
            if len(parts) >= 2:
                networks.append({'net': parts[0], 'mask': parts[1]})
    if not networks and params.get('network') and params.get('mask'):
        networks.append({'net': params['network'], 'mask': params['mask']})

    if not as_num or not rid:
        return error_result('本地 AS 号和 Router ID 不能为空')
    if not peers:
        return error_result('至少配置一个 BGP 邻居（IP 与 AS）')
    if not networks and not import_direct and not import_ospf:
        return error_result('至少宣告一个网段，或开启 import-route')

    items = [
        annotate('system-view', '进入系统视图'),
        annotate(f'bgp {as_num}', f'启动 BGP，本地 AS={as_num}'),
        annotate(f'router-id {rid}', f'设置 BGP Router-ID 为 {rid}'),
    ]
    for p in peers:
        items.append(annotate(
            f"peer {p['ip']} as-number {p['as']}",
            f"建立邻居 {p['ip']}（对方 AS {p['as']}）"
        ))
        if peer_description:
            items.append(annotate(
                f"peer {p['ip']} description {peer_description}",
                '为邻居添加描述，便于实验识别'
            ))
        if ebgp_max_hop:
            items.append(annotate(
                f"peer {p['ip']} ebgp-max-hop {ebgp_max_hop}",
                f'允许 EBGP 多跳（max-hop={ebgp_max_hop}），非直连邻居时使用'
            ))
        if update_source:
            items.append(annotate(
                f"peer {p['ip']} connect-interface {update_source}",
                f'指定建邻源接口 {update_source}（常用 Loopback）'
            ))
    for n in networks:
        items.append(annotate(
            f"network {n['net']} mask {n['mask']}",
            f"向 BGP 宣告网段 {n['net']}/{n['mask']}"
        ))
    if str(import_direct).lower() in ('1', 'true', 'yes', 'on'):
        items.append(annotate('import-route direct', '引入直连路由到 BGP'))
    if import_ospf:
        items.append(annotate(
            f'import-route ospf {import_ospf}',
            f'引入 OSPF 进程 {import_ospf} 的路由到 BGP'
        ))
    items.append(annotate('quit', '退出 BGP 视图'))
    items.append(annotate('quit', '返回用户视图'))
    return join_commands(items)


def config_isis(params):
    proc = params.get('process_id', '1') or '1'
    net = params.get('net_entity', '')
    level = params.get('isis_level', '')
    interfaces = split_csv(params.get('interfaces', '') or params.get('interface', ''))
    circuit_type = params.get('circuit_type', '')  # p2p / broadcast
    isis_cost = params.get('isis_cost', '')
    circuit_level = params.get('circuit_level', '')
    if not net or not interfaces:
        return error_result('NET 实体和接口不能为空')

    items = [
        annotate('system-view', '进入系统视图'),
        annotate(f'isis {proc}', f'启动 IS-IS 进程 {proc}'),
        annotate(f'network-entity {net}', f'配置 NET：{net}'),
    ]
    if level in ('level-1', 'level-2', 'level-1-2'):
        items.append(annotate(f'is-level {level}', f'设置路由器级别为 {level}'))
    items.append(annotate('quit', '退出 IS-IS 视图'))
    for intf in interfaces:
        items.append(annotate(f'interface {intf}', f'进入接口 {intf}'))
        items.append(annotate(f'isis enable {proc}', f'在接口上启用 IS-IS 进程 {proc}'))
        if circuit_type in ('p2p', 'point-to-point'):
            items.append(annotate(
                'isis circuit-type p2p',
                '设为点到点电路，加快收敛、减少 DIS 选举'
            ))
        elif circuit_type == 'broadcast':
            items.append(annotate('isis circuit-type broadcast', '设为广播型电路'))
        if circuit_level in ('level-1', 'level-2', 'level-1-2'):
            items.append(annotate(
                f'isis circuit-level {circuit_level}',
                f'接口级别 {circuit_level}'
            ))
        if isis_cost:
            items.append(annotate(
                f'isis cost {isis_cost}',
                f'设置接口开销为 {isis_cost}（越小越优）'
            ))
        items.append(annotate('quit', '退出接口视图'))
    items.append(annotate('quit', '返回用户视图'))
    return join_commands(items)
