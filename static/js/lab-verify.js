/* 二期：实验包向导 + 配置验证助手 */

var labPackCache = [];
var currentLabPackId = null;
var currentLabBuild = null;

async function loadLabPackList() {
    var box = document.getElementById('labPackList');
    try {
        var res = await fetch('/api/lab_packs');
        var data = await res.json();
        labPackCache = (data.status === 'success' && data.packs) || [];
        if (!box) return;
        if (!labPackCache.length) {
            box.innerHTML = '<p class="sidebar-empty-hint">暂无实验包</p>';
            return;
        }
        box.innerHTML = labPackCache.map(function (p) {
            return '<div class="template-item lab-pack-item" data-id="' + p.id + '" onclick="selectLabPack(\'' + p.id + '\')">' +
                '<div style="font-weight:600;">' + escapeHtml(p.title) + '</div>' +
                '<div style="font-size:11px;opacity:.75;">' + escapeHtml(p.difficulty || '') + ' · ' + escapeHtml(p.summary || '') + '</div>' +
                '</div>';
        }).join('');
    } catch (e) {
        if (box) box.innerHTML = '<p class="sidebar-empty-hint">实验包加载失败</p>';
    }
}

function selectLabPack(packId) {
    currentLabPackId = packId;
    document.querySelectorAll('.lab-pack-item').forEach(function (el) {
        el.classList.toggle('active', el.getAttribute('data-id') === packId);
    });
    openLabPackPanel(packId);
}

async function openLabPackPanel(packId) {
    packId = packId || currentLabPackId;
    var modal = document.getElementById('labPackModal');
    var title = document.getElementById('labPackTitle');
    var body = document.getElementById('labPackBody');
    if (!modal || !body) return;

    if (!labPackCache.length) {
        await loadLabPackList();
    }

    // 顶栏「实验课」：未指定包时先展示列表
    if (!packId) {
        if (title) title.textContent = '实验课';
        if (!labPackCache.length) {
            body.innerHTML = '<p class="learn-empty">暂无实验包</p>';
        } else {
            body.innerHTML = '<p class="lab-summary">选择一门实验课开始引导配置：</p>' +
                labPackCache.map(function (p) {
                    return '<div class="template-item lab-pack-item" data-id="' + p.id + '" onclick="selectLabPack(\'' + p.id + '\')">' +
                        '<div style="font-weight:600;">' + escapeHtml(p.title) + '</div>' +
                        '<div style="font-size:11px;opacity:.75;">' + escapeHtml(p.difficulty || '') + ' · ' + escapeHtml(p.summary || '') + '</div>' +
                        '</div>';
                }).join('');
        }
        modal.style.display = 'flex';
        return;
    }

    currentLabPackId = packId;
    body.innerHTML = '<p class="learn-empty">加载实验包...</p>';
    modal.style.display = 'flex';

    try {
        var res = await fetch('/api/lab_packs/' + encodeURIComponent(packId));
        var data = await res.json();
        if (data.status !== 'success') {
            body.innerHTML = '<p class="learn-error">' + escapeHtml(data.msg || '加载失败') + '</p>';
            return;
        }
        var pack = data.pack;
        if (title) title.textContent = pack.title || '实验课向导';
        var html = '<p class="lab-summary">' + escapeHtml(pack.summary || '') + '</p>';
        if (pack.tips && pack.tips.length) {
            html += '<ul class="learn-points">';
            pack.tips.forEach(function (t) { html += '<li>' + escapeHtml(t) + '</li>'; });
            html += '</ul>';
        }
        html += '<div class="resource-edit-form" id="labPackFields">';
        (pack.fields || []).forEach(function (f) {
            var def = (pack.defaults && pack.defaults[f.key]) || '';
            html += '<div class="form-field"><label for="lab_' + f.key + '">' + escapeHtml(f.label) + '</label>' +
                '<input type="text" id="lab_' + f.key + '" placeholder="' + escapeHtml(f.placeholder || '') +
                '" value="' + escapeHtml(def) + '"></div>';
        });
        html += '</div>';
        html += '<div class="lab-actions">' +
            '<button class="btn btn-primary btn-sm" onclick="buildCurrentLabPack()"><i class="fas fa-magic"></i> 生成分步配置</button>' +
            '</div>';
        html += '<div id="labPackSteps" class="lab-steps"></div>';
        body.innerHTML = html;
    } catch (e) {
        body.innerHTML = '<p class="learn-error">请求失败</p>';
    }
}

