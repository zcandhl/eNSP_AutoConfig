/* 多窗口交互式 Console：每设备一窗，可同时连接 */

var consoleWindows = {}; // id -> state
var consoleZ = 80;
var consoleSeq = 0;
var CONSOLE_STATE_KEY = 'ensp-console-windows';

/** 全局唯一拖拽/缩放状态，避免多窗监听互相干扰 */
var consoleInteract = {
    mode: null, // 'drag' | 'resize'
    id: null,
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    w: 0,
    h: 0
};

function _consoleDeviceLabel(port) {
    var main = document.getElementById('deviceSelect');
    if (main) {
        for (var i = 0; i < main.options.length; i++) {
            if (String(main.options[i].value) === String(port)) {
                var t = main.options[i].textContent || '';
                return t.split('[')[0].trim() || ('端口 ' + port);
            }
        }
    }
    if (typeof deviceDataList !== 'undefined' && deviceDataList) {
        for (var j = 0; j < deviceDataList.length; j++) {
            if (String(deviceDataList[j].port) === String(port)) {
                return deviceDataList[j].name || ('端口 ' + port);
            }
        }
    }
    return port ? ('端口 ' + port) : '未选设备';
}

function _fillDeviceSelect(sel, preferred) {
    var main = document.getElementById('deviceSelect');
    if (!sel) return;
    var prev = preferred != null ? String(preferred) : sel.value;
    sel.innerHTML = '';
    var empty = document.createElement('option');
    empty.value = '';
    empty.textContent = '选择设备…';
    sel.appendChild(empty);
    if (main) {
        for (var i = 0; i < main.options.length; i++) {
            var o = main.options[i];
            if (!o.value) continue;
            var opt = document.createElement('option');
            opt.value = o.value;
            opt.textContent = o.textContent;
            sel.appendChild(opt);
        }
    }
    if (prev) {
        for (var j = 0; j < sel.options.length; j++) {
            if (sel.options[j].value === prev) {
                sel.selectedIndex = j;
                break;
            }
        }
    }
}

function _nextCascadeGeom() {
    var n = Object.keys(consoleWindows).length;
    var w = 560;
    var h = 380;
    var left = Math.max(24, window.innerWidth - w - 40 - (n % 6) * 28);
    var top = 64 + (n % 6) * 32;
    return { left: left, top: top, width: w, height: h };
}

function _clampGeom(g) {
    var width = Math.max(360, Math.min(g.width || 560, window.innerWidth - 16));
    var height = Math.max(220, Math.min(g.height || 380, window.innerHeight - 16));
    var left = Math.max(0, Math.min(typeof g.left === 'number' ? g.left : 40, window.innerWidth - 80));
    var top = Math.max(0, Math.min(typeof g.top === 'number' ? g.top : 64, window.innerHeight - 40));
    return { left: left, top: top, width: width, height: height };
}

function _applyGeom(el, g) {
    g = _clampGeom(g);
    el.style.left = g.left + 'px';
    el.style.top = g.top + 'px';
    el.style.width = g.width + 'px';
    el.style.height = g.height + 'px';
    return g;
}

function _saveConsoleWindowsState() {
    var list = [];
    Object.keys(consoleWindows).forEach(function (id) {
        var st = consoleWindows[id];
        if (!st || !st.el) return;
        list.push({
            id: id,
            port: st.port || (st.sel && st.sel.value) || '',
            geom: {
                left: parseInt(st.el.style.left, 10) || 0,
                top: parseInt(st.el.style.top, 10) || 0,
                width: st.el.offsetWidth,
                height: st.el.offsetHeight
            },
            minimized: !!st.minimized
        });
    });
    try { localStorage.setItem(CONSOLE_STATE_KEY, JSON.stringify(list)); } catch (e) { /* ignore */ }
    _updateTopConsoleBtn();
}

function _updateTopConsoleBtn() {
    var topBtn = document.getElementById('btnOpenConsole');
    if (!topBtn) return;
    var n = Object.keys(consoleWindows).length;
    topBtn.classList.toggle('active', n > 0);
    var label = topBtn.querySelector('.console-btn-label');
    if (label) label.textContent = n > 0 ? ('Console (' + n + ')') : 'Console';
}

