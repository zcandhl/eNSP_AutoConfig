/* 教学 UI 桥接：课程菜单、实时注解、与旧脚本兼容（表单增强见 tech-forms-enhance.js） */

function collectCurrentParams() {
    var params = {};
    var formArea = document.getElementById('formArea');
    if (!formArea) return params;
    var elements = formArea.querySelectorAll('input, select, textarea');
    for (var i = 0; i < elements.length; i++) {
        var el = elements[i];
        if (!el.id || el.id.indexOf('p_') !== 0) continue;
        var key = el.id.replace('p_', '');
        if (el.tagName === 'SELECT' && el.multiple) {
            var vals = Array.from(el.selectedOptions).map(function (o) { return o.value; }).filter(Boolean);
            if (vals.length) params[key] = vals.join(',');
        } else if (el.value) {
            params[key] = el.value;
        }
    }
    // 兼容旧 VLAN 表单字段 → 新生成器
    if (params.vlan_action && !params.vlan_operation) {
        var map = { create: 'create', assign: 'port_config', create_and_assign: 'full' };
        params.vlan_operation = map[params.vlan_action] || 'full';
    }
    if (params.trunk_allowed_vlans && !params.vlan_id && params.vlan_operation === 'port_config') {
        params.vlan_id = params.trunk_allowed_vlans;
    }
    return params;
}

function normalizeParamsForApi(params) {
    params = Object.assign({}, params || {});
    if (params.vlan_action && !params.vlan_operation) {
        var map = { create: 'create', assign: 'port_config', create_and_assign: 'full' };
        params.vlan_operation = map[params.vlan_action] || 'full';
    }
    return params;
}

function renderConfigMenu() {
    var nav = document.getElementById('configMenu');
    if (!nav || typeof CONFIG_MENU === 'undefined') return;
    var currentTech = document.getElementById('techSelect').value;
    var available = (typeof currentAvailableTechs !== 'undefined' && currentAvailableTechs.length)
        ? currentAvailableTechs
        : Object.keys(TECH_NAMES || {});
    var html = '';
    CONFIG_MENU.forEach(function (group) {
        html += '<div class="config-menu-group"><div class="config-menu-group-title">' + group.group + '</div>';
        group.items.forEach(function (item) {
            var disabled = available.length && available.indexOf(item.tech) < 0;
            var active = item.tech === currentTech ? ' active' : '';
            var dis = disabled ? ' disabled' : '';
            html += '<a class="config-menu-item' + active + dis + '" data-tech="' + item.tech + '">' +
                item.label + (disabled ? ' <small>(不适用)</small>' : '') + '</a>';
        });
        html += '</div>';
    });
    nav.innerHTML = html;
    nav.querySelectorAll('.config-menu-item:not(.disabled)').forEach(function (el) {
        el.onclick = function () {
            document.getElementById('techSelect').value = el.dataset.tech;
            changeTech();
            renderConfigMenu();
        };
    });
}

function updateBreadcrumb() {
    var bc = document.getElementById('breadcrumb');
    if (!bc) return;
    var tech = document.getElementById('techSelect').value;
    var name = (TECH_NAMES[tech] || tech || '').replace(/^[^\s]+\s/, '');
    var select = document.getElementById('deviceSelect');
    var devName = select && select.selectedIndex > 0 ? select.options[select.selectedIndex].text : '';
    var parts = ['<span class="bc-item">教学配置</span>'];
    if (devName) parts.push('<span class="bc-sep"></span><span class="bc-item">' + devName + '</span>');
    if (name) parts.push('<span class="bc-sep"></span><span class="bc-item bc-active">' + name + '</span>');
    bc.innerHTML = parts.join('');
    var title = document.getElementById('configPanelTitle');
    if (title && tech) {
        title.innerHTML = '<i class="fas fa-sliders-h"></i> ' + (TECH_NAMES[tech] || tech);
    }
}

async function previewConfig() {
    var tech = document.getElementById('techSelect').value;
    if (typeof TABLE_TECHS !== 'undefined' && TABLE_TECHS.has(tech)) {
        return previewPendingConfig();
    }
    var port = document.getElementById('deviceSelect').value;
    var terminal = document.getElementById('terminal');
    if (!port) { alert('请先解析拓扑并选择设备'); return; }
    updateStepIndicator(3);
    switchPanel('terminal');
    var result = await validateAndPreviewConfig();
    if (result && result.success) {
        terminal.innerHTML += '\n💡 右侧学习区可对照命令释义，确认后点击「写入设备」。\n';
        if (typeof refreshLivePreview === 'function') refreshLivePreview();
    }
    terminal.scrollTop = terminal.scrollHeight;
}

