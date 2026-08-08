/* 常规工作台：导入 ↔ 拓扑点选设备 + 技术菜单 + 表单（无步骤条） */

var teachHasTopo = false;

function showImportState() {
    teachHasTopo = false;
    document.body.setAttribute('data-view', 'import');
    var imp = document.getElementById('importPanel');
    var ws = document.getElementById('workspacePanel');
    if (imp) imp.style.display = '';
    if (ws) ws.style.display = 'none';
    var label = document.getElementById('importBtnLabel');
    if (label) label.textContent = '导入拓扑';
    updateActionButtons();
}

function showWorkspace() {
    teachHasTopo = true;
    document.body.setAttribute('data-view', 'workspace');
    var imp = document.getElementById('importPanel');
    var ws = document.getElementById('workspacePanel');
    if (imp) imp.style.display = 'none';
    if (ws) ws.style.display = 'flex';
    var label = document.getElementById('importBtnLabel');
    if (label) label.textContent = '更换拓扑';
    renderTechMenu();
    updateTeachContextBar();
    updateActionButtons();
}

/** 兼容旧调用：映射到工作台视图 */
function goStep(n) {
    if (!teachHasTopo && n > 1) {
        showTeachToast('请先导入拓扑文件');
        showImportState();
        return;
    }
    if (n <= 1) {
        // 允许回到导入提示：打开文件选择
        triggerTopoPick();
        return;
    }
    showWorkspace();
    if (n === 3) renderTechMenu();
}

function triggerTopoPick() {
    var input = document.getElementById('topoFile');
    if (input) input.click();
}

function toggleMoreDrawer(force) {
    var drawer = document.getElementById('moreDrawer');
    var mask = document.getElementById('moreDrawerMask');
    if (!drawer) return;
    var open = typeof force === 'boolean' ? force : !drawer.classList.contains('open');
    drawer.classList.toggle('open', open);
    if (mask) mask.classList.toggle('open', open);
    document.body.classList.toggle('more-drawer-open', open);
}

function showTeachToast(msg) {
    var el = document.getElementById('teachToast');
    if (!el) {
        el = document.createElement('div');
        el.id = 'teachToast';
        el.className = 'teach-toast';
        document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(showTeachToast._t);
    showTeachToast._t = setTimeout(function () { el.classList.remove('show'); }, 2600);
}

function updateTeachContextBar() {
    var select = document.getElementById('deviceSelect');
    var techSel = document.getElementById('techSelect');
    var devEl = document.getElementById('ctxDeviceName');
    var portEl = document.getElementById('ctxConsolePort');
    var techEl = document.getElementById('ctxTechName');
    var readBtn = document.getElementById('ctxReadIfBtn');
    var hasDev = select && select.value;
    var devName = '请在左侧拓扑点选';
    if (hasDev && typeof deviceDataList !== 'undefined') {
        var found = deviceDataList.find(function (d) { return String(d.port) === String(select.value); });
        if (found) devName = found.name;
        else if (select.selectedIndex > 0) {
            devName = select.options[select.selectedIndex].text.split('[')[0].trim();
        }
    }
    var tech = techSel ? techSel.value : '';
    var techName = (typeof TECH_NAMES !== 'undefined' && TECH_NAMES[tech]) ? TECH_NAMES[tech] : (tech || '未选择');
    if (devEl) devEl.textContent = devName;
    if (portEl) portEl.textContent = hasDev ? String(select.value) : '—';
    if (techEl) techEl.textContent = hasDev ? techName : '—';
    if (readBtn) readBtn.disabled = !hasDev;
    var hint = document.getElementById('actionHint');
    if (hint) {
        if (!hasDev) hint.textContent = '在左侧拓扑图点击要配置的设备';
        else hint.textContent = '选择技术并填写参数，确认后写入设备';
    }
    var guide = document.getElementById('techGuideBody');
    if (guide && !hasDev) {
        var empty = guide.querySelector('.learn-empty');
        if (empty) empty.textContent = '请先在左侧点选设备';
    }
    if (typeof updateAIContextBar === 'function') updateAIContextBar();
    updateActionButtons();
}

function updateActionButtons() {
    var select = document.getElementById('deviceSelect');
    var hasDev = !!(select && select.value);
    ['btnPreview', 'btnVerify', 'btnApply'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.disabled = !hasDev;
    });
    var btnSave = document.getElementById('btnSaveDevice');
    var saveCfg = document.getElementById('saveConfigBtn');
    if (btnSave && saveCfg) btnSave.disabled = saveCfg.disabled || !hasDev;
}