function _findWindowByPort(port, exceptId) {
    if (!port) return null;
    var ids = Object.keys(consoleWindows);
    for (var i = 0; i < ids.length; i++) {
        var st = consoleWindows[ids[i]];
        if (!st || st.id === exceptId) continue;
        var p = st.connected ? st.port : (st.port || (st.sel && st.sel.value) || '');
        if (String(p) === String(port)) return st;
    }
    return null;
}

function focusConsoleWindow(st, opts) {
    if (!st || !st.el) return;
    opts = opts || {};
    consoleZ += 1;
    st.el.style.zIndex = String(consoleZ);
    st.el.classList.remove('is-minimized');
    st.minimized = false;
    // 切勿在点选下拉/按钮时抢焦点，否则下拉会闪退
    if (opts.focusTerminal && st.out) {
        setTimeout(function () { st.out.focus(); }, 40);
    }
}

/** 顶栏：新建一个 Console 窗（已有该设备窗则前置） */
function toggleConsoleWindow() {
    var main = document.getElementById('deviceSelect');
    var port = main && main.value ? main.value : '';
    openConsoleWindow(port || null, { autoConnect: false, focusTerminal: false });
}

function openConsoleWindow(port, opts) {
    opts = opts || {};
    if (port) {
        var existing = _findWindowByPort(port);
        if (existing) {
            existing.el.style.display = 'flex';
            focusConsoleWindow(existing, { focusTerminal: !!opts.focusTerminal });
            if (opts.autoConnect && !existing.connected) {
                connectLiveConsole(existing.id);
            }
            return existing.id;
        }
    }

    var host = document.getElementById('consoleFloatHost');
    var tpl = document.getElementById('consoleFloatTpl');
    if (!host || !tpl) return null;

    consoleSeq += 1;
    var id = 'cw' + consoleSeq + '_' + Date.now();
    var node = tpl.content.cloneNode(true);
    var el = node.querySelector('.console-float');
    el.dataset.consoleId = id;
    el.id = 'consoleFloat_' + id;
    el.style.display = 'flex';

    var geom = opts.geom ? _clampGeom(opts.geom) : _nextCascadeGeom();
    _applyGeom(el, geom);
    consoleZ += 1;
    el.style.zIndex = String(consoleZ);

    host.appendChild(el);

    var st = {
        id: id,
        el: el,
        title: el.querySelector('.console-float-title'),
        sel: el.querySelector('.console-device-select'),
        out: el.querySelector('.live-console-out'),
        statusEl: el.querySelector('.console-conn-status'),
        metaEl: el.querySelector('.console-title-meta'),
        btnConnect: el.querySelector('.btn-console-connect'),
        btnDisconnect: el.querySelector('.btn-console-disconnect'),
        resizeHandle: el.querySelector('.console-resize-handle'),
        port: port ? String(port) : '',
        connected: false,
        minimized: !!opts.minimized,
        es: null
    };
    consoleWindows[id] = st;

    _fillDeviceSelect(st.sel, port || '');
    if (opts.minimized) {
        el.classList.add('is-minimized');
    }

    _bindConsoleWindow(st);
    updateConsoleStatusUI(id);
    _saveConsoleWindowsState();

    if (opts.autoConnect && st.sel && st.sel.value) {
        connectLiveConsole(id);
    }
    return id;
}

