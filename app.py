# Copyright 2026 zcandhl
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#     http://www.apache.org/licenses/LICENSE-2.0

import os
import sys
import threading
import webbrowser
import time
import tempfile
import logging
from concurrent.futures import ThreadPoolExecutor, as_completed
from flask import Flask, render_template, request, jsonify, Response, stream_with_context
from config import Config, init_logging
from core_logic import parse_topo, generate_config, push_to_device, get_device_interfaces, classify_device, get_available_techs, save_device_config, read_current_params, validate_params, check_device_status, list_device_vlans
from device_info_reader import get_full_device_config, get_detailed_device_info, get_device_diagnostics, get_network_topology_info
from ai_handler import register_ai_routes
from template_manager import register_template_routes
from history_manager import register_history_routes
from teaching import get_tech_guide, list_tech_guides
from lab_packs import register_lab_pack_routes
from verify_helper import register_verify_routes
import console_session

# 初始化日志
init_logging()
logger = logging.getLogger(__name__)

if getattr(sys, 'frozen', False):
    template_folder = os.path.join(sys._MEIPASS, 'templates')
    static_folder = os.path.join(sys._MEIPASS, 'static')
    app = Flask(__name__, template_folder=template_folder, static_folder=static_folder)
else:
    app = Flask(__name__)

# 开发时改 HTML/模板后无需重启即可生效
app.config['TEMPLATES_AUTO_RELOAD'] = True
app.jinja_env.auto_reload = True

register_ai_routes(app)
register_template_routes(app)
register_history_routes(app)
register_lab_pack_routes(app)
register_verify_routes(app)

# 注册核心API路由
@app.route('/api/upload_topo', methods=['POST'])
def upload_topo():
    try:
        logger.info('开始处理拓扑文件上传')
        if 'file' not in request.files:
            logger.warning('上传请求中没有文件')
            return jsonify({"status": "error", "msg": "没有文件"})
        file = request.files['file']
        if file.filename == '':
            logger.warning('未选择文件')
            return jsonify({"status": "error", "msg": "未选择文件"})

        if file.content_length and file.content_length > Config.MAX_FILE_SIZE:
            logger.warning(f'文件过大: {file.content_length} bytes')
            return jsonify({"status": "error", "msg": f"文件大小超过限制（最大{Config.MAX_FILE_SIZE // 1024 // 1024}MB）"})

        ext = os.path.splitext(file.filename)[1].lower()
        if ext not in Config.ALLOWED_EXTENSIONS:
            logger.warning(f'文件类型不允许: {ext}')
            return jsonify({"status": "error", "msg": "文件类型不允许，仅支持 .topo、.xml、.zip 文件"})

        logger.info(f'接收到文件: {file.filename}, 大小: {file.content_length} bytes, 类型: {ext}')
        temp_dir = tempfile.gettempdir()
        temp_file = tempfile.NamedTemporaryFile(suffix=ext, delete=False, dir=temp_dir)
        temp_path = temp_file.name
        temp_file.close()

        file.save(temp_path)
        logger.info(f'文件保存到临时路径: {temp_path}')

        result = parse_topo(temp_path)
        logger.info(f'拓扑解析结果: {result}')

        if os.path.exists(temp_path):
            os.remove(temp_path)
            logger.info('临时文件已删除')

        if result.get('status') == 'success' and 'data' in result:
            for dev in result['data']:
                dev['category'] = classify_device(dev.get('type', ''))
                dev['available_techs'] = get_available_techs(dev.get('type', ''))
            topo = result.get('topology') or {}
            for dev in topo.get('devices') or []:
                dev['category'] = classify_device(dev.get('type', ''))
                if dev.get('configurable'):
                    dev['available_techs'] = get_available_techs(dev.get('type', ''))

        return jsonify(result)
    except Exception as e:
        logger.error(f'上传处理异常: {str(e)}')
        return jsonify({"status": "error", "msg": f"上传处理异常: {str(e)}"})

