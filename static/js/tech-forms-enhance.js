/* 增强各技术表单字段（在 script.js 的 techForms 之上追加，不重新声明 const） */

function makeTextareaField(id, label, placeholder, rows) {
    return '<div class="form-field form-field-full"><label for="' + id + '">' + label + '</label>' +
        '<textarea id="' + id + '" rows="' + (rows || 3) + '" placeholder="' + (placeholder || '') + '"></textarea></div>';
}

(function enhanceTechForms() {
    if (typeof techForms === 'undefined' || typeof makeField !== 'function') return;

    var origEth = techForms.eth_trunk;
    techForms.eth_trunk = function () {
        return (origEth ? origEth() : '') +
            makeSelect('p_load_balance', '负载分担', [
                { value: 'src-dst-ip', label: '源/目的 IP' },
                { value: 'src-ip', label: '源 IP' },
                { value: 'dst-ip', label: '目的 IP' },
                { value: 'src-dst-mac', label: '源/目的 MAC' }
            ]);
    };

    var origStp = techForms.stp;
    techForms.stp = function () {
        return (origStp ? origStp() : '') +
            makeField('p_edge_port', '边缘端口（可选）', '如 GE0/0/1,GE0/0/2');
    };

    techForms.static_route = function () {
        return makeField('p_dest_network', '目的网络', '如 10.0.0.0') +
            makeField('p_mask', '子网掩码', '如 255.255.255.0') +
            makeField('p_next_hop', '下一跳 IP（可选）', '如 192.168.1.254') +
            makeField('p_out_interface', '出接口（可选）', '如 GigabitEthernet0/0/1') +
            makeTextareaField('p_routes', '多条路由（可选，每行一条）',
                '格式：目的网段 掩码 下一跳\n例：10.0.0.0 255.255.255.0 192.168.1.254', 3);
    };

    techForms.rip = function () {
        return makeField('p_process_id', '进程 ID', '默认 1') +
            makeSelect('p_rip_version', 'RIP 版本', [
                { value: '2', label: 'RIPv2（推荐）' },
                { value: '1', label: 'RIPv1' }
            ]) +
            makeTextareaField('p_networks', '宣告网段（可多行）', '每行一个网段，如 192.168.1.0', 3) +
            makeField('p_network', '或单网段', '如 192.168.1.0') +
            makeField('p_silent_intf', '静默接口（可选）', '逗号分隔');
    };

    techForms.ospf = function () {
        return makeField('p_process_id', '进程 ID', '如 1') +
            makeField('p_router_id', 'Router ID', '如 1.1.1.1') +
            makeField('p_area_id', '默认区域 ID', '如 0') +
            makeField('p_network', '宣告网段（单条）', '如 192.168.1.0') +
            makeField('p_wildcard_mask', '反掩码', '如 0.0.0.255') +
            makeSelect('p_area_type', '区域类型', [
                { value: 'normal', label: '普通区域' },
                { value: 'stub', label: 'Stub' },
                { value: 'nssa', label: 'NSSA' }
            ]) +
            makeTextareaField('p_networks', '多区域/多网段（可选）',
                '每行：区域 网段 反掩码 [stub|nssa]', 3) +
            makeField('p_silent_intf', '静默接口（可选）', '逗号分隔');
    };

    techForms.acl = function () {
        return makeSelect('p_acl_type', 'ACL 类型', [
            { value: 'standard', label: '标准 ACL (2000-2999)' },
            { value: 'extended', label: '扩展 ACL (3000-3999)' }
        ]) +
            makeSelect('p_acl_action', '动作', [
                { value: 'permit', label: 'Permit' },
                { value: 'deny', label: 'Deny' }
            ]) +
            '<div id="acl_extras" class="form-extras"></div>' +
            makeField('p_apply_interface', '应用到接口（推荐）', '如 GigabitEthernet0/0/1') +
            makeSelect('p_apply_direction', '应用方向', [
                { value: 'inbound', label: '入方向 inbound' },
                { value: 'outbound', label: '出方向 outbound' }
            ]);
    };

    techForms.nat = function () {
        return makeSelect('p_nat_mode', 'NAT 模式', [
            { value: 'easyip', label: 'Easy IP' },
            { value: 'server', label: 'NAT Server' }
        ]) +
            '<div id="nat_extras" class="form-extras"></div>';
    };

    techForms.bgp = function () {
        return makeField('p_as_number', '本地 AS 号', '如 65001') +
            makeField('p_router_id', 'Router ID', '如 1.1.1.1') +
            makeField('p_peer_ip', '对等体 IP', '如 10.0.0.2') +
            makeField('p_peer_as', '对等体 AS', '如 65002') +
            makeField('p_network', '宣告网络', '如 192.168.1.0') +
            makeField('p_mask', '子网掩码', '如 255.255.255.0') +
            makeTextareaField('p_peers', '多个邻居（可选）', '每行：邻居IP AS号', 2) +
            makeTextareaField('p_networks', '多个网段（可选）', '每行：网段 掩码', 2) +
            makeField('p_ebgp_max_hop', 'EBGP max-hop（可选）', '如 2') +
            makeField('p_update_source', '建邻源接口（可选）', '如 LoopBack0') +
            makeField('p_import_ospf', '引入 OSPF 进程（可选）', '如 1') +
            makeSelect('p_import_direct', '引入直连路由', [
                { value: '', label: '否' },
                { value: '1', label: '是' }
            ]);
    };

    techForms.isis = function () {
        return makeField('p_process_id', '进程 ID', '如 1') +
            makeField('p_net_entity', 'NET 实体', '如 49.0001.0000.0000.0001.00') +
            makeSelect('p_isis_level', '路由器级别', [
                { value: '', label: '默认' },
                { value: 'level-1', label: 'level-1' },
                { value: 'level-2', label: 'level-2' },
                { value: 'level-1-2', label: 'level-1-2' }
            ]) +
            makeField('p_interface', '接口（可多个）', '逗号分隔') +
            makeSelect('p_circuit_type', '电路类型（可选）', [
                { value: '', label: '默认' },
                { value: 'p2p', label: '点到点 p2p' },
                { value: 'broadcast', label: '广播 broadcast' }
            ]) +
            makeField('p_isis_cost', '接口开销（可选）', '如 10') +
            makeSelect('p_circuit_level', '接口级别（可选）', [
                { value: '', label: '默认' },
                { value: 'level-1', label: 'level-1' },
                { value: 'level-2', label: 'level-2' },
                { value: 'level-1-2', label: 'level-1-2' }
            ]);
    };

    techForms.wlan = function () {
        return makeGroup('AC 源接口', makeField('p_ac_source_interface', '源接口', '如 Vlanif100')) +
            makeGroup('域与国家码',
                makeField('p_domain_profile_name', '域模板名', '如 default') +
                makeField('p_country_code', '国家码（可选）', '如 CN')) +
            makeGroup('SSID',
                makeField('p_ssid_profile_name', 'SSID 模板名', '如 ssid1') +
                makeField('p_ssid_name', 'SSID 名称', '如 Campus-WiFi')) +
            makeGroup('安全',
                makeField('p_security_profile_name', '安全模板名', '如 sec1') +
                makeSelect('p_security_mode', '安全模式', [
                    { value: 'wpa2_psk', label: 'WPA2-PSK' },
                    { value: 'wpa3_sae', label: 'WPA3-SAE' },
                    { value: 'open', label: '开放（演示）' }
                ]) +
                makeField('p_psk_password', '密码', '至少 8 位')) +
            makeGroup('VAP',
                makeField('p_vap_profile_name', 'VAP 模板名', '如 vap1') +
                makeField('p_service_vlan', '业务 VLAN', '如 100') +
                makeSelect('p_forward_mode', '转发模式', [
                    { value: 'tunnel', label: '隧道转发' },
                    { value: 'direct', label: '直接转发' }
                ])) +
            makeGroup('AP 组与射频',
                makeField('p_ap_group_name', 'AP 组名', '如 default') +
                makeSelect('p_enable_radio_24', '启用 2.4G', [{ value: '1', label: '是' }, { value: '0', label: '否' }]) +
                makeSelect('p_enable_radio_5', '启用 5G', [{ value: '1', label: '是' }, { value: '0', label: '否' }]) +
                makeField('p_channel_24', '2.4G 信道（可选）', '如 6') +
                makeField('p_channel_5', '5G 信道（可选）', '如 36') +
                makeField('p_power_24', '2.4G 功率（可选）', '如 20') +
                makeField('p_power_5', '5G 功率（可选）', '如 20')) +
            makeGroup('AP 上线',
                makeField('p_ap_id', 'AP ID', '如 0') +
                makeField('p_ap_mac', 'AP MAC', '如 00e0-fc12-3456') +
                makeField('p_ap_name', 'AP 名称', '如 AP001'));
    };

    techForms.firewall_policy = function () {
        return makeField('p_trust_interface', 'Trust 区接口', '如 GigabitEthernet0/0/1') +
            makeField('p_untrust_interface', 'Untrust 区接口', '如 GigabitEthernet0/0/0') +
            makeField('p_rule_name', '策略规则名', '如 permit_web') +
            makeField('p_source_zone', '源安全域', '默认 trust') +
            makeField('p_destination_zone', '目的安全域', '默认 untrust') +
            makeField('p_source_address', '源地址（可选）', '如 192.168.1.0/24') +
            makeField('p_destination_address', '目的地址（可选）', 'any') +
            makeField('p_service', '服务（可选）', '如 http') +
            makeSelect('p_policy_action', '动作', [
                { value: 'permit', label: 'permit 放行' },
                { value: 'deny', label: 'deny 拒绝' }
            ]);
    };
})();