function _bindConsoleWindow(st) {
    var el = st.el;

    el.addEventListener('mousedown', function (e) {
        // 仅抬升窗口，不抢焦点（避免 select 闪退）
        if (e.target.closest('select, option, button, input, textarea, .live-console-out')) {
            consoleZ += 1;
            el.style.zIndex = String(consoleZ);
            return;
        }
        focusConsoleWindow(st, { focusTerminal: false });
    });

    st.title.addEventListener('mousedown', function (e) {
        if (e.target.closest('button, select, input')) return;
        consoleInteract.mode = 'drag';
        consoleInteract.id = st.id;
        consoleInteract.x = e.clientX;
        consoleInteract.y = e.clientY;
        consoleInteract.left = parseInt(el.style.left, 10) || 0;
        consoleInteract.top = parseInt(el.style.top, 10) || 0;
        consoleInteract.w = el.offsetWidth;
        consoleInteract.h = el.offsetHeight;
        document.body.classList.add('is-console-dragging');
        e.preventDefault();
        e.stopPropagation();
    });

    if (st.resizeHandle) {
        st.resizeHandle.addEventListener('mousedown', function (e) {
            consoleInteract.mode = 'resize';
            consoleInteract.id = st.id;
            consoleInteract.x = e.clientX;
            consoleInteract.y = e.clientY;
            consoleInteract.left = parseInt(el.style.left, 10) || 0;
            consoleInteract.top = parseInt(el.style.top, 10) || 0;
            consoleInteract.w = el.offsetWidth;
            consoleInteract.h = el.offsetHeight;
            document.body.classList.add('is-console-dragging');
            e.preventDefault();
            e.stopPropagation();
        });
    }

    st.out.addEventListener('keydown', function (e) { onLiveConsoleKeyDown(e, st.id); });
    st.out.addEventListener('paste', function (e) { onLiveConsolePaste(e, st.id); });
    st.out.addEventListener('mousedown', function (e) {
        e.stopPropagation();
        focusConsoleWindow(st, { focusTerminal: true });
    });

    // mousedown 时 stopPropagation，避免冒泡抢焦点
    st.sel.addEventListener('mousedown', function (e) {
        e.stopPropagation();
        consoleZ += 1;
        el.style.zIndex = String(consoleZ);
    });

    st.sel.addEventListener('change', function () {
        var p = st.sel.value;
        var other = _findWindowByPort(p, st.id);
        if (p && other) {
            if (typeof showTeachToast === 'function') {
                showTeachToast('该设备已有 Console 窗口');
            }
            focusConsoleWindow(other, { focusTerminal: false });
            st.sel.value = st.port || '';
            updateConsoleStatusUI(st.id);
            return;
        }
        if (st.connected) {
            disconnectLiveConsole(st.id, true).then(function () {
                st.port = p ? String(p) : '';
                updateConsoleStatusUI(st.id);
                _saveConsoleWindowsState();
            });
        } else {
            st.port = p ? String(p) : '';
            updateConsoleStatusUI(st.id);
            _saveConsoleWindowsState();
        }
    });

    el.querySelector('.btn-console-min').onclick = function (e) {
        e.stopPropagation();
        minimizeConsoleWindow(st.id);
    };
    el.querySelector('.btn-console-close').onclick = function (e) {
        e.stopPropagation();
        closeConsoleWindow(st.id, true);
    };
    st.btnConnect.onclick = function (e) {
        e.stopPropagation();
        connectLiveConsole(st.id);
    };
    st.btnDisconnect.onclick = function (e) {
        e.stopPropagation();
        disconnectLiveConsole(st.id, false);
    };
    el.querySelector('.btn-console-clear').onclick = function (e) {
        e.stopPropagation();
        resetTermState(st);
    };
    el.querySelector('.btn-console-new').onclick = function (e) {
        e.stopPropagation();
        openConsoleWindow(null, { autoConnect: false });
    };
}

function _onConsolePointerMove(e) {
    if (!consoleInteract.mode || !consoleInteract.id) return;
    var st = consoleWindows[consoleInteract.id];
    if (!st || !st.el) return;
    if (consoleInteract.mode === 'drag') {
        _applyGeom(st.el, {
            left: consoleInteract.left + (e.clientX - consoleInteract.x),
            top: consoleInteract.top + (e.clientY - consoleInteract.y),
            width: consoleInteract.w,
            height: consoleInteract.h
        });
    } else if (consoleInteract.mode === 'resize') {
        _applyGeom(st.el, {
            left: consoleInteract.left,
            top: consoleInteract.top,
            width: consoleInteract.w + (e.clientX - consoleInteract.x),
            height: consoleInteract.h + (e.clientY - consoleInteract.y)
        });
    }
}

function _onConsolePointerUp() {
    if (!consoleInteract.mode) return;
    consoleInteract.mode = null;
    consoleInteract.id = null;
    document.body.classList.remove('is-console-dragging');
    _saveConsoleWindowsState();
}

