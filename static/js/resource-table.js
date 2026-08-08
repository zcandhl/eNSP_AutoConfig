/* VLAN / 接口 IP：表格 + 弹窗模式（教学向资源管理） */

var TABLE_TECHS = new Set(['vlan', 'interface_ip']);
var vlanTableData = [];
var interfaceTableData = [];
var resourceDialogMode = null; // vlan_create | vlan_port | interface_ip
var pendingFormParams = null;
var applyConfirmResolver = null;

function showTableMode(tech) {
    var formArea = document.getElementById('formArea');
    var tableArea = document.getElementById('tableArea');
    var toolbar = document.getElementById('tableToolbar');
    var btnPort = document.getElementById('btnTablePort');
    var btnPreview = document.getElementById('btnPreview');
    var btnApply = document.getElementById('btnApply');

    if (formArea) formArea.style.display = 'none';
    if (tableArea) tableArea.style.display = '';
    if (toolbar) toolbar.style.display = 'flex';
    if (btnPort) btnPort.style.display = tech === 'vlan' ? '' : 'none';

    // 表格模式：无 pending 时隐藏底部预览/应用，改用弹窗操作
    // 但 CLI 编辑器打开时（含 AI 应用到编辑器）必须保留「写入设备」
    var editor = document.getElementById('configEditor');
    var cliOpen = (typeof currentWorkMode !== 'undefined' && currentWorkMode === 'cli')
        || (editor && editor.style.display !== 'none');
    if (btnPreview) btnPreview.style.display = (pendingFormParams || cliOpen) ? '' : 'none';
    if (btnApply) {
        var batch = document.getElementById('batchMode');
        if (cliOpen) {
            btnApply.style.display = (batch && batch.checked) ? 'none' : '';
        } else {
            btnApply.style.display = (!batch || !batch.checked) && pendingFormParams ? '' : 'none';
        }
    }

    renderResourceTableHeader(tech);
    refreshResourceTable();

    var box = document.getElementById('annotatedCommands');
    if (box && !pendingFormParams) {
        box.innerHTML = '<p class="learn-empty">表格模式：点击「新建」或「配置端口」，填写后预览即可在此看到命令释义</p>';
    }
}

function showFormModeForTech(tech) {
    var formArea = document.getElementById('formArea');
    var tableArea = document.getElementById('tableArea');
    var toolbar = document.getElementById('tableToolbar');
    var btnPreview = document.getElementById('btnPreview');
    var btnApply = document.getElementById('btnApply');

    if (formArea) formArea.style.display = '';
    if (tableArea) tableArea.style.display = 'none';
    if (toolbar) toolbar.style.display = 'none';
    if (btnPreview) btnPreview.style.display = '';
    if (btnApply) {
        var batch = document.getElementById('batchMode');
        btnApply.style.display = batch && batch.checked ? 'none' : '';
    }
    pendingFormParams = null;
}

function renderResourceTableHeader(tech) {
    var head = document.getElementById('resourceTableHead');
    if (!head) return;
    if (tech === 'vlan') {
        head.innerHTML = '<tr><th>VLAN ID</th><th>名称</th><th>状态</th><th>操作</th></tr>';
    } else {
        head.innerHTML = '<tr><th>接口</th><th>IP / 掩码</th><th>状态</th><th>操作</th></tr>';
    }
}

