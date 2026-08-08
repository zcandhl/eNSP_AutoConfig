"""教学内容加载。"""
import json
import os
import logging

logger = logging.getLogger(__name__)

_GUIDES_CACHE = None


def _guides_path():
    import sys
    if getattr(sys, 'frozen', False):
        base = getattr(sys, '_MEIPASS', os.path.dirname(sys.executable))
        return os.path.join(base, 'teaching', 'tech_guides.json')
    return os.path.join(os.path.dirname(os.path.abspath(__file__)), 'tech_guides.json')


def load_tech_guides():
    global _GUIDES_CACHE
    if _GUIDES_CACHE is not None:
        return _GUIDES_CACHE
    path = _guides_path()
    try:
        with open(path, 'r', encoding='utf-8') as f:
            _GUIDES_CACHE = json.load(f)
    except Exception as e:
        logger.error(f'加载教学指南失败: {e}')
        _GUIDES_CACHE = {}
    return _GUIDES_CACHE


def get_tech_guide(tech):
    guides = load_tech_guides()
    return guides.get(tech)


def list_tech_guides():
    return load_tech_guides()