@app.route('/api/validate_config', methods=['POST'])
def validate_config():
    try:
        logger.info('开始处理配置验证')
        data = request.json
        tech = data.get('tech')
        params = data.get('params', {})
        logger.info(f'配置验证参数: 技术={tech}, 参数={params}')
        if not tech:
            logger.warning('缺少技术类型参数')
            return jsonify({"status": "error", "msg": "缺少技术类型参数"})
        validation = validate_params(tech, params)
        logger.info(f'配置验证结果: {validation}')
        return jsonify(validation)
    except Exception as e:
        logger.error(f'配置验证异常: {str(e)}')
        return jsonify({"status": "error", "msg": f"配置验证异常: {str(e)}"})

@app.route('/api/preview_config', methods=['POST'])
def preview_config():
    try:
        logger.info('开始处理配置预览')
        data = request.json
        tech = data.get('tech')
        params = data.get('params', {})
        dev_cat = 'unknown'
        device_type = data.get('device_type', '')
        if device_type:
            dev_cat = classify_device(device_type)
        logger.info(f'配置预览参数: 技术={tech}, 设备类别={dev_cat}, 参数={params}')
        if not tech:
            logger.warning('缺少技术类型参数')
            return jsonify({"status": "error", "msg": "缺少技术类型参数"})
        result = generate_config(tech, params, dev_cat, preview=True, with_annotations=True)
        text = result.get('text', '')
        if result.get('error') or text.lstrip().startswith('// 错误'):
            logger.warning(f'配置生成失败: {text}')
            return jsonify({"status": "error", "msg": text})
        logger.info('配置预览生成成功')
        return jsonify({
            "status": "success",
            "config": text,
            "annotations": result.get('annotations', []),
            "commands": result.get('commands', []),
        })
    except Exception as e:
        logger.error(f'配置预览异常: {str(e)}')
        return jsonify({"status": "error", "msg": f"配置预览异常: {str(e)}"})


@app.route('/api/tech_guide', methods=['GET'])
@app.route('/api/tech_guide/<tech>', methods=['GET'])
def tech_guide(tech=None):
    try:
        if tech:
            guide = get_tech_guide(tech)
            if not guide:
                return jsonify({"status": "error", "msg": "未找到该技术的教学说明"})
            return jsonify({"status": "success", "tech": tech, "guide": guide})
        return jsonify({"status": "success", "guides": list_tech_guides()})
    except Exception as e:
        logger.error(f'获取教学说明异常: {str(e)}')
        return jsonify({"status": "error", "msg": str(e)})

@app.route('/api/console/connect', methods=['POST'])
def console_connect():
    try:
        data = request.json or {}
        port = data.get('port')
        if not port:
            return jsonify({"status": "error", "msg": "缺少端口参数"})
        result = console_session.connect(int(port))
        return jsonify(result)
    except ConnectionRefusedError:
        return jsonify({"status": "error", "msg": "连接被拒绝，请确认 eNSP 中设备已启动"})
    except Exception as e:
        logger.error('Console 连接失败: %s', e)
        return jsonify({"status": "error", "msg": str(e)})


@app.route('/api/console/disconnect', methods=['POST'])
def console_disconnect():
    try:
        data = request.json or {}
        port = data.get('port')
        if not port:
            return jsonify({"status": "error", "msg": "缺少端口参数"})
        return jsonify(console_session.disconnect(int(port)))
    except Exception as e:
        return jsonify({"status": "error", "msg": str(e)})


@app.route('/api/console/send', methods=['POST'])
def console_send():
    try:
        data = request.json or {}
        port = data.get('port')
        if not port:
            return jsonify({"status": "error", "msg": "缺少端口参数"})
        return jsonify(console_session.send(
            int(port),
            data=data.get('data'),
            data_b64=data.get('data_b64')
        ))
    except Exception as e:
        return jsonify({"status": "error", "msg": str(e)})


