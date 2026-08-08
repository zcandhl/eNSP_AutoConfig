"""配置生成公共工具：注解结构、参数解析。"""


def annotate(cmd, explain=''):
    """单条带释义的命令。"""
    return {'cmd': cmd, 'explain': explain or ''}


def join_commands(items):
    """
    items: list of str or annotate() dicts
    返回 (text, annotations)
    """
    lines = []
    annotations = []
    for item in items:
        if isinstance(item, dict):
            cmd = (item.get('cmd') or '').strip()
            explain = item.get('explain') or ''
        else:
            cmd = str(item).strip()
            explain = ''
        if not cmd:
            continue
        lines.append(cmd)
        annotations.append({'cmd': cmd, 'explain': explain})
    text = '\n'.join(lines) + ('\n' if lines else '')
    return text, annotations


def split_csv(value):
    if not value:
        return []
    return [v.strip() for v in str(value).replace('，', ',').split(',') if v.strip()]


def split_lines(value):
    if not value:
        return []
    if isinstance(value, list):
        return [str(v).strip() for v in value if str(v).strip()]
    text = str(value).replace('\r\n', '\n').replace('\r', '\n')
    return [ln.strip() for ln in text.split('\n') if ln.strip()]


def format_vlan_list(vlan_str):
    if not vlan_str:
        return '1'
    return ' '.join(split_csv(vlan_str))


def error_result(msg):
    text = f"// 错误：{msg}\n"
    return text, [{'cmd': text.strip(), 'explain': '参数校验失败'}]