function renderTechMenu() {
    var nav = document.getElementById('techMenuVisible');
    var hint = document.getElementById('techRailHint');
    if (!nav || typeof CONFIG_MENU === 'undefined') return;

    var select = document.getElementById('deviceSelect');
    var hasDev = select && select.value;
    var currentTech = document.getElementById('techSelect') ? document.getElementById('techSelect').value : '';
    var available = (typeof currentAvailableTechs !== 'undefined' && currentAvailableTechs.length)
        ? currentAvailableTechs
        : Object.keys(TECH_NAMES || {});

    if (hint) {
        hint.style.display = hasDev ? 'none' : '';
        hint.textContent = '先点左侧拓扑选设备';
    }

    var html = '';
    CONFIG_MENU.forEach(function (group) {
        html += '<div class="tech-menu-group"><div class="tech-menu-group-title">' + escapeTeach(group.group) + '</div>';
        group.items.forEach(function (item) {
            var disabled = !hasDev || (available.length && available.indexOf(item.tech) < 0);
            var active = hasDev && item.tech === currentTech && !disabled;
            html += '<button type="button" class="tech-menu-item' + (active ? ' active' : '') + (disabled ? ' disabled' : '') + '"' +
                (disabled ? ' disabled' : ' data-tech="' + item.tech + '"') + '>' +
                escapeTeach(item.label) +
                (hasDev && available.length && available.indexOf(item.tech) < 0
                    ? '<small>不适用</small>' : '') +
                '</button>';
        });
        html += '</div>';
    });
    nav.innerHTML = html;
    nav.querySelectorAll('.tech-menu-item:not(.disabled)').forEach(function (el) {
        el.onclick = function () {
            selectTech(el.getAttribute('data-tech'));
        };
    });
}

function selectTech(tech) {
    var techSelect = document.getElementById('techSelect');
    if (!techSelect || !tech) return;
    var select = document.getElementById('deviceSelect');
    if (!select || !select.value) {
        showTeachToast('请先在左侧拓扑选择设备');
        return;
    }
    techSelect.value = tech;
    if (typeof changeTech === 'function') changeTech();
    renderTechMenu();
    updateTeachContextBar();
    var ph = document.getElementById('formPlaceholder');
    if (ph) ph.style.display = 'none';
}

function selectDeviceCard(port) {
    var select = document.getElementById('deviceSelect');
    if (!select) return;
    select.value = String(port);
    if (typeof select.onchange === 'function') {
        select.onchange();
    } else {
        select.dispatchEvent(new Event('change'));
    }
    if (typeof highlightTopoDevice === 'function') highlightTopoDevice(port);
    renderTechMenu();
    updateTeachContextBar();

    if (port && typeof manualLoadInterfaces === 'function') {
        setTimeout(function () {
            try { manualLoadInterfaces(); } catch (e) { /* ignore */ }
        }, 80);
    }
}

function onTopoDevicePicked(port) {
    if (!teachHasTopo) showWorkspace();
    selectDeviceCard(port);
    showTeachToast('已选中设备，请在右侧选择技术');
    if (typeof onTopoDevicePickedForConsole === 'function') {
        onTopoDevicePickedForConsole(port);
    }
}

function onTopoUploadedForTeach() {
    if (!deviceDataList || !deviceDataList.length) return;
    if (typeof renderTopologyGraph === 'function' && window.topologyGraph) {
        renderTopologyGraph(window.topologyGraph);
    }
    showWorkspace();
    var first = deviceDataList[0];
    if (first) selectDeviceCard(String(first.port));
    showTeachToast('拓扑已导入：点击左侧设备开始配置');
}