function closeLabPackModal() {
    var modal = document.getElementById('labPackModal');
    if (modal) modal.style.display = 'none';
}

function collectLabVariables() {
    var vars = {};
    var box = document.getElementById('labPackFields');
    if (!box) return vars;
    box.querySelectorAll('input').forEach(function (el) {
        var key = el.id.replace(/^lab_/, '');
        if (el.value) vars[key] = el.value.trim();
    });
    return vars;
}

async function buildCurrentLabPack() {
    if (!currentLabPackId) return;
    var stepsBox = document.getElementById('labPackSteps');
    if (stepsBox) stepsBox.innerHTML = '<p class="learn-empty">生成中...</p>';
    try {
        var res = await fetch('/api/lab_packs/' + encodeURIComponent(currentLabPackId) + '/build', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                variables: collectLabVariables(),
                device_category: typeof currentDeviceCategory !== 'undefined' ? currentDeviceCategory : 'unknown'
            })
        });
        var data = await res.json();
        currentLabBuild = data;
        if (data.status !== 'success') {
            if (stepsBox) stepsBox.innerHTML = '<p class="learn-error">' + escapeHtml(data.msg || '生成失败') + '</p>';
            return;
        }
        renderLabSteps(data);
    } catch (e) {
        if (stepsBox) stepsBox.innerHTML = '<p class="learn-error">生成请求失败</p>';
    }
}

function renderLabSteps(data) {
    var stepsBox = document.getElementById('labPackSteps');
    if (!stepsBox) return;
    var html = '<h4 style="margin:12px 0 8px;">分步配置（' + (data.steps || []).length + ' 步）</h4>';
    (data.steps || []).forEach(function (step, idx) {
        html += '<div class="lab-step-card">' +
            '<div class="lab-step-head"><strong>步骤 ' + (idx + 1) + '：' + escapeHtml(step.title) + '</strong>' +
            (step.device_role ? ' <span class="pending-tag">' + escapeHtml(step.device_role) + '</span>' : '') +
            '</div>' +
            '<p class="cmd-explain">' + escapeHtml(step.explain || '') + '</p>' +
            '<pre class="confirm-cmd-preview">' + escapeHtml(step.text || '') + '</pre>' +
            '<div class="lab-step-actions">' +
            '<button class="btn btn-outline-primary btn-sm" onclick="previewLabStep(' + idx + ')">预览到学习区</button> ' +
            '<button class="btn btn-primary btn-sm" onclick="applyLabStep(' + idx + ')">写入当前设备</button> ' +
            '<button class="btn btn-outline-success btn-sm" onclick="verifyLabStep(' + idx + ')">验证</button>' +
            '</div></div>';
    });
    stepsBox.innerHTML = html;
}

function previewLabStep(idx) {
    if (!currentLabBuild || !currentLabBuild.steps || !currentLabBuild.steps[idx]) return;
    var step = currentLabBuild.steps[idx];
    if (typeof renderAnnotatedCommands === 'function') {
        renderAnnotatedCommands(step.annotations || [], null);
    }
    var terminal = document.getElementById('terminal');
    if (terminal) {
        switchPanel('terminal');
        terminal.innerHTML = '📋 实验步骤预览：' + step.title + '\n\n' + (step.text || '') + '\n';
    }
}