@app.route('/api/console/status', methods=['GET'])
def console_status():
    try:
        port = request.args.get('port')
        if not port:
            return jsonify({"status": "error", "msg": "缺少端口参数"})
        return jsonify(console_session.status(int(port)))
    except Exception as e:
        return jsonify({"status": "error", "msg": str(e)})


@app.route('/api/console/stream')
def console_stream():
    port = request.args.get('port')
    if not port:
        return jsonify({"status": "error", "msg": "缺少端口参数"}), 400

    @stream_with_context
    def generate():
        for chunk in console_session.stream_events(int(port)):
            yield chunk

    resp = Response(generate(), mimetype='text/event-stream')
    resp.headers['Cache-Control'] = 'no-cache'
    resp.headers['X-Accel-Buffering'] = 'no'
    resp.headers['Connection'] = 'keep-alive'
    return resp


@app.route('/api/push_config', methods=['POST'])
def push_config():
    try:
        logger.info('开始处理配置推送')
        data = request.json
        port = data.get('port')
        tech = data.get('tech')
        params = data.get('params', {})
        dev_cat = 'unknown'
        device_type = data.get('device_type', '')
        if device_type:
            dev_cat = classify_device(device_type)
        logger.info(f'配置推送参数: 端口={port}, 技术={tech}, 设备类别={dev_cat}, 参数={params}')
        if not port or not tech:
            logger.warning('缺少必要参数')
            return jsonify({"status": "error", "msg": "缺少必要参数"})
        try:
            console_session.disconnect(int(port))
        except Exception:
            pass
        commands = generate_config(tech, params, dev_cat)
        if not commands or commands.startswith("// 错误"):
            logger.warning(f'配置生成失败: {commands}')
            return jsonify({"status": "error", "msg": commands or "配置生成失败，请检查参数"})
        logger.info('配置命令生成成功')
        result = push_to_device(port, commands)
        logger.info(f'配置推送结果: {result}')
        return jsonify(result)
    except Exception as e:
        logger.error(f'服务器内部错误: {str(e)}')
        return jsonify({"status": "error", "msg": f"服务器内部错误: {str(e)}"})

@app.route('/api/get_interfaces', methods=['POST'])
def get_interfaces_route():
    try:
        logger.info('开始获取设备接口列表')
        data = request.json
        port = data.get('port')
        logger.info(f'获取接口列表参数: 端口={port}')
        if not port:
            logger.warning('未指定设备端口')
            return jsonify({"status": "error", "msg": "未指定设备端口"})
        result = get_device_interfaces(port)
        logger.info(f'接口列表获取结果: {result}')
        return jsonify(result)
    except Exception as e:
        logger.error(f'获取接口列表异常: {str(e)}')
        return jsonify({"status": "error", "msg": str(e)})


@app.route('/api/list_vlans', methods=['POST'])
def list_vlans_route():
    try:
        data = request.json or {}
        port = data.get('port')
        if not port:
            return jsonify({"status": "error", "msg": "未指定设备端口"})
        result = list_device_vlans(int(port))
        return jsonify(result)
    except Exception as e:
        logger.error(f'获取 VLAN 列表异常: {str(e)}')
        return jsonify({"status": "error", "msg": str(e)})

@app.route('/api/get_config', methods=['POST'])
def get_config():
    try:
        logger.info('开始读取设备完整配置')
        data = request.json
        port = data.get('port')
        if not port:
            return jsonify({"status": "error", "msg": "缺少端口参数"})
        result = get_full_device_config(int(port))
        logger.info(f'设备完整配置读取结果: {result.get("status")}')
        return jsonify(result)
    except Exception as e:
        logger.error(f'读取设备配置异常: {str(e)}')
        return jsonify({"status": "error", "msg": str(e)})

