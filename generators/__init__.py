"""配置生成器包：按交换 / 路由 / 服务分组。"""
from generators.switching import config_vlan, config_eth_trunk, config_stp
from generators.routing import (
    config_interface_ip,
    config_static_route,
    config_rip,
    config_ospf,
    config_bgp,
    config_isis,
)
from generators.services import (
    config_dhcp,
    config_virtual_interface,
    config_acl,
    config_nat,
    config_vrrp,
    config_wlan,
    config_firewall_policy,
)

CONFIG_GENERATORS = {
    'interface_ip': config_interface_ip,
    'vlan': config_vlan,
    'dhcp': config_dhcp,
    'virtual_interface': config_virtual_interface,
    'eth_trunk': config_eth_trunk,
    'stp': config_stp,
    'static_route': config_static_route,
    'rip': config_rip,
    'ospf': config_ospf,
    'bgp': config_bgp,
    'isis': config_isis,
    'acl': config_acl,
    'nat': config_nat,
    'vrrp': config_vrrp,
    'wlan': config_wlan,
    'firewall_policy': config_firewall_policy,
}


def generate_annotated(tech, params, device_category='unknown'):
    """
    返回 dict:
      text: 命令文本
      annotations: [{cmd, explain}, ...]
      commands: 命令行列表
    """
    if tech not in CONFIG_GENERATORS:
        text = '// 错误：未知的配置类型\n'
        return {
            'text': text,
            'annotations': [{'cmd': text.strip(), 'explain': '未知技术类型'}],
            'commands': [],
        }
    params = dict(params or {})
    params['_device_category'] = device_category
    text, annotations = CONFIG_GENERATORS[tech](params)
    commands = [
        a['cmd'] for a in annotations
        if a.get('cmd') and not str(a['cmd']).startswith('//')
    ]
    return {
        'text': text,
        'annotations': annotations,
        'commands': commands,
    }