async function applyLabStep(idx) {
    if (!currentLabBuild || !currentLabBuild.steps || !currentLabBuild.steps[idx]) return;
    var step = currentLabBuild.steps[idx];
    var port = document.getElementById('deviceSelect').value || currentDevicePort;
    if (!port) { alert('请先选择要写入的设备'); return; }
    if (!step.text || step.error) { alert('该步骤配置无效'); return; }

    var terminal = document.getElementById('terminal');
    switchPanel('terminal');
    if (typeof showApplyConfirm === 'function') {
        var ok = await showApplyConfirm(step.text, port, step.title);
        if (!ok) return;
    } else if (!confirm('确认写入步骤：' + step.title + '？')) {
        return;
    }

    terminal.innerHTML += '⏳ 写入步骤：' + step.title + '\n';
    try {
        var res = await fetch('/api/push_custom_config', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ port: parseInt(port, 10), config: step.text })
        });
        var data = await res.json();
        terminal.innerHTML += (data.log || data.msg || '') + '\n';
        if (data.status === 'success' && step.verify) {
            terminal.innerHTML += '💡 可点击「验证」对照 display 输出\n';
        }
    } catch (e) {
        terminal.innerHTML += '❌ 写入失败\n';
    }
}

async function verifyLabStep(idx) {
    if (!currentLabBuild || !currentLabBuild.steps || !currentLabBuild.steps[idx]) return;
    var step = currentLabBuild.steps[idx];
    return runConfigVerify({
        tech: step.tech,
        params: step.params,
        verify: step.verify
    });
}

async function runConfigVerify(options) {
    options = options || {};
    var port = document.getElementById('deviceSelect').value || currentDevicePort;
    if (!port) { alert('请先选择设备'); return; }

    var tech = options.tech || document.getElementById('techSelect').value;
    var params = options.params;
    if (!params && typeof collectCurrentParams === 'function') {
        params = typeof normalizeParamsForApi === 'function'
            ? normalizeParamsForApi(collectCurrentParams())
            : collectCurrentParams();
    }
    if (!params && typeof pendingFormParams !== 'undefined' && pendingFormParams) {
        params = pendingFormParams.params;
        tech = pendingFormParams.tech || tech;
    }
    params = params || {};

    var terminal = document.getElementById('terminal');
    switchPanel('terminal');
    terminal.innerHTML = '🔍 正在采集 display 输出并对照预期...\n';

    try {
        var res = await fetch('/api/verify_config', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                port: parseInt(port, 10),
                tech: tech,
                params: params,
                verify: options.verify || {}
            })
        });
        var data = await res.json();
        if (data.status !== 'success') {
            terminal.innerHTML += '❌ ' + (data.msg || '验证失败') + '\n';
            return data;
        }
        terminal.innerHTML += (data.passed ? '✅ ' : '⚠️ ') + (data.summary || '') + '\n\n';
        (data.checks || []).forEach(function (c) {
            terminal.innerHTML += (c.ok ? '  ✓ ' : '  ✗ ') + '期望包含「' + c.expect + '」\n';
        });
        (data.outputs || []).forEach(function (o) {
            terminal.innerHTML += '\n--- ' + o.command + ' ---\n' + (o.output || '').slice(0, 2500) + '\n';
        });
        // 学习区简要展示
        var box = document.getElementById('annotatedCommands');
        if (box) {
            box.innerHTML = '<div class="cmd-annotate-list">' +
                (data.checks || []).map(function (c) {
                    return '<div class="cmd-annotate-item"><code class="cmd-line">' +
                        escapeHtml(c.expect) + '</code><div class="cmd-explain">' +
                        (c.ok ? '已在设备输出中找到' : '未找到，请检查配置或等待协议收敛') +
                        '</div></div>';
                }).join('') + '</div>';
        }
        terminal.scrollTop = terminal.scrollHeight;
        return data;
    } catch (e) {
        terminal.innerHTML += '❌ 验证请求失败\n';
    }
}

// 页面加载时拉实验包列表
window.addEventListener('load', function () {
    loadLabPackList();
});