// 包装原有函数
(function wrapCoreFunctions() {
    var _changeTech = changeTech;
    changeTech = function () {
        var tech = document.getElementById('techSelect').value;
        // VLAN / 接口 IP：表格模式；其它技术走原表单
        if (typeof TABLE_TECHS !== 'undefined' && TABLE_TECHS.has(tech)) {
            pendingFormParams = null;
            applyResourceModeForTech(tech);
            renderConfigMenu();
            updateBreadcrumb();
            if (typeof onTechChangedForLearn === 'function') onTechChangedForLearn(tech);
        } else {
            if (typeof showFormModeForTech === 'function') showFormModeForTech(tech);
            _changeTech.apply(this, arguments);
            renderConfigMenu();
            updateBreadcrumb();
            if (typeof onTechChangedForLearn === 'function') onTechChangedForLearn(tech);
            if (tech === 'nat' && document.getElementById('nat_extras') && !document.getElementById('p_acl_num')) {
                bindNatExtras();
            }
        }
        var btnSave = document.getElementById('btnSaveDevice');
        var saveCfg = document.getElementById('saveConfigBtn');
        if (btnSave && saveCfg) btnSave.disabled = saveCfg.disabled;
        if (typeof renderTechMenu === 'function') renderTechMenu();
        if (typeof updateTeachContextBar === 'function') updateTeachContextBar();
        var ph = document.getElementById('formPlaceholder');
        if (ph) ph.style.display = 'none';
    };

    var _updateTechSelect = updateTechSelect;
    updateTechSelect = function () {
        _updateTechSelect.apply(this, arguments);
        renderConfigMenu();
        updateBreadcrumb();
    };

    var _pushConfig = pushConfig;
    pushConfig = async function () {
        var editor = document.getElementById('configEditor');
        if (editor && editor.style.display !== 'none') {
            return pushCustomConfig();
        }
        var tech = document.getElementById('techSelect').value;
        if (typeof TABLE_TECHS !== 'undefined' && TABLE_TECHS.has(tech)) {
            return pushPendingConfig();
        }
        return _pushConfig.apply(this, arguments);
    };

    var _validateAndPreviewConfig = validateAndPreviewConfig;
    validateAndPreviewConfig = async function () {
        // 用增强采集（含 textarea）再交给原逻辑：临时写入 form 隐藏域不现实，直接重写流程
        var tech = document.getElementById('techSelect').value;
        var terminal = document.getElementById('terminal');
        var params = normalizeParamsForApi(collectCurrentParams());
        if (params.mask && params.mask.indexOf('.') < 0) {
            var len = parseInt(params.mask, 10);
            if (len >= 0 && len <= 32) {
                var maskParts = [];
                for (var i = 0; i < 4; i++) {
                    if (len >= 8) { maskParts.push(255); len -= 8; }
                    else if (len > 0) { maskParts.push(256 - Math.pow(2, 8 - len)); len = 0; }
                    else { maskParts.push(0); }
                }
                params.mask = maskParts.join('.');
            }
        }
        var validationErrors = validateForm(tech, params);
        // 放宽：多行字段已填时跳过部分单字段校验
        if (params.networks || params.routes || params.peers) {
            validationErrors = validationErrors.filter(function (e) {
                return e.indexOf('不能为空') < 0 || (e.indexOf('Router') >= 0 || e.indexOf('AS') >= 0);
            });
        }
        if (validationErrors.length > 0) {
            terminal.innerHTML = '❌ 表单验证失败:\n';
            validationErrors.forEach(function (error) { terminal.innerHTML += '- ' + error + '\n'; });
            return false;
        }
        terminal.innerHTML = '⏳ 正在验证配置参数...\n';
        try {
            var res = await fetch('/api/validate_config', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ tech: tech, params: params })
            });
            var data = await res.json();
            if (!data.valid) {
                terminal.innerHTML += '❌ 配置验证失败: ' + data.error + '\n';
                return false;
            }
            terminal.innerHTML += '✅ 配置参数验证通过\n';
        } catch (e) {
            terminal.innerHTML += '❌ 配置验证失败，请检查网络连接\n';
            return false;
        }
        terminal.innerHTML += '⏳ 正在生成配置预览...\n';
        try {
            var res2 = await fetch('/api/preview_config', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ tech: tech, params: params, device_type: getDeviceType() })
            });
            var data2 = await res2.json();
            if (data2.status === 'success') {
                terminal.innerHTML += '✅ 配置预览生成成功\n\n📋 生成的配置命令:\n' + data2.config + '\n';
                if (data2.annotations && typeof renderAnnotatedCommands === 'function') {
                    renderAnnotatedCommands(data2.annotations, null);
                }
                return { success: true, params: params };
            }
            terminal.innerHTML += '❌ 配置预览生成失败: ' + data2.msg + '\n';
            return false;
        } catch (e2) {
            terminal.innerHTML += '❌ 配置预览生成失败，请检查网络连接\n';
            return false;
        }
    };

    // 保留引用避免 lint
    void _validateAndPreviewConfig;
})();