@app.route('/api/push_custom_config', methods=['POST'])
def push_custom_config():
    try:
        data = request.json
        port = data.get('port')
        commands = data.get('commands', '')
        if not port or not commands:
            return jsonify({"status": "error", "msg": "缺少端口或命令参数"})
        try:
            console_session.disconnect(int(port))
        except Exception:
            pass
        result = push_to_device(int(port), commands)
        # 统一补齐 msg，避免前端只读 msg 时出现 undefined
        if isinstance(result, dict) and 'msg' not in result:
            if result.get('status') == 'success':
                result['msg'] = '配置推送完成'
            else:
                result['msg'] = (result.get('log') or '推送失败')[:500]
        return jsonify(result)
    except Exception as e:
        logger.error(f'推送自定义配置异常: {str(e)}')
        return jsonify({"status": "error", "msg": str(e)})

@app.route('/api/batch_push_config', methods=['POST'])
def batch_push_config():
    try:
        logger.info('开始处理批量配置推送')
        data = request.json
        devices = data.get('devices', [])
        tech = data.get('tech')
        params = data.get('params', {})
        if not devices or not tech:
            logger.warning('缺少设备列表或技术类型参数')
            return jsonify({"status": "error", "msg": "缺少设备列表或技术类型参数"})
        logger.info(f'批量配置参数: 设备数量={len(devices)}, 技术={tech}, 参数={params}')
        for device in devices:
            try:
                if device.get('port'):
                    console_session.disconnect(int(device.get('port')))
            except Exception:
                pass

        def _push_single_device(device):
            port = device.get('port')
            device_type = device.get('device_type') or device.get('type', '')
            dev_cat = classify_device(device_type) if device_type else 'unknown'
            commands = generate_config(tech, params, dev_cat)
            if commands.startswith("// 错误"):
                return {
                    "port": port,
                    "device_name": device.get('name', f'设备{port}'),
                    "status": "error",
                    "msg": commands
                }
            result = push_to_device(port, commands)
            return {
                "port": port,
                "device_name": device.get('name', f'设备{port}'),
                "status": result.get('status'),
                "log": result.get('log')
            }

        max_workers = min(len(devices), Config.BATCH_MAX_WORKERS)
        results = [None] * len(devices)
        with ThreadPoolExecutor(max_workers=max_workers) as executor:
            future_to_idx = {
                executor.submit(_push_single_device, device): idx
                for idx, device in enumerate(devices)
            }
            for future in as_completed(future_to_idx):
                idx = future_to_idx[future]
                results[idx] = future.result()

        logger.info(f'批量配置完成，共处理 {len(devices)} 个设备')
        return jsonify({"status": "success", "results": results})
    except Exception as e:
        logger.error(f'批量配置推送异常: {str(e)}')
        return jsonify({"status": "error", "msg": str(e)})

@app.route('/api/check_device_status', methods=['POST'])
def check_device_status_route():
    try:
        logger.info('开始处理设备状态检查')
        data = request.json
        port = data.get('port')
        ports = data.get('ports', [])
        if port:
            # 检查单个设备状态
            result = check_device_status(port)
            logger.info(f'设备状态检查结果: {result}')
            return jsonify(result)
        elif ports:
            max_workers = min(len(ports), Config.BATCH_MAX_WORKERS)
            results = [None] * len(ports)
            with ThreadPoolExecutor(max_workers=max_workers) as executor:
                future_to_idx = {
                    executor.submit(check_device_status, p): idx
                    for idx, p in enumerate(ports)
                }
                for future in as_completed(future_to_idx):
                    idx = future_to_idx[future]
                    results[idx] = future.result()
            logger.info(f'批量设备状态检查完成，共检查 {len(ports)} 个设备')
            return jsonify({"status": "success", "results": results})
        else:
            logger.warning('缺少端口参数')
            return jsonify({"status": "error", "msg": "缺少端口参数"})
    except Exception as e:
        logger.error(f'设备状态检查异常: {str(e)}')
        return jsonify({"status": "error", "msg": str(e)})