async function refreshResourceTable() {
    var tech = document.getElementById('techSelect').value;
    var body = document.getElementById('resourceTableBody');
    var hint = document.getElementById('tableEmptyHint');
    var port = document.getElementById('deviceSelect').value || currentDevicePort;
    if (!body) return;

    if (!port) {
        body.innerHTML = '';
        if (hint) {
            hint.style.display = '';
            hint.textContent = '请先选择设备，再点击刷新';
        }
        return;
    }

    body.innerHTML = '<tr><td colspan="4">加载中...</td></tr>';
    if (hint) hint.style.display = 'none';

    try {
        if (tech === 'vlan') {
            var res = await fetch('/api/list_vlans', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ port: parseInt(port, 10) })
            });
            var data = await res.json();
            var raw = (data.status === 'success' && (data.vlans || data.data)) || [];
            if (Array.isArray(raw)) {
                vlanTableData = raw;
            } else if (raw && typeof raw === 'object') {
                vlanTableData = Object.keys(raw).map(function (k) { return raw[k]; });
            } else {
                vlanTableData = [];
            }
            renderVlanRows();
        } else if (tech === 'interface_ip') {
            if (typeof manualLoadInterfaces === 'function' && (!interfaceCache || !interfaceCache.length)) {
                await manualLoadInterfaces();
            }
            // 优先用接口缓存；尝试读当前 IP 摘要
            interfaceTableData = (physicalCache && physicalCache.length ? physicalCache : interfaceCache || []).map(function (name) {
                return { name: name, ip: '', status: '' };
            });
            renderInterfaceRows();
        }
    } catch (e) {
        body.innerHTML = '';
        if (hint) {
            hint.style.display = '';
            hint.textContent = '读取失败，可仍通过「新建」配置（设备需已启动）';
        }
    }
}

function renderVlanRows() {
    var body = document.getElementById('resourceTableBody');
    var hint = document.getElementById('tableEmptyHint');
    if (!body) return;
    if (!vlanTableData.length) {
        body.innerHTML = '';
        if (hint) {
            hint.style.display = '';
            hint.textContent = '暂无 VLAN 数据。可点击「新建」创建，或「配置端口」划分接口';
        }
        return;
    }
    if (hint) hint.style.display = 'none';
    body.innerHTML = vlanTableData.map(function (v) {
        var id = v.vlan_id || v.id || v.vlan || '';
        var name = v.name || v.vlan_name || '-';
        var status = v.status || 'up';
        return '<tr>' +
            '<td>' + escapeHtml(String(id)) + '</td>' +
            '<td>' + escapeHtml(String(name)) + '</td>' +
            '<td>' + escapeHtml(String(status)) + '</td>' +
            '<td class="row-actions">' +
            '<button type="button" class="btn-link-sm" onclick="openPortVlanDialog(\'' + escapeHtml(String(id)) + '\')">配端口</button>' +
            '</td></tr>';
    }).join('');
}