function escapeTeach(s) {
    return String(s == null ? '' : s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

var _uiBridgeUpdateBreadcrumb = typeof updateBreadcrumb === 'function' ? updateBreadcrumb : null;
updateBreadcrumb = function () {
    if (_uiBridgeUpdateBreadcrumb) {
        try { _uiBridgeUpdateBreadcrumb(); } catch (e) { /* ignore */ }
    }
    var title = document.getElementById('configPanelTitle');
    var tech = document.getElementById('techSelect') && document.getElementById('techSelect').value;
    if (title && tech) {
        title.innerHTML = '<i class="fas fa-sliders-h"></i> ' + ((TECH_NAMES && TECH_NAMES[tech]) || tech);
    }
    updateTeachContextBar();
};

function setImportStatus(type, text) {
    var el = document.getElementById('importStatus');
    if (!el) return;
    el.style.display = text ? '' : 'none';
    el.className = 'import-status' + (type ? ' is-' + type : '');
    el.innerHTML = text || '';
}

function initTopoImportUI() {
    var zone = document.getElementById('uploadZone');
    var input = document.getElementById('topoFile');
    var pickBtn = document.getElementById('btnPickTopo');
    var uploadBtn = document.getElementById('btnUploadTopo');
    var nameEl = document.getElementById('topoFileName');
    if (!input) return;

    function refreshFileLabel() {
        var file = input.files && input.files[0];
        if (nameEl) {
            if (file) {
                nameEl.textContent = '已选择：' + file.name;
                nameEl.classList.add('has-file');
            } else {
                nameEl.textContent = '尚未选择文件';
                nameEl.classList.remove('has-file');
            }
        }
        if (uploadBtn) uploadBtn.style.display = file ? '' : 'none';
    }

    function assignFile(file) {
        if (!file) return;
        var lower = (file.name || '').toLowerCase();
        if (!(/\.(topo|xml|zip)$/.test(lower))) {
            setImportStatus('err', '请选择 .topo / .xml / .zip 文件');
            showTeachToast('请选择 .topo 拓扑文件');
            return;
        }
        try {
            var dt = new DataTransfer();
            dt.items.add(file);
            input.files = dt.files;
        } catch (e) {
            setImportStatus('err', '请改用「选择拓扑文件」按钮');
            return;
        }
        refreshFileLabel();
        setImportStatus('loading', '正在解析拓扑…');
        if (typeof uploadTopo === 'function') uploadTopo();
    }

    if (pickBtn) {
        pickBtn.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            input.click();
        });
    }
    if (zone) {
        zone.addEventListener('click', function (e) {
            if (e.target.closest('button')) return;
            input.click();
        });
        ;['dragenter', 'dragover'].forEach(function (evt) {
            zone.addEventListener(evt, function (e) {
                e.preventDefault();
                zone.classList.add('is-dragover');
            });
        });
        ;['dragleave', 'drop'].forEach(function (evt) {
            zone.addEventListener(evt, function (e) {
                e.preventDefault();
                zone.classList.remove('is-dragover');
            });
        });
        zone.addEventListener('drop', function (e) {
            var file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
            assignFile(file);
        });
    }

    input.addEventListener('change', function () {
        refreshFileLabel();
        if (input.files && input.files[0]) {
            setImportStatus('loading', '正在解析拓扑…');
            if (typeof uploadTopo === 'function') uploadTopo();
        }
    });
    refreshFileLabel();
}

window.addEventListener('load', function () {
    showImportState();
    initTopoImportUI();
    initPaneSplitter();
});

var TOPO_PANE_WIDTH_KEY = 'ensp-topo-pane-width';
var TOPO_PANE_MIN = 240;
var TOPO_PANE_MAX_RATIO = 0.62;
var TOPO_WORK_MIN = 420;

function applyTopoPaneWidth(px) {
    var workspace = document.querySelector('.teach-workspace');
    if (!workspace) return;
    var total = workspace.getBoundingClientRect().width || window.innerWidth;
    var max = Math.max(TOPO_PANE_MIN, total - TOPO_WORK_MIN - 6);
    max = Math.min(max, Math.floor(total * TOPO_PANE_MAX_RATIO));
    var w = Math.round(Math.max(TOPO_PANE_MIN, Math.min(max, px)));
    workspace.style.setProperty('--topo-pane-width', w + 'px');
    return w;
}

function initPaneSplitter() {
    var splitter = document.getElementById('paneSplitter');
    var workspace = document.querySelector('.teach-workspace');
    if (!splitter || !workspace) return;

    var saved = parseInt(localStorage.getItem(TOPO_PANE_WIDTH_KEY) || '', 10);
    if (!isNaN(saved) && saved > 0) {
        applyTopoPaneWidth(saved);
    } else {
        // 默认偏右：拓扑约 36%，给右侧表单留足空间
        applyTopoPaneWidth(Math.floor(workspace.getBoundingClientRect().width * 0.36));
    }

    var dragging = false;

    function onMove(e) {
        if (!dragging) return;
        var clientX = e.touches ? e.touches[0].clientX : e.clientX;
        var left = workspace.getBoundingClientRect().left;
        applyTopoPaneWidth(clientX - left);
        e.preventDefault();
    }

    function onUp() {
        if (!dragging) return;
        dragging = false;
        document.body.classList.remove('is-resizing-panes');
        var cur = workspace.style.getPropertyValue('--topo-pane-width');
        var px = parseInt(cur, 10);
        if (!isNaN(px)) localStorage.setItem(TOPO_PANE_WIDTH_KEY, String(px));
        if (typeof topologyGraph !== 'undefined' && topologyGraph && typeof renderTopologyGraph === 'function') {
            renderTopologyGraph(topologyGraph);
        }
    }

    splitter.addEventListener('mousedown', function (e) {
        if (window.matchMedia('(max-width: 1100px)').matches) return;
        dragging = true;
        document.body.classList.add('is-resizing-panes');
        e.preventDefault();
    });
    splitter.addEventListener('touchstart', function (e) {
        if (window.matchMedia('(max-width: 1100px)').matches) return;
        dragging = true;
        document.body.classList.add('is-resizing-panes');
    }, { passive: true });

    document.addEventListener('mousemove', onMove);
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('mouseup', onUp);
    document.addEventListener('touchend', onUp);

    window.addEventListener('resize', function () {
        var cur = parseInt(workspace.style.getPropertyValue('--topo-pane-width'), 10);
        if (!isNaN(cur)) applyTopoPaneWidth(cur);
    });
}