@app.route('/api/save_device_config', methods=['POST'])
def save_config():
    try:
        data = request.json
        port = data.get('port')
        if not port:
            return jsonify({"status": "error", "msg": "缺少端口参数"})
        result = save_device_config(int(port))
        return jsonify(result)
    except Exception as e:
        logger.error(f'保存设备配置异常: {str(e)}')
        return jsonify({"status": "error", "msg": str(e)})

@app.route('/api/read_current_params', methods=['POST'])
def read_params():
    try:
        data = request.json
        port = data.get('port')
        tech = data.get('tech')
        if not port or not tech:
            return jsonify({"status": "error", "msg": "缺少端口或技术类型参数"})
        result = read_current_params(int(port), tech)
        return jsonify(result)
    except Exception as e:
        logger.error(f'读取配置参数异常: {str(e)}')
        return jsonify({"status": "error", "msg": str(e)})


@app.route('/api/get_full_config', methods=['POST'])
def get_full_config():
    try:
        logger.info('开始获取设备完整配置信息')
        data = request.json
        port = data.get('port')
        if not port:
            return jsonify({"status": "error", "msg": "缺少端口参数"})
        result = get_full_device_config(int(port))
        logger.info(f'设备完整配置信息获取结果: {result.get("status")}')
        return jsonify(result)
    except Exception as e:
        logger.error(f'获取设备完整配置异常: {str(e)}')
        return jsonify({"status": "error", "msg": str(e)})


@app.route('/api/get_detailed_info', methods=['POST'])
def get_detailed_info():
    try:
        logger.info('开始获取设备详细信息')
        data = request.json
        port = data.get('port')
        if not port:
            return jsonify({"status": "error", "msg": "缺少端口参数"})
        result = get_detailed_device_info(int(port))
        logger.info(f'设备详细信息获取结果: {result.get("status")}')
        return jsonify(result)
    except Exception as e:
        logger.error(f'获取设备详细信息异常: {str(e)}')
        return jsonify({"status": "error", "msg": str(e)})


@app.route('/api/get_diagnostics', methods=['POST'])
def get_diagnostics():
    try:
        logger.info('开始获取设备诊断信息')
        data = request.json
        port = data.get('port')
        if not port:
            return jsonify({"status": "error", "msg": "缺少端口参数"})
        result = get_device_diagnostics(int(port))
        logger.info(f'设备诊断信息获取结果: {result.get("status")}')
        return jsonify(result)
    except Exception as e:
        logger.error(f'获取设备诊断信息异常: {str(e)}')
        return jsonify({"status": "error", "msg": str(e)})


@app.route('/api/get_topology_info', methods=['POST'])
def get_topology_info():
    try:
        logger.info('开始获取网络拓扑信息')
        data = request.json
        port = data.get('port')
        if not port:
            return jsonify({"status": "error", "msg": "缺少端口参数"})
        result = get_network_topology_info(int(port))
        logger.info(f'网络拓扑信息获取结果: {result.get("status")}')
        return jsonify(result)
    except Exception as e:
        logger.error(f'获取网络拓扑信息异常: {str(e)}')
        return jsonify({"status": "error", "msg": str(e)})


@app.route('/')
def index():
    resp = app.make_response(render_template('index.html'))
    resp.headers['Cache-Control'] = 'no-store, no-cache, must-revalidate, max-age=0'
    resp.headers['Pragma'] = 'no-cache'
    resp.headers['X-UI-Build'] = 'topo-classroom-v3'
    return resp


@app.route('/api/ui_build')
def ui_build():
    """用于确认当前连到的是不是新界面进程。"""
    return jsonify({
        "build": "topo-classroom-v3",
        "features": ["topology-canvas", "step-flow", "more-drawer"]
    })


def _port_in_use(host, port):
    import socket
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.settimeout(0.5)
    try:
        return sock.connect_ex((host, port)) == 0
    finally:
        sock.close()


