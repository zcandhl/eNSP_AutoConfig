/* 拓扑图画布：设备 / 链路 / 两端接口名 */

var topologyGraph = null;
var topoZoom = 1;
var topoShowIfNames = true;

function renderTopologyGraph(graph) {
    topologyGraph = graph || topologyGraph;
    var host = document.getElementById('topoCanvas');
    var empty = document.getElementById('topoEmpty');
    var meta = document.getElementById('topoMeta');
    var shell = document.getElementById('topoPane');
    if (!host) return;

    document.body.classList.add('has-topology');
    if (shell) shell.classList.add('has-data');

    if (!topologyGraph || !topologyGraph.devices || !topologyGraph.devices.length) {
        host.innerHTML = '';
        if (empty) empty.style.display = '';
        return;
    }
    if (empty) empty.style.display = 'none';

    var devices = topologyGraph.devices;
    var links = topologyGraph.links || [];
    var labels = topologyGraph.labels || [];

    var xs = devices.map(function (d) { return Number(d.cx) || 0; });
    var ys = devices.map(function (d) { return Number(d.cy) || 0; });
    var minX = Math.min.apply(null, xs) - 100;
    var maxX = Math.max.apply(null, xs) + 100;
    var minY = Math.min.apply(null, ys) - 90;
    var maxY = Math.max.apply(null, ys) + 90;
    var width = Math.max(420, maxX - minX);
    var height = Math.max(280, maxY - minY);

    var byId = {};
    devices.forEach(function (d) { byId[d.id] = d; });

    var svg = '<svg class="topo-svg" viewBox="' + minX + ' ' + minY + ' ' + width + ' ' + height +
        '" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="网络拓扑图">';

    // 链路 + 两端接口
    links.forEach(function (link) {
        var a = byId[link.src_id];
        var b = byId[link.dest_id];
        if (!a || !b) return;
        var x1 = Number(a.cx) || 0, y1 = Number(a.cy) || 0;
        var x2 = Number(b.cx) || 0, y2 = Number(b.cy) || 0;
        var isSerial = String(link.media || '').toLowerCase().indexOf('serial') >= 0;
        svg += '<line class="topo-link' + (isSerial ? ' is-serial' : '') + '" x1="' + x1 + '" y1="' + y1 +
            '" x2="' + x2 + '" y2="' + y2 + '" />';

        var srcIf = link.src_if || resolveIfaceName(a, link.src_index);
        var destIf = link.dest_if || resolveIfaceName(b, link.tar_index);

        if (topoShowIfNames) {
            // 靠近两端 22% / 78% 处标注接口
            var p1 = pointAlong(x1, y1, x2, y2, 0.22);
            var p2 = pointAlong(x1, y1, x2, y2, 0.78);
            var mid = pointAlong(x1, y1, x2, y2, 0.5);
            if (srcIf) {
                svg += ifaceLabel(p1.x, p1.y, srcIf, x2 - x1, y2 - y1);
            }
            if (destIf) {
                svg += ifaceLabel(p2.x, p2.y, destIf, x1 - x2, y1 - y2);
            }
            if (link.media && link.media !== 'Copper') {
                svg += '<text class="topo-link-label" x="' + mid.x + '" y="' + (mid.y - 10) + '">' +
                    escapeTopo(link.media) + '</text>';
            }
        }
    });

    labels.forEach(function (lb) {
        var lx = Number(lb.left) || 0;
        var ly = (Number(lb.top) || 0) + 14;
        String(lb.text || '').split('\n').forEach(function (line, i) {
            svg += '<text class="topo-label" x="' + lx + '" y="' + (ly + i * 14) + '">' +
                escapeTopo(line) + '</text>';
        });
    });

    devices.forEach(function (dev) {
        var x = Number(dev.cx) || 0;
        var y = Number(dev.cy) || 0;
        var cat = (dev.category || classifyTopoClient(dev.type) || 'unknown');
        var conf = !!dev.configurable;
        var cls = 'topo-node cat-' + cat + (conf ? ' is-configurable' : ' is-endpoint');
        var portAttr = conf && dev.port ? String(dev.port) : '';
        svg += '<g class="' + cls + '" data-id="' + escapeTopo(dev.id) + '" data-port="' + escapeTopo(portAttr) + '"' +
            (conf ? ' tabindex="0" role="button"' : '') +
            ' transform="translate(' + x + ',' + y + ')">' +
            '<rect class="topo-node-body" x="-46" y="-28" width="92" height="56" rx="12"/>' +
            '<text class="topo-node-icon" y="-4">' + topoIconGlyph(cat) + '</text>' +
            '<text class="topo-node-name" y="16">' + escapeTopo(dev.name) + '</text>' +
            (conf
                ? '<text class="topo-node-port" y="30">:' + escapeTopo(String(dev.port)) + '</text>'
                : '<text class="topo-node-port" y="30">' + escapeTopo(dev.type || '') + '</text>') +
            '</g>';
    });

    svg += '</svg>';
    host.innerHTML = svg;
    host.style.transform = 'scale(' + topoZoom + ')';
    host.style.transformOrigin = 'center center';

    host.querySelectorAll('.topo-node.is-configurable').forEach(function (el) {
        el.addEventListener('click', function () {
            var port = el.getAttribute('data-port');
            if (port && typeof onTopoDevicePicked === 'function') {
                onTopoDevicePicked(port);
            } else if (port && typeof selectDeviceCard === 'function') {
                selectDeviceCard(port);
            }
        });
        el.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                el.click();
            }
        });
    });

    if (meta) {
        var confCount = devices.filter(function (d) { return d.configurable; }).length;
        var withIf = links.filter(function (l) { return l.src_if || l.dest_if; }).length;
        meta.textContent = '节点 ' + devices.length + ' · 可配置 ' + confCount +
            ' · 链路 ' + links.length + (withIf ? '（已标接口 ' + withIf + '）' : '');
    }

    var sel = document.getElementById('deviceSelect');
    if (sel && sel.value) highlightTopoDevice(sel.value);
}