function renderInterfaceRows() {
    var body = document.getElementById('resourceTableBody');
    var hint = document.getElementById('tableEmptyHint');
    if (!body) return;
    if (!interfaceTableData.length) {
        body.innerHTML = '';
        if (hint) {
            hint.style.display = '';
            hint.textContent = '暂无接口。请先「读取接口」，或直接点「新建」配置 IP';
        }
        return;
    }
    if (hint) hint.style.display = 'none';
    body.innerHTML = interfaceTableData.map(function (row) {
        var name = row.name || row;
        return '<tr>' +
            '<td>' + escapeHtml(String(name)) + '</td>' +
            '<td>' + escapeHtml(row.ip || '-') + '</td>' +
            '<td>' + escapeHtml(row.status || '-') + '</td>' +
            '<td class="row-actions">' +
            '<button type="button" class="btn-link-sm" onclick="openInterfaceIpDialog(\'' + String(name).replace(/'/g, "\\'") + '\')">配置 IP</button>' +
            '</td></tr>';
    }).join('');
}

function openResourceDialog() {
    var tech = document.getElementById('techSelect').value;
    if (tech === 'vlan') openVlanCreateDialog();
    else if (tech === 'interface_ip') openInterfaceIpDialog();
}

function openVlanCreateDialog() {
    resourceDialogMode = 'vlan_create';
    var title = document.getElementById('resourceEditTitle');
    var form = document.getElementById('resourceEditForm');
    if (title) title.textContent = '新建 VLAN';
    if (form) {
        form.innerHTML =
            fieldHtml('d_vlan_id', 'VLAN ID（可多个，逗号分隔）', '如 10 或 10,20,30') +
            fieldHtml('d_vlan_name', 'VLAN 名称（可选）', '如 STUDENT') +
            fieldHtml('d_vlan_desc', '描述（可选）', '如 学生网段');
    }
    showModal('resourceEditModal');
}

function openPortVlanDialog(presetVlan) {
    resourceDialogMode = 'vlan_port';
    var title = document.getElementById('resourceEditTitle');
    var form = document.getElementById('resourceEditForm');
    if (title) title.textContent = '配置端口 VLAN';
    if (form) {
        form.innerHTML =
            fieldHtml('d_interface', '接口名（单个）', '如 GigabitEthernet0/0/1') +
            fieldHtml('d_batch_ports', '批量端口（可选，逗号分隔）', '如 GE0/0/1,GE0/0/2') +
            selectHtml('d_link_type', '链路类型', [
                { value: 'access', label: 'Access — 接终端，单 VLAN' },
                { value: 'trunk', label: 'Trunk — 接交换机，多 VLAN' },
                { value: 'hybrid', label: 'Hybrid — tagged/untagged 混合' }
            ]) +
            fieldHtml('d_vlan_id', 'VLAN ID / 允许 VLAN', presetVlan || '如 10 或 10,20') +
            fieldHtml('d_pvid', 'PVID（可选）', '如 10') +
            '<div id="d_hybrid_extras" class="form-extras"></div>' +
            '<p class="learn-empty" style="grid-column:1/-1;margin-top:4px;">Access：端口加入该 VLAN；Trunk：填写允许通过的 VLAN 列表</p>';
        setTimeout(function () {
            var lt = document.getElementById('d_link_type');
            if (lt) {
                lt.addEventListener('change', updateHybridExtras);
                updateHybridExtras();
            }
            if (typeof updateInterfaceSelects === 'function' || physicalCache.length) {
                replaceDialogInterface('d_interface');
            }
        }, 0);
    }
    showModal('resourceEditModal');
}

function updateHybridExtras() {
    var lt = document.getElementById('d_link_type');
    var box = document.getElementById('d_hybrid_extras');
    if (!lt || !box) return;
    if (lt.value === 'hybrid') {
        box.innerHTML = fieldHtml('d_hybrid_untagged_vlans', 'Untagged VLANs', '如 10') +
            fieldHtml('d_hybrid_tagged_vlans', 'Tagged VLANs', '如 20,30');
    } else {
        box.innerHTML = '';
    }
}

function openInterfaceIpDialog(presetIntf) {
    resourceDialogMode = 'interface_ip';
    var title = document.getElementById('resourceEditTitle');
    var form = document.getElementById('resourceEditForm');
    if (title) title.textContent = '配置接口 IP';
    if (form) {
        form.innerHTML =
            fieldHtml('d_intf_name', '接口名', presetIntf || '如 GigabitEthernet0/0/0') +
            fieldHtml('d_ip_address', 'IP 地址', '如 192.168.1.1') +
            fieldHtml('d_mask', '子网掩码', '如 255.255.255.0 或 24') +
            fieldHtml('d_intf_desc', '描述（可选）', '如 TO-CORE') +
            selectHtml('d_intf_shutdown', '接口状态', [
                { value: 'undo_shutdown', label: '开启' },
                { value: 'shutdown', label: '关闭' }
            ]) +
            '<p class="learn-empty" style="grid-column:1/-1;">三层交换机物理口会自动生成 undo portswitch</p>';
        setTimeout(function () { replaceDialogInterface('d_intf_name'); }, 0);
    }
    showModal('resourceEditModal');
}

function replaceDialogInterface(id) {
    var el = document.getElementById(id);
    if (!el || el.tagName !== 'INPUT') return;
    var list = physicalCache.length ? physicalCache : interfaceCache;
    if (!list || !list.length) return;
    var select = document.createElement('select');
    select.id = id;
    select.className = 'form-select form-select-sm';
    var empty = document.createElement('option');
    empty.value = '';
    empty.text = '-- 请选择接口 --';
    select.appendChild(empty);
    list.forEach(function (name) {
        var opt = document.createElement('option');
        opt.value = name;
        opt.text = name;
        if (el.value && el.value === name) opt.selected = true;
        select.appendChild(opt);
    });
    if (el.value) select.value = el.value;
    el.parentNode.replaceChild(select, el);
}

function fieldHtml(id, label, placeholder) {
    return '<div class="form-field"><label for="' + id + '">' + label + '</label>' +
        '<input type="text" id="' + id + '" placeholder="' + (placeholder || '') + '"></div>';
}

function selectHtml(id, label, options) {
    var opts = options.map(function (o) {
        return '<option value="' + o.value + '">' + o.label + '</option>';
    }).join('');
    return '<div class="form-field"><label for="' + id + '">' + label + '</label><select id="' + id + '">' + opts + '</select></div>';
}

function showModal(id) {
    var el = document.getElementById(id);
    if (el) el.style.display = 'flex';
}

function hideModal(id) {
    var el = document.getElementById(id);
    if (el) el.style.display = 'none';
}

function closeResourceDialog() {
    hideModal('resourceEditModal');
    resourceDialogMode = null;
}

function val(id) {
    var el = document.getElementById(id);
    return el ? (el.value || '').trim() : '';
}

function buildDialogParams() {
    if (resourceDialogMode === 'vlan_create') {
        return {
            tech: 'vlan',
            params: {
                vlan_operation: 'create',
                vlan_id: val('d_vlan_id'),
                vlan_name: val('d_vlan_name'),
                vlan_desc: val('d_vlan_desc')
            }
        };
    }
    if (resourceDialogMode === 'vlan_port') {
        return {
            tech: 'vlan',
            params: {
                vlan_operation: 'port_config',
                interface: val('d_interface'),
                batch_ports: val('d_batch_ports'),
                link_type: val('d_link_type') || 'access',
                vlan_id: val('d_vlan_id'),
                pvid: val('d_pvid'),
                hybrid_untagged_vlans: val('d_hybrid_untagged_vlans'),
                hybrid_tagged_vlans: val('d_hybrid_tagged_vlans')
            }
        };
    }
    if (resourceDialogMode === 'interface_ip') {
        return {
            tech: 'interface_ip',
            params: {
                intf_name: val('d_intf_name'),
                ip_address: val('d_ip_address'),
                mask: val('d_mask'),
                intf_desc: val('d_intf_desc'),
                intf_shutdown: val('d_intf_shutdown') || 'undo_shutdown'
            }
        };
    }
    return null;
}

async function submitResourceDialog(doApply) {
    var built = buildDialogParams();
    if (!built) return;
    var params = built.params;
    // 掩码前缀转换
    if (params.mask && params.mask.indexOf('.') < 0) {
        var len = parseInt(params.mask, 10);
        if (len >= 0 && len <= 32) {
            var parts = [];
            for (var i = 0; i < 4; i++) {
                if (len >= 8) { parts.push(255); len -= 8; }
                else if (len > 0) { parts.push(256 - Math.pow(2, 8 - len)); len = 0; }
                else { parts.push(0); }
            }
            params.mask = parts.join('.');
        }
    }

    pendingFormParams = { tech: built.tech, params: params };
    document.getElementById('techSelect').value = built.tech;

    var btnPreview = document.getElementById('btnPreview');
    var btnApply = document.getElementById('btnApply');
    if (btnPreview) btnPreview.style.display = '';
    if (btnApply) btnApply.style.display = '';

    closeResourceDialog();

    if (doApply) {
        await pushPendingConfig();
    } else {
        await previewPendingConfig();
    }
}

async function previewPendingConfig() {
    if (!pendingFormParams) {
        alert('请先通过「新建」或「配置端口」填写参数');
        return;
    }
    var terminal = document.getElementById('terminal');
    var tech = pendingFormParams.tech;
    var params = pendingFormParams.params;
    switchPanel('terminal');
    terminal.innerHTML = '⏳ 正在生成配置预览...\n';
    try {
        var res = await fetch('/api/preview_config', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                tech: tech,
                params: params,
                device_type: typeof getDeviceType === 'function' ? getDeviceType() : ''
            })
        });
        var data = await res.json();
        if (data.status === 'success') {
            terminal.innerHTML += '✅ 预览成功\n\n' + data.config + '\n';
            if (data.annotations && typeof renderAnnotatedCommands === 'function') {
                renderAnnotatedCommands(data.annotations, null);
            }
            terminal.innerHTML += '\n💡 确认后点击「写入设备」\n';
        } else {
            terminal.innerHTML += '❌ ' + (data.msg || '预览失败') + '\n';
            if (typeof renderAnnotatedCommands === 'function') {
                renderAnnotatedCommands([], (data.msg || '').replace(/^\/\/\s*错误：?/, ''));
            }
        }
    } catch (e) {
        terminal.innerHTML += '❌ 预览请求失败\n';
    }
    terminal.scrollTop = terminal.scrollHeight;
}