def start_flask():
    logger.info('Flask服务开始启动')
    host = Config.HOST
    port = Config.PORT
    if _port_in_use(host if host != '0.0.0.0' else '127.0.0.1', port):
        logger.error('端口 %s 已被占用！请先关闭旧的 python app.py / eNSP 进程，否则浏览器会打开旧界面。', port)
        print(f'\n[错误] 端口 {port} 已被占用。请结束旧进程后再启动，否则会看到旧界面。\n')
        return
    try:
        # threaded=True：SSE Console 流与按键 POST 可并发
        app.run(host=host, port=port, debug=Config.DEBUG, use_reloader=False, threaded=True)
    except Exception as e:
        logger.error(f'Flask服务启动失败: {str(e)}')


def run_with_window():
    logger.info('开始启动带状态窗口的应用')
    try:
        import tkinter as tk
        from tkinter import messagebox, font as tkfont
        logger.info('Tkinter模块导入成功')
    except ImportError:
        logger.warning('Tkinter模块导入失败，将以无窗口模式启动')
        threading.Thread(target=start_flask, daemon=True).start()
        time.sleep(1.5)
        webbrowser.open("http://127.0.0.1:5001")
        logger.info('浏览器已打开')
        try:
            while True:
                time.sleep(1)
        except KeyboardInterrupt:
            logger.info('用户中断程序')
            os._exit(0)
        return

    BG_COLOR = "#1a2332"
    BG_LIGHT = "#253347"
    FG_COLOR = "#c8d6e5"
    ACCENT = "#409eff"
    SUCCESS = "#67c23a"
    DANGER = "#f56c6c"
    DIM_COLOR = "#6a8a9a"

    root = tk.Tk()
    root.title("eNSP配置助手 v1.2")
    root.geometry("460x320")
    root.resizable(False, False)
    root.configure(bg=BG_COLOR)
    root.eval('tk::PlaceWindow . center')

    try:
        root.iconbitmap(default='')
    except Exception as e:
        logger.warning(f'图标加载失败: {str(e)}')

    header = tk.Frame(root, bg=BG_LIGHT, height=60)
    header.pack(fill=tk.X)
    header.pack_propagate(False)

    title_label = tk.Label(header, text="eNSP配置助手 v1.2",
                           font=("Microsoft YaHei", 14, "bold"),
                           fg=ACCENT, bg=BG_LIGHT)
    title_label.pack(pady=(12, 0))

    subtitle_label = tk.Label(header, text="华为网络设备自动化配置工具",
                              font=("Microsoft YaHei", 9), fg=DIM_COLOR, bg=BG_LIGHT)
    subtitle_label.pack(pady=(0, 8))

    body = tk.Frame(root, bg=BG_COLOR)
    body.pack(fill=tk.BOTH, expand=True, padx=24, pady=16)

    status_icon = tk.Label(body, text="...", font=("Segoe UI Emoji", 20),
                           fg=DIM_COLOR, bg=BG_COLOR)
    status_icon.pack(pady=(8, 4))

    status_label = tk.Label(body, text="正在启动服务...",
                            font=("Microsoft YaHei", 12, "bold"),
                            fg=FG_COLOR, bg=BG_COLOR)
    status_label.pack(pady=2)

    info_label = tk.Label(body, text="请稍候...",
                          font=("Microsoft YaHei", 9), fg=DIM_COLOR, bg=BG_COLOR)
    info_label.pack(pady=2)

    url_label = tk.Label(body, text="", font=("Consolas", 10),
                         fg=ACCENT, bg=BG_COLOR, cursor="hand2")
    url_label.pack(pady=4)

    def on_url_click(event):
        webbrowser.open("http://127.0.0.1:5001")

    url_label.bind("<Button-1>", on_url_click)

    btn_frame = tk.Frame(body, bg=BG_COLOR)
    btn_frame.pack(pady=8)

    open_btn = tk.Button(btn_frame, text="  打开浏览器  ",
                         font=("Microsoft YaHei", 10),
                         bg=ACCENT, fg="white", relief=tk.FLAT,
                         activebackground="#66b1ff", activeforeground="white",
                         cursor="hand2", command=lambda: webbrowser.open("http://127.0.0.1:5001"))
    open_btn.pack(side=tk.LEFT, padx=6)

    stop_btn = tk.Button(btn_frame, text="  停止服务  ",
                         font=("Microsoft YaHei", 10),
                         bg=DANGER, fg="white", relief=tk.FLAT,
                         activebackground="#f78989", activeforeground="white",
                         cursor="hand2", command=lambda: on_close())
    stop_btn.pack(side=tk.LEFT, padx=6)

    footer = tk.Label(root, text="端口: 5001 | 主机: 127.0.0.1",
                      font=("Microsoft YaHei", 8), fg=DIM_COLOR, bg=BG_LIGHT)
    footer.pack(fill=tk.X, side=tk.BOTTOM, pady=4)

    def on_close():
        if messagebox.askokcancel("退出", "确定要退出程序吗？\n正在进行的配置可能会中断。"):
            root.destroy()
            os._exit(0)

    root.protocol("WM_DELETE_WINDOW", on_close)

    flask_thread = threading.Thread(target=start_flask, daemon=True)
    flask_thread.start()

    def check_server():
        logger.info('开始检查服务状态')
        import socket
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        result = sock.connect_ex(('127.0.0.1', 5001))
        if result == 0:
            logger.info('服务启动成功')
            status_icon.config(text="", fg=SUCCESS)
            status_label.config(text="服务已启动", fg=SUCCESS)
            info_label.config(text="点击下方按钮或链接访问配置界面", fg=FG_COLOR)
            url_label.config(text="http://127.0.0.1:5001")
            webbrowser.open("http://127.0.0.1:5001")
        else:
            logger.warning('服务启动失败，端口5001可能被占用')
            status_icon.config(text="", fg=DANGER)
            status_label.config(text="服务启动失败", fg=DANGER)
            info_label.config(text="端口 5001 可能被占用，请检查", fg=DANGER)
            retry_btn = tk.Button(btn_frame, text="  重试  ",
                                  font=("Microsoft YaHei", 10),
                                  bg="#e6a23c", fg="white", relief=tk.FLAT,
                                  cursor="hand2", command=lambda: [retry_btn.destroy(), check_server()])
            retry_btn.pack(side=tk.LEFT, padx=6)
        sock.close()

    root.after(2500, check_server)
    root.mainloop()