function resolveIfaceName(dev, idx) {
    if (!dev || idx == null) return null;
    var list = dev.interfaces || [];
    for (var i = 0; i < list.length; i++) {
        if (list[i].index === idx) return list[i].name;
    }
    if (idx >= 0 && idx < list.length) return list[idx].name;
    return 'if' + idx;
}

function pointAlong(x1, y1, x2, y2, t) {
    return { x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t };
}

function ifaceLabel(x, y, text, dx, dy) {
    // 沿法线微偏，减少压线
    var len = Math.sqrt(dx * dx + dy * dy) || 1;
    var nx = -dy / len * 10;
    var ny = dx / len * 10;
    var tx = x + nx;
    var ty = y + ny;
    return '<g class="topo-if-label">' +
        '<rect x="' + (tx - 34) + '" y="' + (ty - 9) + '" width="68" height="14" rx="3" class="topo-if-bg"/>' +
        '<text x="' + tx + '" y="' + (ty + 2) + '">' + escapeTopo(shortIfName(text)) + '</text>' +
        '</g>';
}

function shortIfName(name) {
    return String(name || '')
        .replace(/^GigabitEthernet/i, 'GE')
        .replace(/^Ethernet/i, 'Eth')
        .replace(/^Serial/i, 'S');
}

function toggleTopoIfNames() {
    topoShowIfNames = !topoShowIfNames;
    var btn = document.getElementById('btnToggleIfNames');
    if (btn) btn.classList.toggle('active', topoShowIfNames);
    if (topologyGraph) renderTopologyGraph(topologyGraph);
}

function classifyTopoClient(type) {
    var t = String(type || '').toUpperCase();
    if (/S\d|CE\d|LSW|SWITCH|CX/.test(t)) return 'switch';
    if (/AR|NE|ROUTER|R250/.test(t)) return 'router';
    if (/USG|FW|FIREWALL/.test(t)) return 'firewall';
    if (/AC\d|AP\d|WLAN|STA/.test(t)) return 'wlan_ac';
    if (/PC|LAPTOP|CLIENT|SERVER/.test(t)) return 'endpoint';
    return 'unknown';
}

function topoIconGlyph(cat) {
    if (cat === 'router' || cat === 'l3_switch') return 'R';
    if (cat === 'switch') return 'S';
    if (cat === 'firewall') return 'F';
    if (cat === 'wlan_ac') return 'W';
    if (cat === 'endpoint') return 'P';
    return 'N';
}

function highlightTopoDevice(port) {
    var host = document.getElementById('topoCanvas');
    if (!host) return;
    host.querySelectorAll('.topo-node').forEach(function (el) {
        el.classList.toggle('is-selected', String(el.getAttribute('data-port')) === String(port || ''));
    });
}

function topoZoomBy(delta) {
    topoZoom = Math.max(0.55, Math.min(1.8, topoZoom + delta));
    var host = document.getElementById('topoCanvas');
    if (host) {
        host.style.transform = 'scale(' + topoZoom + ')';
        host.style.transformOrigin = 'center center';
    }
}

function topoZoomReset() {
    topoZoom = 1;
    topoZoomBy(0);
}

function escapeTopo(s) {
    return String(s == null ? '' : s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

window.addEventListener('resize', function () {
    if (topologyGraph) renderTopologyGraph(topologyGraph);
});
