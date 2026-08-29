/* 学习区：知识点卡片 + 实时命令注解 + AI 页签 */

var _livePreviewTimer = null;
var currentLearnTab = 'teach';

function syncLearnCollapsedLayout() {
    var split = document.querySelector('.main-body.work-split');
    if (split) split.classList.toggle('learn-collapsed', !!learnPanelCollapsed);
}

function toggleLearnPanel(forceExpand) {
    var panel = document.getElementById('learnPanel');
    var btn = document.getElementById('learnToggleBtn');
    if (!panel) return;
    if (forceExpand === true) {
        learnPanelCollapsed = false;
    } else if (forceExpand === false) {
        learnPanelCollapsed = true;
    } else {
        learnPanelCollapsed = !learnPanelCollapsed;
    }
    panel.classList.toggle('collapsed', learnPanelCollapsed);
    syncLearnCollapsedLayout();
    if (btn) btn.classList.toggle('active', !learnPanelCollapsed);
    try {
        localStorage.setItem('ensp-learn-collapsed', learnPanelCollapsed ? '1' : '0');
    } catch (e) { /* ignore */ }
}

function switchLearnTab(tab) {
    currentLearnTab = tab === 'ai' ? 'ai' : 'teach';
    var teachPane = document.getElementById('learnPaneTeach');
    var aiPane = document.getElementById('learnPaneAI');
    var tabTeach = document.getElementById('learnTabTeach');
    var tabAI = document.getElementById('learnTabAI');
    var isAI = currentLearnTab === 'ai';
    if (teachPane) teachPane.style.display = isAI ? 'none' : 'flex';
    if (aiPane) aiPane.style.display = isAI ? 'flex' : 'none';
    if (tabTeach) {
        tabTeach.classList.toggle('active', !isAI);
        tabTeach.setAttribute('aria-selected', !isAI ? 'true' : 'false');
    }
    if (tabAI) {
        tabAI.classList.toggle('active', isAI);
        tabAI.setAttribute('aria-selected', isAI ? 'true' : 'false');
    }
    var topAI = document.getElementById('btnOpenAI');
    if (topAI) topAI.classList.toggle('active', isAI && !learnPanelCollapsed);
    if (isAI && typeof updateAIContextBar === 'function') updateAIContextBar();
    try { localStorage.setItem('ensp-learn-tab', currentLearnTab); } catch (e) { /* ignore */ }
}

/** 展开学习区并切到 AI（顶栏 / 更多入口） */
function openLearnAI() {
    toggleLearnPanel(true);
    switchLearnTab('ai');
    var input = document.getElementById('aiChatInput');
    if (input) setTimeout(function () { input.focus(); }, 80);
}

function toggleAIPanel() {
    // 兼容旧调用：改为打开学习区 AI
    openLearnAI();
}

function initLearnPanel() {
    try {
        learnPanelCollapsed = localStorage.getItem('ensp-learn-collapsed') === '1';
    } catch (e) {
        learnPanelCollapsed = false;
    }
    var panel = document.getElementById('learnPanel');
    var btn = document.getElementById('learnToggleBtn');
    if (panel) panel.classList.toggle('collapsed', learnPanelCollapsed);
    syncLearnCollapsedLayout();
    if (btn) btn.classList.toggle('active', !learnPanelCollapsed);
    var tab = 'teach';
    try { tab = localStorage.getItem('ensp-learn-tab') || 'teach'; } catch (e) { /* ignore */ }
    switchLearnTab(tab);
}

function setWorkMode(mode) {
    currentWorkMode = mode;
    var cfgBtn = document.getElementById('modeConfigBtn');
    var cliBtn = document.getElementById('modeCliBtn');
    if (cfgBtn) cfgBtn.classList.toggle('active', mode === 'config');
    if (cliBtn) cliBtn.classList.toggle('active', mode === 'cli');
    if (mode === 'cli') {
        if (typeof switchPanel === 'function') switchPanel('editor');
        // CLI / AI 应用到编辑器后必须露出底部「写入设备」
        if (typeof ensureCliApplyButtonVisible === 'function') {
            ensureCliApplyButtonVisible();
        }
    } else {
        if (typeof switchPanel === 'function') switchPanel('terminal');
        if (typeof changeTech === 'function') changeTech();
    }
}