function closeConsoleWindow(id, disconnect) {
    var st = consoleWindows[id];
    if (!st) return;
    if (consoleInteract.id === id) {
        consoleInteract.mode = null;
        consoleInteract.id = null;
        document.body.classList.remove('is-console-dragging');
    }
    if (disconnect !== false) {
        disconnectLiveConsole(id, true);
    }
    if (st.el && st.el.parentNode) st.el.parentNode.removeChild(st.el);
    delete consoleWindows[id];
    _saveConsoleWindowsState();
}

function closeAllConsoleWindows() {
    Object.keys(consoleWindows).slice().forEach(function (id) {
        closeConsoleWindow(id, true);
    });
}

function minimizeConsoleWindow(id) {
    var st = consoleWindows[id];
    if (!st) return;
    st.minimized = !st.minimized;
    st.el.classList.toggle('is-minimized', st.minimized);
    _saveConsoleWindowsState();
}

function updateConsoleStatusUI(id) {
    var st = consoleWindows[id];
    if (!st) return;
    var port = st.connected ? st.port : (st.sel && st.sel.value) || st.port || '';
    if (st.metaEl) {
        st.metaEl.textContent = port
            ? (_consoleDeviceLabel(port) + ' :' + port)
            : '未选设备';
    }
    if (st.statusEl) {
        if (st.connected) {
            st.statusEl.textContent = '已连接';
            st.statusEl.className = 'console-conn-status is-on';
        } else {
            st.statusEl.textContent = '未连接';
            st.statusEl.className = 'console-conn-status';
        }
    }
    if (st.btnConnect) st.btnConnect.disabled = !port || st.connected;
    if (st.btnDisconnect) st.btnDisconnect.disabled = !st.connected;
    _updateTopConsoleBtn();
}

function appendLiveConsole(id, text, opts) {
    var st = consoleWindows[id];
    if (!st || !st.out) return;
    opts = opts || {};
    var term = ensureTermState(st);
    if (opts.raw) {
        // 本地提示：追加到缓冲区末尾新行
        if (term.lines[term.row] && term.col > 0) {
            term.row += 1;
            term.col = 0;
            term.lines.push('');
        }
        var parts = String(text).split('\n');
        for (var i = 0; i < parts.length; i++) {
            if (i > 0) {
                term.row += 1;
                term.col = 0;
                term.lines.push('');
            }
            termWritePrintable(term, parts[i]);
        }
    } else {
        termWriteChunk(term, text);
    }
    trimTermState(term);
    st.out.textContent = termRender(term);
    st.out.scrollTop = st.out.scrollHeight;
}

function ensureTermState(st) {
    if (!st.term) {
        st.term = { lines: [''], row: 0, col: 0 };
    }
    return st.term;
}

function resetTermState(st) {
    st.term = { lines: [''], row: 0, col: 0 };
    if (st.out) st.out.textContent = '';
}

function trimTermState(term) {
    var maxLines = 4000;
    if (term.lines.length > maxLines) {
        var drop = term.lines.length - maxLines;
        term.lines = term.lines.slice(drop);
        term.row = Math.max(0, term.row - drop);
    }
}

function termRender(term) {
    return term.lines.join('\n');
}

function termEnsureRow(term) {
    while (term.lines.length <= term.row) {
        term.lines.push('');
    }
}

function termWritePrintable(term, s) {
    if (!s) return;
    termEnsureRow(term);
    for (var i = 0; i < s.length; i++) {
        var ch = s.charAt(i);
        var line = term.lines[term.row];
        if (term.col >= line.length) {
            term.lines[term.row] = line + ch;
        } else {
            term.lines[term.row] = line.slice(0, term.col) + ch + line.slice(term.col + 1);
        }
        term.col += 1;
    }
}