async function pushPendingConfig() {
    if (!pendingFormParams) {
        alert('请先通过「新建」或「配置端口」填写参数');
        return;
    }
    var port = document.getElementById('deviceSelect').value || currentDevicePort;
    if (!port) { alert('请先选择设备'); return; }

    var tech = pendingFormParams.tech;
    var params = pendingFormParams.params;
    var terminal = document.getElementById('terminal');
    switchPanel('terminal');

    // 先预览确认
    try {
        var prevRes = await fetch('/api/preview_config', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                tech: tech,
                params: params,
                device_type: typeof getDeviceType === 'function' ? getDeviceType() : ''
            })
        });
        var prevData = await prevRes.json();
        if (prevData.status !== 'success') {
            terminal.innerHTML = '❌ ' + (prevData.msg || '配置生成失败') + '\n';
            return;
        }
        if (prevData.annotations && typeof renderAnnotatedCommands === 'function') {
            renderAnnotatedCommands(prevData.annotations, null);
        }
        if (typeof showApplyConfirm === 'function') {
            var ok = await showApplyConfirm(prevData.config, port, TECH_NAMES[tech] || tech);
            if (!ok) {
                terminal.innerHTML += 'ℹ️ 已取消应用\n';
                return;
            }
        } else if (!confirm('确认将配置写入设备？\n\n' + prevData.config)) {
            return;
        }
    } catch (e) {
        terminal.innerHTML = '❌ 无法生成预览\n';
        return;
    }

    terminal.innerHTML += '⏳ 正在下发...\n';
    try {
        var res = await fetch('/api/push_config', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                port: parseInt(port, 10),
                tech: tech,
                params: params,
                device_type: typeof getDeviceType === 'function' ? getDeviceType() : ''
            })
        });
        var data = await res.json();
        terminal.innerHTML += (data.log || data.msg || JSON.stringify(data)) + '\n';
        if (data.status === 'success') {
            pendingFormParams = null;
            refreshResourceTable();
            if (typeof addHistory === 'function') {
                addHistory('push_config', { tech: tech, port: port });
            }
        }
    } catch (e2) {
        terminal.innerHTML += '❌ 下发失败，请确认设备已启动\n';
    }
    terminal.scrollTop = terminal.scrollHeight;
}

function showApplyConfirm(commands, deviceName, techLabel) {
    return new Promise(function (resolve) {
        var modal = document.getElementById('applyConfirmModal');
        var desc = document.getElementById('applyConfirmDesc');
        var pre = document.getElementById('applyConfirmCommands');
        if (!modal || !pre) {
            resolve(confirm('确认应用配置到 ' + deviceName + '？'));
            return;
        }
        if (desc) desc.textContent = '即将向「' + deviceName + '」下发「' + techLabel + '」配置：';
        pre.textContent = commands;
        applyConfirmResolver = resolve;
        modal.style.display = 'flex';
    });
}

function closeApplyConfirm(ok) {
    hideModal('applyConfirmModal');
    if (applyConfirmResolver) {
        applyConfirmResolver(!!ok);
        applyConfirmResolver = null;
    }
}

/** 供 changeTech / ui-bridge 调用 */
function applyResourceModeForTech(tech) {
    if (TABLE_TECHS.has(tech)) {
        showTableMode(tech);
    } else {
        showFormModeForTech(tech);
    }
}
