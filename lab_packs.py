"""实验包向导：按课时场景生成多步配置与说明。"""
import json
import logging
import os
import sys

from generators import generate_annotated

logger = logging.getLogger(__name__)

_PACKS_CACHE = None


def _packs_path():
    if getattr(sys, 'frozen', False):
        base = getattr(sys, '_MEIPASS', os.path.dirname(sys.executable))
        return os.path.join(base, 'teaching', 'lab_packs.json')
    return os.path.join(os.path.dirname(os.path.abspath(__file__)), 'teaching', 'lab_packs.json')


def load_lab_packs():
    global _PACKS_CACHE
    if _PACKS_CACHE is not None:
        return _PACKS_CACHE
    path = _packs_path()
    try:
        with open(path, 'r', encoding='utf-8') as f:
            _PACKS_CACHE = json.load(f)
    except Exception as e:
        logger.error(f'加载实验包失败: {e}')
        _PACKS_CACHE = {}
    return _PACKS_CACHE


def list_lab_packs():
    packs = load_lab_packs()
    return [
        {
            'id': pid,
            'title': p.get('title', pid),
            'summary': p.get('summary', ''),
            'difficulty': p.get('difficulty', '基础'),
            'techs': p.get('techs', []),
        }
        for pid, p in packs.items()
    ]


def get_lab_pack(pack_id):
    return load_lab_packs().get(pack_id)


def _fill_template(obj, variables):
    """递归将 {{var}} 替换为变量值。"""
    if isinstance(obj, str):
        out = obj
        for k, v in variables.items():
            out = out.replace('{{' + k + '}}', str(v))
        return out
    if isinstance(obj, list):
        return [_fill_template(x, variables) for x in obj]
    if isinstance(obj, dict):
        return {k: _fill_template(v, variables) for k, v in obj.items()}
    return obj


def build_lab_pack(pack_id, variables=None, device_category='unknown'):
    """
    根据实验包与用户变量，生成分步配置。
    返回 steps: [{title, explain, tech, params, text, annotations, verify}, ...]
    """
    pack = get_lab_pack(pack_id)
    if not pack:
        return {'status': 'error', 'msg': '未找到该实验包'}

    variables = variables or {}
    defaults = pack.get('defaults', {})
    merged = dict(defaults)
    merged.update({k: v for k, v in variables.items() if v not in (None, '')})

    missing = [f for f in pack.get('required', []) if not merged.get(f)]
    if missing:
        return {'status': 'error', 'msg': f'缺少参数: {", ".join(missing)}', 'required': missing}

    steps_out = []
    for step in pack.get('steps', []):
        filled = _fill_template(step, merged)
        tech = filled.get('tech')
        params = filled.get('params', {})
        cat = filled.get('device_category') or device_category or 'unknown'
        result = generate_annotated(tech, params, cat) if tech else {
            'text': '', 'annotations': [], 'commands': []
        }
        steps_out.append({
            'id': filled.get('id', ''),
            'title': filled.get('title', ''),
            'explain': filled.get('explain', ''),
            'tech': tech,
            'params': params,
            'device_role': filled.get('device_role', ''),
            'text': result.get('text', ''),
            'annotations': result.get('annotations', []),
            'commands': result.get('commands', []),
            'verify': filled.get('verify', {}),
            'error': result.get('text', '').lstrip().startswith('// 错误'),
        })

    return {
        'status': 'success',
        'pack_id': pack_id,
        'title': pack.get('title', pack_id),
        'summary': pack.get('summary', ''),
        'tips': pack.get('tips', []),
        'variables': merged,
        'steps': steps_out,
    }


def register_lab_pack_routes(app):
    from flask import request, jsonify

    @app.route('/api/lab_packs', methods=['GET'])
    def api_list_lab_packs():
        return jsonify({'status': 'success', 'packs': list_lab_packs()})

    @app.route('/api/lab_packs/<pack_id>', methods=['GET'])
    def api_get_lab_pack(pack_id):
        pack = get_lab_pack(pack_id)
        if not pack:
            return jsonify({'status': 'error', 'msg': '未找到实验包'})
        # 不返回内部 defaults 以外的敏感内容；返回 schema
        return jsonify({
            'status': 'success',
            'pack': {
                'id': pack_id,
                'title': pack.get('title'),
                'summary': pack.get('summary'),
                'difficulty': pack.get('difficulty'),
                'required': pack.get('required', []),
                'fields': pack.get('fields', []),
                'defaults': pack.get('defaults', {}),
                'tips': pack.get('tips', []),
                'step_titles': [s.get('title') for s in pack.get('steps', [])],
            }
        })

    @app.route('/api/lab_packs/<pack_id>/build', methods=['POST'])
    def api_build_lab_pack(pack_id):
        data = request.json or {}
        result = build_lab_pack(
            pack_id,
            variables=data.get('variables', {}),
            device_category=data.get('device_category', 'unknown'),
        )
        return jsonify(result)