/** SecureCRT 风格：\r 只回到行首覆盖，不丢历史行 */
function termWriteChunk(term, chunk) {
    if (!chunk) return;
    var i = 0;
    while (i < chunk.length) {
        var code = chunk.charCodeAt(i);
        var ch = chunk.charAt(i);

        if (code === 0x1b) {
            i += 1;
            if (i >= chunk.length) break;
            var n1 = chunk.charAt(i);
            if (n1 === '[') {
                i += 1;
                var params = '';
                while (i < chunk.length) {
                    var c = chunk.charAt(i);
                    i += 1;
                    if (/[A-Za-z]/.test(c)) {
                        termApplyCsi(term, params, c);
                        break;
                    }
                    params += c;
                }
                continue;
            }
            if (n1 === ']') {
                i += 1;
                while (i < chunk.length) {
                    var oc = chunk.charCodeAt(i);
                    i += 1;
                    if (oc === 0x07) break;
                    if (oc === 0x1b && i < chunk.length && chunk.charAt(i) === '\\') {
                        i += 1;
                        break;
                    }
                }
                continue;
            }
            i += 1;
            continue;
        }

        if (code === 0x9b) {
            i += 1;
            var params2 = '';
            while (i < chunk.length) {
                var c2 = chunk.charAt(i);
                i += 1;
                if (/[A-Za-z]/.test(c2)) {
                    termApplyCsi(term, params2, c2);
                    break;
                }
                params2 += c2;
            }
            continue;
        }

        if (code === 0x08 || code === 0x7f) {
            if (term.col > 0) {
                term.col -= 1;
                termEnsureRow(term);
                var bl = term.lines[term.row];
                term.lines[term.row] = bl.slice(0, term.col) + bl.slice(term.col + 1);
            }
            i += 1;
            continue;
        }

        if (ch === '\r') {
            term.col = 0;
            i += 1;
            continue;
        }

        if (ch === '\n') {
            term.row += 1;
            term.col = 0;
            termEnsureRow(term);
            i += 1;
            continue;
        }

        if (ch === '\t') {
            var spaces = 4 - (term.col % 4);
            termWritePrintable(term, new Array(spaces + 1).join(' '));
            i += 1;
            continue;
        }

        if (code < 32) {
            i += 1;
            continue;
        }

        // 可打印（含 latin-1 扩展），覆盖写
        termWritePrintable(term, ch);
        i += 1;
    }
}

function termApplyCsi(term, params, cmd) {
    var n = parseInt(params, 10);
    if (!n || n < 1) n = 1;
    termEnsureRow(term);

    if (cmd === 'C') { // 右移
        term.col += n;
        return;
    }
    if (cmd === 'D') { // 左移
        term.col = Math.max(0, term.col - n);
        return;
    }
    if (cmd === 'A') { // 上
        term.row = Math.max(0, term.row - n);
        return;
    }
    if (cmd === 'B') { // 下
        term.row += n;
        termEnsureRow(term);
        return;
    }
    if (cmd === 'G') { // 列
        term.col = Math.max(0, n - 1);
        return;
    }
    if (cmd === 'H' || cmd === 'f') {
        var parts = (params || '1;1').split(';');
        var r = parseInt(parts[0], 10) || 1;
        var c = parseInt(parts[1], 10) || 1;
        term.row = Math.max(0, r - 1);
        term.col = Math.max(0, c - 1);
        termEnsureRow(term);
        return;
    }
    if (cmd === 'K') {
        var mode = params === '' ? 0 : (parseInt(params, 10) || 0);
        var line = term.lines[term.row] || '';
        if (mode === 2) {
            term.lines[term.row] = '';
            term.col = 0;
        } else if (mode === 1) {
            term.lines[term.row] = new Array(term.col + 1).join(' ') + line.slice(term.col);
        } else {
            term.lines[term.row] = line.slice(0, term.col);
        }
        return;
    }
    if (cmd === 'J') {
        var jm = params === '' ? 0 : (parseInt(params, 10) || 0);
        if (jm === 2 || jm === 3) {
            term.lines = [''];
            term.row = 0;
            term.col = 0;
        }
        return;
    }
    if (cmd === 'P') { // 删除字符
        var dl = term.lines[term.row] || '';
        term.lines[term.row] = dl.slice(0, term.col) + dl.slice(term.col + n);
        return;
    }
    // 颜色/模式等忽略
}