/** 生成器未给释义时，按命令关键字回退匹配 */
var CMD_EXPLAIN_FALLBACK = [
    { re: /^system-view/i, t: '进入系统视图' },
    { re: /^vlan batch/i, t: '批量创建 VLAN' },
    { re: /^vlan\s+\d+/i, t: '创建/进入 VLAN' },
    { re: /^port link-type/i, t: '设置端口链路类型' },
    { re: /^port default vlan/i, t: 'Access 口加入指定 VLAN' },
    { re: /^port trunk allow-pass/i, t: 'Trunk 口允许 VLAN 通过' },
    { re: /^undo portswitch/i, t: '关闭二层交换，以便配置三层 IP' },
    { re: /^ip address/i, t: '配置接口 IP 地址' },
    { re: /^ip route-static/i, t: '配置静态路由' },
    { re: /^ospf\s+/i, t: '启动 OSPF 进程' },
    { re: /^area\s+/i, t: '进入 OSPF 区域' },
    { re: /^network\s+/i, t: '宣告网段' },
    { re: /^silent-interface/i, t: '静默接口（不发送协议报文）' },
    { re: /^rip\s+/i, t: '启动 RIP 进程' },
    { re: /^bgp\s+/i, t: '启动 BGP' },
    { re: /^peer\s+/i, t: '配置 BGP 邻居' },
    { re: /^acl\s+/i, t: '创建/进入 ACL' },
    { re: /^rule\s+/i, t: '配置 ACL 规则' },
    { re: /^traffic-filter/i, t: '将 ACL 应用到接口方向' },
    { re: /^dhcp enable/i, t: '全局启用 DHCP' },
    { re: /^stp mode/i, t: '设置生成树模式' },
    { re: /^eth-trunk/i, t: '加入链路聚合组' },
    { re: /^nat outbound/i, t: '出接口 NAT（Easy IP）' },
    { re: /^vrrp vrid/i, t: '配置 VRRP 备份组' },
    { re: /^quit$/i, t: '退出当前视图' },
    { re: /^return$/i, t: '返回用户视图' }
];

function fallbackExplain(cmd) {
    for (var i = 0; i < CMD_EXPLAIN_FALLBACK.length; i++) {
        if (CMD_EXPLAIN_FALLBACK[i].re.test(cmd)) return CMD_EXPLAIN_FALLBACK[i].t;
    }
    return '';
}

function annotationsFromConfigText(text) {
    if (!text) return [];
    return String(text).split(/\r?\n/).map(function (line) {
        var cmd = line.trim();
        if (!cmd || cmd.indexOf('//') === 0 || cmd.indexOf('#') === 0) return null;
        return { cmd: cmd, explain: fallbackExplain(cmd) };
    }).filter(Boolean);
}

function renderAnnotatedCommands(annotations, errorMsg) {
    var box = document.getElementById('annotatedCommands');
    if (!box) return;
    if (errorMsg) {
        box.innerHTML = '<p class="learn-error">' + escapeHtml(errorMsg) + '</p>';
        return;
    }
    var list = annotations || [];
    // 无释义时用关键字模板回退
    list = list.map(function (item) {
        var cmd = item.cmd || '';
        var explain = item.explain || fallbackExplain(cmd);
        return { cmd: cmd, explain: explain };
    });
    if (!list.length) {
        box.innerHTML = '<p class="learn-empty">填写参数后，将实时显示 VRP 命令与中文释义</p>';
        return;
    }
    var html = '<div class="cmd-annotate-list">';
    list.forEach(function (item) {
        var cmd = item.cmd || '';
        if (cmd.indexOf('// 预览') === 0) return;
        var explain = item.explain || '';
        html += '<div class="cmd-annotate-item">' +
            '<code class="cmd-line">' + escapeHtml(cmd) + '</code>' +
            (explain ? '<div class="cmd-explain">' + escapeHtml(explain) + '</div>' : '') +
            '</div>';
    });
    html += '</div>';
    box.innerHTML = html;
}