function bindNatExtras() {
    var mode = document.getElementById('p_nat_mode');
    var extras = document.getElementById('nat_extras');
    if (!mode || !extras) return;
    var update = function () {
        if (mode.value === 'easyip') {
            extras.innerHTML = makeExtraField('p_acl_num', 'ACL 编号', '如 2000') +
                makeExtraField('p_src_network', '源网络', '如 192.168.1.0') +
                makeExtraField('p_src_wildcard', '反掩码', '如 0.0.0.255') +
                makeExtraField('p_out_interface', '出接口', '如 GigabitEthernet0/0/1');
        } else {
            extras.innerHTML = makeExtraField('p_out_interface', '出接口', '如 GigabitEthernet0/0/1') +
                makeExtraField('p_protocol', '协议', '如 tcp') +
                makeExtraField('p_global_port', '公网端口', '如 8080') +
                makeExtraField('p_inner_ip', '内网 IP', '如 192.168.1.100') +
                makeExtraField('p_inner_port', '内网端口', '如 80');
        }
        if (typeof updateInterfaceSelects === 'function') setTimeout(updateInterfaceSelects, 0);
        if (typeof scheduleLivePreview === 'function') scheduleLivePreview();
    };
    mode.addEventListener('change', update);
    update();
}

function openCliMode() {
    // 勿再调用 setWorkMode('cli')，避免与 command-annotate 互相递归
    currentWorkMode = 'cli';
    var cfgBtn = document.getElementById('modeConfigBtn');
    var cliBtn = document.getElementById('modeCliBtn');
    if (cfgBtn) cfgBtn.classList.toggle('active', false);
    if (cliBtn) cliBtn.classList.toggle('active', true);
    switchPanel('editor');
}

// 设备选择时同步保存按钮
(function hookDeviceSelect() {
    document.addEventListener('change', function (e) {
        if (e.target && e.target.id === 'deviceSelect') {
            var btnSave = document.getElementById('btnSaveDevice');
            var saveCfg = document.getElementById('saveConfigBtn');
            if (btnSave) btnSave.disabled = !e.target.value;
            if (saveCfg) saveCfg.disabled = !e.target.value;
            updateBreadcrumb();
            if (typeof renderTechMenu === 'function') renderTechMenu();
            if (typeof updateTeachContextBar === 'function') updateTeachContextBar();
        }
    });
})();

var _origInitTheme = initTheme;
initTheme = function () {
    var saved = localStorage.getItem('ensp-theme') || 'light';
    switchTheme(saved);
};

var _uploadTopo = uploadTopo;
uploadTopo = async function () {
    if (typeof setImportStatus === 'function') {
        setImportStatus('loading', '正在解析拓扑并绘制左侧拓扑图…');
    }
    var ok = await _uploadTopo.apply(this, arguments);
    renderConfigMenu();
    updateBreadcrumb();
    var saveCfg = document.getElementById('saveConfigBtn');
    var btnSave = document.getElementById('btnSaveDevice');
    if (btnSave && saveCfg) btnSave.disabled = saveCfg.disabled;
    if (ok) {
        var n = (typeof deviceDataList !== 'undefined' && deviceDataList) ? deviceDataList.length : 0;
        var links = (window.topologyGraph && window.topologyGraph.links) ? window.topologyGraph.links.length : 0;
        if (typeof setImportStatus === 'function') {
            setImportStatus('ok', '导入成功：可配置设备 ' + n + ' 台，链路 ' + links + ' 条。左侧已显示拓扑图，请点击设备继续。');
        }
        if (typeof onTopoUploadedForTeach === 'function') {
            onTopoUploadedForTeach();
        }
    } else if (typeof setImportStatus === 'function') {
        setImportStatus('err', '导入失败。请确认：① 文件来自 eNSP「另存为」；② 拓扑里有路由器/交换机（Console 端口不为 0）。');
    }
    return ok;
};

window.addEventListener('load', function () {
    if (typeof initLearnPanel === 'function') initLearnPanel();
    renderConfigMenu();
    updateBreadcrumb();
    var tech = document.getElementById('techSelect').value;
    if (typeof onTechChangedForLearn === 'function') onTechChangedForLearn(tech);
});