async function connectLiveConsole(id) {
    var st = consoleWindows[id];
    if (!st) return;
    var port = st.sel.value || st.port;
    if (!port) {
        if (typeof showTeachToast === 'function') showTeachToast('请先选择设备');
        else alert('请先选择设备');
        return;
    }
    var other = _findWindowByPort(port, id);
    if (other && other.connected) {
        if (typeof showTeachToast === 'function') showTeachToast('该设备已在另一窗口连接');
        focusConsoleWindow(other, { focusTerminal: false });
        return;
    }
    await disconnectLiveConsole(id, true);
    resetTermState(st);
    st.port = String(port);
    appendLiveConsole(id, '--- 正在连接 127.0.0.1:' + port + ' ---\n', { raw: true });
    try {
        var res = await fetch('/api/console/connect', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ port: parseInt(port, 10) })
        });
        var data = await res.json();
        if (data.status !== 'success') {
            appendLiveConsole(id, '连接失败: ' + (data.msg || '') + '\n', { raw: true });
            st.connected = false;
            updateConsoleStatusUI(id);
            return;
        }
        st.connected = true;
        updateConsoleStatusUI(id);
        _saveConsoleWindowsState();
        startConsoleStream(id, port);
        focusConsoleWindow(st, { focusTerminal: true });
    } catch (e) {
        appendLiveConsole(id, '连接异常: ' + e + '\n', { raw: true });
        st.connected = false;
        updateConsoleStatusUI(id);
    }
}

function startConsoleStream(id, port) {
    var st = consoleWindows[id];
    if (!st) return;
    if (st.abort) {
        try { st.abort.abort(); } catch (e) { /* ignore */ }
    }
    if (st.es) {
        try { st.es.close(); } catch (e) { /* ignore */ }
        st.es = null;
    }

    var ac = new AbortController();
    st.abort = ac;
    var streamGen = (st.streamGen = (st.streamGen || 0) + 1);

    (async function readStream() {
        try {
            var res = await fetch('/api/console/stream?port=' + encodeURIComponent(port), {
                method: 'GET',
                headers: { 'Accept': 'text/event-stream' },
                signal: ac.signal,
                cache: 'no-store'
            });
            if (!res.ok || !res.body) {
                appendLiveConsole(id, '\n[流读取失败 HTTP ' + res.status + ']\n', { raw: true });
                return;
            }
            var reader = res.body.getReader();
            var decoder = new TextDecoder('utf-8');
            var buf = '';
            while (true) {
                var cur = consoleWindows[id];
                if (!cur || cur.streamGen !== streamGen) break;
                var result = await reader.read();
                if (result.done) break;
                buf += decoder.decode(result.value, { stream: true });
                var chunks = buf.split('\n\n');
                buf = chunks.pop() || '';
                for (var ci = 0; ci < chunks.length; ci++) {
                    _handleSseBlock(id, chunks[ci]);
                }
            }
        } catch (e) {
            if (e && e.name === 'AbortError') return;
            var cur2 = consoleWindows[id];
            if (cur2 && cur2.streamGen === streamGen) {
                appendLiveConsole(id, '\n[输出流中断] ' + e + '\n', { raw: true });
                if (cur2.connected) {
                    // 尝试不断开 TCP，仅提示；用户可点断开重连
                }
            }
        }
    })();
}

function _handleSseBlock(id, block) {
    if (!block || block.charAt(0) === ':') return;
    var lines = block.split('\n');
    var dataParts = [];
    for (var i = 0; i < lines.length; i++) {
        var line = lines[i];
        if (line.indexOf('data:') === 0) {
            dataParts.push(line.slice(5).replace(/^\s/, ''));
        }
    }
    if (!dataParts.length) return;
    var raw = dataParts.join('\n');
    var msg;
    try {
        msg = JSON.parse(raw);
    } catch (e) {
        return;
    }
    if (msg.type === 'data' && msg.data != null) {
        appendLiveConsole(id, msg.data);
    } else if (msg.type === 'status') {
        if (msg.msg === 'closed' || msg.msg === 'disconnected' || msg.msg === 'ended') {
            var st = consoleWindows[id];
            if (st) {
                st.connected = false;
                updateConsoleStatusUI(id);
                appendLiveConsole(id, '\n--- 连接已关闭 ---\n', { raw: true });
            }
        }
    } else if (msg.type === 'error') {
        appendLiveConsole(id, '\n[错误] ' + (msg.msg || '') + '\n', { raw: true });
    }
}