function escapeHtml(s) {
    return String(s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function renderTechGuide(tech, guide) {
    var titleEl = document.getElementById('techGuideTitle');
    var bodyEl = document.getElementById('techGuideBody');
    var listEl = document.getElementById('techMistakesList');
    if (!guide) {
        if (titleEl) titleEl.textContent = '知识点';
        if (bodyEl) bodyEl.innerHTML = '<p class="learn-empty">暂无该技术的教学说明</p>';
        if (listEl) listEl.innerHTML = '<li class="learn-empty">暂无</li>';
        return;
    }
    if (titleEl) titleEl.textContent = guide.title || TECH_NAMES[tech] || tech;
    var html = '';
    if (guide.what) html += '<p><strong>是什么</strong>：' + escapeHtml(guide.what) + '</p>';
    if (guide.when) html += '<p><strong>何时用</strong>：' + escapeHtml(guide.when) + '</p>';
    if (guide.key_points && guide.key_points.length) {
        html += '<p><strong>要点</strong></p><ul class="learn-points">';
        guide.key_points.forEach(function (p) {
            html += '<li>' + escapeHtml(p) + '</li>';
        });
        html += '</ul>';
    }
    if (bodyEl) bodyEl.innerHTML = html || '<p class="learn-empty">暂无</p>';
    if (listEl) {
        if (guide.common_mistakes && guide.common_mistakes.length) {
            listEl.innerHTML = guide.common_mistakes.map(function (m) {
                return '<li>' + escapeHtml(m) + '</li>';
            }).join('');
        } else {
            listEl.innerHTML = '<li class="learn-empty">暂无</li>';
        }
    }
}

async function loadTechGuide(tech) {
    if (!tech) return;
    if (techGuideCache[tech]) {
        renderTechGuide(tech, techGuideCache[tech]);
        return;
    }
    try {
        var data = await Api.techGuide(tech);
        if (data.status === 'success' && data.guide) {
            techGuideCache[tech] = data.guide;
            renderTechGuide(tech, data.guide);
        } else {
            renderTechGuide(tech, null);
        }
    } catch (e) {
        renderTechGuide(tech, null);
    }
}

function scheduleLivePreview() {
    if (_livePreviewTimer) clearTimeout(_livePreviewTimer);
    _livePreviewTimer = setTimeout(function () {
        refreshLivePreview();
    }, 400);
}

function bindLivePreviewListeners() {
    var formArea = document.getElementById('formArea');
    if (!formArea) return;
    formArea.removeEventListener('input', scheduleLivePreview);
    formArea.removeEventListener('change', scheduleLivePreview);
    formArea.addEventListener('input', scheduleLivePreview);
    formArea.addEventListener('change', scheduleLivePreview);
}

async function refreshLivePreview() {
    var techSelect = document.getElementById('techSelect');
    if (!techSelect) return;
    var tech = techSelect.value;
    if (!tech) return;

    var params;
    try {
        if (typeof pendingFormParams !== 'undefined' && pendingFormParams && pendingFormParams.params) {
            params = pendingFormParams.params;
        } else if (typeof collectCurrentParams === 'function') {
            params = typeof normalizeParamsForApi === 'function'
                ? normalizeParamsForApi(collectCurrentParams())
                : collectCurrentParams();
        }
    } catch (e) {
        return;
    }
    if (!params || !Object.keys(params).length) {
        renderAnnotatedCommands([], null);
        return;
    }

    var filled = Object.keys(params).some(function (k) {
        return params[k] !== '' && params[k] != null && k.indexOf('_') !== 0;
    });
    if (!filled) {
        renderAnnotatedCommands([], null);
        return;
    }

    var device_type = '';
    var dev = deviceDataList.find(function (d) { return String(d.port) === String(currentDevicePort); });
    if (dev) device_type = dev.type || '';

    try {
        var data = await Api.previewConfig(tech, params, device_type);
        if (data.status === 'success') {
            var anns = data.annotations && data.annotations.length
                ? data.annotations
                : annotationsFromConfigText(data.config);
            renderAnnotatedCommands(anns, null);
        } else {
            var msg = (data.msg || '').replace(/^\/\/\s*错误：?/, '');
            renderAnnotatedCommands([], msg || '参数不完整或有误');
        }
    } catch (e) {
        renderAnnotatedCommands([], '预览请求失败');
    }
}

function onTechChangedForLearn(tech) {
    loadTechGuide(tech);
    bindLivePreviewListeners();
    scheduleLivePreview();
}
