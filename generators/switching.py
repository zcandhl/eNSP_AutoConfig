"""二层交换：VLAN / Eth-Trunk / STP。"""
from generators.common import annotate, join_commands, split_csv, format_vlan_list, error_result


def config_vlan(params):
    operation = params.get('vlan_operation')
    if not operation:
        action = params.get('vlan_action', 'full')
        operation = {
            'create': 'create',
            'assign': 'port_config',
            'create_and_assign': 'full',
        }.get(action, 'full')
    vlan_id = params.get('vlan_id', '') or params.get('trunk_allowed_vlans', '')
    vlan_name = params.get('vlan_name', '')
    vlan_desc = params.get('vlan_desc', '')
    interface = params.get('interface', '')
    link_type = params.get('link_type', 'access').lower()
    pvid = params.get('pvid', '')
    batch_ports = params.get('batch_ports', '')  # 批量端口，逗号分隔

    items = [annotate('system-view', '进入系统视图')]

    if operation in ('create', 'full'):
        if not vlan_id:
            return error_result('VLAN ID 不能为空')
        vlan_ids = split_csv(vlan_id)
        if len(vlan_ids) > 1:
            items.append(annotate(
                f"vlan batch {' '.join(vlan_ids)}",
                f'批量创建 VLAN：{", ".join(vlan_ids)}'
            ))
        else:
            items.append(annotate(f'vlan {vlan_id}', f'创建 VLAN {vlan_id}'))
            if vlan_name:
                items.append(annotate(f'name {vlan_name}', '为 VLAN 命名，便于识别'))
            if vlan_desc:
                items.append(annotate(f'description {vlan_desc}', '设置 VLAN 描述'))
            items.append(annotate('quit', '退出 VLAN 视图'))

    ports = []
    if operation in ('port_config', 'full'):
        if batch_ports:
            ports = split_csv(batch_ports)
        elif interface:
            ports = [interface]
        if not ports:
            return error_result('接口名不能为空（可填写单个接口或批量端口）')

        for port in ports:
            items.append(annotate(f'interface {port}', f'进入接口 {port}'))
            items.append(annotate(
                f'port link-type {link_type}',
                {
                    'access': 'Access：接入终端，只属于一个 VLAN',
                    'trunk': 'Trunk：连接交换机/路由器，可承载多个 VLAN',
                    'hybrid': 'Hybrid：可同时有 tagged/untagged VLAN'
                }.get(link_type, f'设置链路类型为 {link_type}')
            ))
            if link_type == 'access':
                if not vlan_id:
                    return error_result('Access 端口需要指定 VLAN ID')
                final_pvid = pvid if pvid else vlan_id.split(',')[0].strip()
                items.append(annotate(
                    f'port default vlan {final_pvid}',
                    f'将接口划入 VLAN {final_pvid}（Access）'
                ))
            elif link_type == 'trunk':
                final_pvid = pvid if pvid else '1'
                if final_pvid != '1':
                    items.append(annotate(
                        f'port trunk pvid vlan {final_pvid}',
                        f'设置 Trunk 口本征 VLAN（PVID）为 {final_pvid}'
                    ))
                allowed = format_vlan_list(vlan_id)
                items.append(annotate(
                    f'port trunk allow-pass vlan {allowed}',
                    f'允许 VLAN {allowed} 通过 Trunk'
                ))
            elif link_type == 'hybrid':
                final_pvid = pvid if pvid else (split_csv(vlan_id)[0] if vlan_id else '1')
                items.append(annotate(
                    f'port hybrid pvid vlan {final_pvid}',
                    f'设置 Hybrid PVID 为 {final_pvid}'
                ))
                untagged = format_vlan_list(params.get('hybrid_untagged_vlans', vlan_id if vlan_id else '1'))
                tagged = params.get('hybrid_tagged_vlans', '')
                items.append(annotate(
                    f'port hybrid untagged vlan {untagged}',
                    f'Hybrid 以 untagged 方式放行 VLAN {untagged}'
                ))
                if tagged:
                    items.append(annotate(
                        f'port hybrid tagged vlan {format_vlan_list(tagged)}',
                        f'Hybrid 以 tagged 方式放行 VLAN {format_vlan_list(tagged)}'
                    ))
            items.append(annotate('quit', '退出接口视图'))

    items.append(annotate('quit', '返回用户视图'))
    return join_commands(items)