async function disconnectLiveConsole(id, silent) {
    var st = consoleWindows[id];
    if (!st) return;
    var port = st.port || (st.sel && st.sel.value);
    if (st.abort) {
        try { st.abort.abort(); } catch (e) { /* ignore */ }
        st.abort = null;
    }
    st.streamGen = (st.streamGen || 0) + 1;
    if (st.es) {
        try { st.es.close(); } catch (e) { /* ignore */ }
        st.es = null;
    }
    st.connected = false;
    if (port) {
        try {
            await fetch('/api/console/disconnect', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ port: parseInt(port, 10) })
            });
        } catch (e) { /* ignore */ }
    }
    updateConsoleStatusUI(id);
    if (!silent) appendLiveConsole(id, '\n--- 已断开 ---\n', { raw: true });
}

async function sendConsoleKeys(id, text) {
    var st = consoleWindows[id];
    if (!st || !st.connected || !st.port) return;
    try {
        var res = await fetch('/api/console/send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ port: parseInt(st.port, 10), data: text })
        });
        var data = await res.json();
        if (data.status !== 'success') {
            appendLiveConsole(id, '\n[发送失败] ' + (data.msg || '') + '\n', { raw: true });
            if (data.msg && data.msg.indexOf('未连接') >= 0) {
                st.connected = false;
                updateConsoleStatusUI(id);
            }
        }
    } catch (e) {
        appendLiveConsole(id, '\n[发送异常] ' + e + '\n', { raw: true });
    }
}

function onLiveConsoleKeyDown(e, id) {
    var st = consoleWindows[id];
    if (!st || !st.connected) return;
    var data = null;
    if (e.ctrlKey && (e.key === 'c' || e.key === 'C')) {
        data = '\x03';
    } else if (e.key === 'Enter') {
        data = '\r';
    } else if (e.key === 'Backspace') {
        data = '\x08';
    } else if (e.key === 'Tab') {
        data = '\t';
    } else if (e.key === 'Escape') {
        data = '\x1b';
    } else if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        data = e.key;
    } else {
        return;
    }
    e.preventDefault();
    sendConsoleKeys(id, data);
}

function onLiveConsolePaste(e, id) {
    var st = consoleWindows[id];
    if (!st || !st.connected) return;
    e.preventDefault();
    var text = (e.clipboardData || window.clipboardData).getData('text') || '';
    if (text) sendConsoleKeys(id, text.replace(/\r\n/g, '\r').replace(/\n/g, '\r'));
}

function onTopoDevicePickedForConsole(port) {
    if (!port) return;
    if (!Object.keys(consoleWindows).length) return;
    openConsoleWindow(String(port), { autoConnect: false, focusTerminal: false });
}

function _restoreConsoleWindows() {
    var list = null;
    try { list = JSON.parse(localStorage.getItem(CONSOLE_STATE_KEY) || 'null'); } catch (e) { list = null; }
    if (!list || !list.length) return;
    list.forEach(function (item) {
        openConsoleWindow(item.port || null, {
            geom: item.geom,
            minimized: item.minimized,
            autoConnect: false,
            focusTerminal: false
        });
    });
}

function refreshAllConsoleDeviceSelects() {
    Object.keys(consoleWindows).forEach(function (id) {
        var st = consoleWindows[id];
        if (!st) return;
        _fillDeviceSelect(st.sel, st.port || st.sel.value);
        updateConsoleStatusUI(id);
    });
}

function syncConsoleDeviceSelect() {
    refreshAllConsoleDeviceSelects();
}

// 全局拖拽监听只绑一次
(function initConsoleGlobalDrag() {
    if (window.__consoleDragBound) return;
    window.__consoleDragBound = true;
    document.addEventListener('mousemove', _onConsolePointerMove);
    document.addEventListener('mouseup', _onConsolePointerUp);
})();

window.addEventListener('load', function () {
    _restoreConsoleWindows();
    _updateTopConsoleBtn();
});

document.addEventListener('change', function (e) {
    if (e.target && e.target.id === 'deviceSelect') {
        refreshAllConsoleDeviceSelects();
    }
});
