/* 课程模块导航（不重复声明 script.js 中的状态变量） */
var CONFIG_MENU = [
    { group: '二层交换', items: [
        { tech: 'vlan', label: 'VLAN / Trunk' },
        { tech: 'stp', label: 'STP / MSTP' },
        { tech: 'eth_trunk', label: 'Eth-Trunk' }
    ]},
    { group: '三层与路由', items: [
        { tech: 'interface_ip', label: '接口 IP' },
        { tech: 'static_route', label: '静态路由' },
        { tech: 'rip', label: 'RIP' },
        { tech: 'ospf', label: 'OSPF' },
        { tech: 'bgp', label: 'BGP' },
        { tech: 'isis', label: 'IS-IS' }
    ]},
    { group: '网络服务', items: [
        { tech: 'dhcp', label: 'DHCP' },
        { tech: 'virtual_interface', label: '虚拟接口' },
        { tech: 'vrrp', label: 'VRRP' }
    ]},
    { group: '安全与无线', items: [
        { tech: 'acl', label: 'ACL' },
        { tech: 'nat', label: 'NAT' },
        { tech: 'firewall_policy', label: '防火墙策略' },
        { tech: 'wlan', label: 'WLAN' }
    ]}
];

var currentWorkMode = 'config';
var learnPanelCollapsed = false;
var techGuideCache = {};