def config_eth_trunk(params):
    trunk_id = params.get('trunk_id', '')
    members = params.get('member_interfaces', '')
    mode = params.get('mode', 'manual')
    load_balance = params.get('load_balance', 'src-dst-ip')
    if not trunk_id or not members:
        return error_result('Trunk ID 和成员接口不能为空')

    member_list = split_csv(members)
    if not member_list:
        return error_result('请至少指定一个成员接口')

    items = [
        annotate('system-view', '进入系统视图'),
        annotate(f'interface Eth-Trunk{trunk_id}', f'创建/进入 Eth-Trunk {trunk_id}'),
        annotate(f'load-balance {load_balance}', f'设置负载分担方式：{load_balance}'),
        annotate('quit', '退出 Eth-Trunk 视图'),
    ]
    for member in member_list:
        items.append(annotate(f'interface {member}', f'进入成员口 {member}'))
        items.append(annotate(f'eth-trunk {trunk_id}', f'将接口加入 Eth-Trunk {trunk_id}'))
        items.append(annotate('quit', '退出接口视图'))
    if mode == 'lacp':
        items.append(annotate(f'interface Eth-Trunk{trunk_id}', '再次进入聚合口配置 LACP'))
        items.append(annotate('mode lacp', '启用 LACP 动态聚合（推荐跨设备）'))
        items.append(annotate('quit', '退出 Eth-Trunk 视图'))
    items.append(annotate('quit', '返回用户视图'))
    return join_commands(items)


def config_stp(params):
    mode = params.get('stp_mode', 'stp').lower()
    edge_port = params.get('edge_port', '')
    root_priority = params.get('priority', '') or params.get('root_priority', '')
    instance_priority = params.get('instance_priority', '')
    instance_for_priority = params.get('instance_id', '0')

    items = [annotate('system-view', '进入系统视图')]

    if mode == 'stp':
        items.append(annotate('stp mode stp', '启用传统 STP（较慢，了解原理用）'))
    elif mode == 'rstp':
        items.append(annotate('stp mode rstp', '启用 RSTP，收敛更快'))
    else:
        region = params.get('region_name', '')
        instance = params.get('instance_id', '')
        vlan_range = params.get('vlan_range', '')
        if not region or not instance or not vlan_range:
            return error_result('MSTP 需要区域名、实例 ID 和 VLAN 范围')
        items.extend([
            annotate('stp mode mstp', '启用 MSTP（多实例生成树）'),
            annotate('stp region-configuration', '进入 MST 域配置'),
            annotate(f'region-name {region}', f'设置域名 {region}（同域设备需一致）'),
            annotate(f'instance {instance} vlan {vlan_range}', f'实例 {instance} 映射 VLAN {vlan_range}'),
            annotate('active region-configuration', '激活域配置，使其生效'),
            annotate('quit', '退出域配置视图'),
        ])

    if root_priority:
        if mode == 'mstp' and instance_priority:
            items.append(annotate(
                f'stp instance {instance_for_priority} priority {instance_priority}',
                f'设置实例 {instance_for_priority} 桥优先级（越小越易成根）'
            ))
        else:
            items.append(annotate(
                f'stp priority {root_priority}',
                f'设置桥优先级为 {root_priority}（越小越易成为根桥）'
            ))

    if edge_port:
        for intf in split_csv(edge_port):
            items.append(annotate(f'interface {intf}', f'进入接口 {intf}'))
            items.append(annotate(
                'stp edged-port enable',
                '边缘端口：连接终端，跳过协商以加快收敛'
            ))
            items.append(annotate('quit', '退出接口视图'))

    items.append(annotate('quit', '返回用户视图'))
    return join_commands(items)
