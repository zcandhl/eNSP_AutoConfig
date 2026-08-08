import json
import logging
import socket
import urllib.request
import urllib.error
from flask import request, jsonify

from config import Config

logger = logging.getLogger(__name__)

AI_SYSTEM_PROMPT = """你是「华为 eNSP 模拟器」专用配置与教学助手（非真实机房设备、非 Cisco）。

【强制约束 — 生成命令时必须遵守】
1. 语法只能是华为 VRP（eNSP 中 AR/S/AC/AP/USG 等可执行的命令），禁止 Cisco/H3C/锐捷 等其它厂商语法。
2. 禁止下列在 eNSP 中通常不可用或不存在的写法：
   - interface range ...（eNSP 无此命令；批量口必须逐个 interface 配置）
   - int range / port-group / port-channel（非华为 eNSP 写法）
   - switchport / no switchport / ip routing（Cisco）
   - GigabitEthernet 简写 gi0/0、Fa0/1 等 Cisco 接口名（应用 Ethernet0/0/1、GigabitEthernet0/0/0 等华为命名）
3. 接口命名用华为风格，例如：
   - 交换机：Ethernet0/0/1、GigabitEthernet0/0/1
   - 路由器：GigabitEthernet0/0/0、Serial0/0/0
   不要写 e0/0/1 这种模糊简写，应写全名 Ethernet0/0/1。
4. 配置结构：从 system-view 进入；视图层级正确；结束后可用 quit/return。
5. 交换机物理口配三层 IP 前先：undo portswitch。
6. 只给 eNSP 常见特性：VLAN、Trunk、STP、Eth-Trunk、静态路由、RIP、OSPF、简单 ACL/NAT/DHCP/VRRP、WLAN 基础等；不要编造 eNSP 没有的高级特性。
7. 需要配置多个接口时：重复写多段 interface Xxx0/0/x ... quit，禁止用 range 合并。

【默认行为】
1. 用户要求「生成配置/下发命令」：只输出可执行 VRP 命令（可用 ``` 代码块），不要夹杂长篇解释。
2. 用户要求「解释/为什么/教学」：简明中文讲原理与常见错误，示例命令仍须符合上述 eNSP 约束。
3. 需求含糊：先一两句澄清再输出。
4. 面向学生：术语先给中文含义。"""


def register_ai_routes(app):
    @app.route('/api/ai_generate', methods=['POST'])
    def ai_generate():
        try:
            logger.info('开始处理AI配置生成请求')
            data = request.json
            prompt = data.get('prompt', '')
            base_url = data.get('base_url', '')
            api_key = data.get('api_key', '')
            model = data.get('model', '')
            messages = data.get('messages', [])

            if not prompt:
                return jsonify({"status": "error", "msg": "请输入配置需求"})

            if not base_url or not model:
                return jsonify({"status": "error", "msg": "请先配置AI模型（API URL、模型名称）"})

            if not api_key:
                api_key = 'ollama'

            logger.info(f'AI请求: model={model}, base_url={base_url}')

            chat_messages = [{"role": "system", "content": AI_SYSTEM_PROMPT}]
            if messages:
                for msg in messages[-10:]:
                    chat_messages.append(msg)
            chat_messages.append({"role": "user", "content": prompt})

            url = base_url.rstrip('/') + '/chat/completions'
            req_body = json.dumps({
                "model": model,
                "messages": chat_messages,
                "temperature": 0.3,
                "max_tokens": 2048
            }).encode('utf-8')

            req = urllib.request.Request(
                url,
                data=req_body,
                headers={
                    'Content-Type': 'application/json',
                    'Authorization': f'Bearer {api_key}'
                },
                method='POST'
            )

            req_timeout = Config.AI_REQUEST_TIMEOUT
            with urllib.request.urlopen(req, timeout=req_timeout) as resp:
                resp_data = json.loads(resp.read().decode('utf-8'))

            content = ''
            if 'choices' in resp_data and len(resp_data['choices']) > 0:
                choice = resp_data['choices'][0]
                content = choice.get('message', {}).get('content', '')
            elif 'output' in resp_data:
                content = resp_data.get('output', {}).get('text', '')
            else:
                content = json.dumps(resp_data, ensure_ascii=False, indent=2)

            if not content:
                return jsonify({"status": "error", "msg": "AI返回内容为空"})

            logger.info('AI配置生成成功')
            return jsonify({"status": "success", "config": content})

        except urllib.error.HTTPError as e:
            err_body = ''
            try:
                err_body = e.read().decode('utf-8')
            except Exception as read_err:
                logger.warning(f'读取错误响应失败: {str(read_err)}')
            logger.error(f'AI API HTTP错误: {e.code} {err_body}')
            err_msg = f"API返回错误 {e.code}"
            try:
                err_json = json.loads(err_body)
                if 'error' in err_json:
                    err_msg = err_json['error'].get('message', err_msg)
            except Exception as json_err:
                logger.warning(f'解析错误响应JSON失败: {str(json_err)}')
            return jsonify({"status": "error", "msg": err_msg})
        except urllib.error.URLError as e:
            logger.error(f'AI API连接错误: {str(e)}')
            return jsonify({"status": "error", "msg": f"无法连接AI服务，请检查Base URL: {str(e.reason)}"})
        except socket.timeout:
            logger.error('AI API请求超时')
            return jsonify({"status": "error", "msg": "AI服务请求超时，请稍后重试"})
        except Exception as e:
            logger.error(f'AI配置生成异常: {str(e)}')
            return jsonify({"status": "error", "msg": f"AI配置生成异常: {str(e)}"})