if __name__ == '__main__':
    logger.info('应用程序开始启动')
    if getattr(sys, 'frozen', False):
        logger.info('以打包模式启动，使用带状态窗口的启动器')
        run_with_window()
    else:
        logger.info('以开发模式启动')
        port = Config.PORT
        check_host = '127.0.0.1'
        if _port_in_use(check_host, port):
            logger.error('端口 %s 已被占用，拒绝启动（避免打开旧界面）', port)
            print(f'\n[错误] 端口 {port} 已被占用。')
            print('请先在任务管理器结束多余的 python.exe，或在 PowerShell 执行：')
            print(f'  Get-NetTCPConnection -LocalPort {port} | Select OwningProcess')
            print('  Stop-Process -Id <PID> -Force')
            print('然后再运行: python app.py\n')
            sys.exit(1)
        threading.Thread(target=start_flask, daemon=True).start()
        time.sleep(1.5)
        if not _port_in_use(check_host, port):
            logger.error('Flask 未能绑定端口，请查看上方日志')
            sys.exit(1)
        # 带 build 参数强制浏览器不走缓存
        webbrowser.open(f"http://127.0.0.1:{port}/?ui=topo-v3")
        logger.info('浏览器已打开（topo-classroom-v3）')
        try:
            while True:
                time.sleep(1)
        except KeyboardInterrupt:
            logger.info('用户中断程序')
            pass
