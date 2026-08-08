"""
配置管理模块
统一管理应用配置参数
"""
import os
import logging

logger = logging.getLogger(__name__)


class Config:
    """应用配置类"""
    
    # 服务配置
    HOST = '127.0.0.1'
    PORT = 5001
    DEBUG = False
    
    # Socket 通信配置
    SOCKET_TIMEOUT = 10.0
    MAX_RETRIES = 3
    RETRY_INTERVAL = 1.0
    
    # 文件配置
    MAX_FILE_SIZE = 10 * 1024 * 1024  # 10MB
    ALLOWED_EXTENSIONS = {'.topo', '.xml', '.zip'}
    
    # 日志配置
    LOG_FILE = 'app.log'
    LOG_LEVEL = logging.INFO
    
    # AI 配置
    AI_REQUEST_TIMEOUT = 60
    AI_MAX_TOKENS = 2048
    AI_TEMPERATURE = 0.3
    
    # 历史记录配置
    MAX_HISTORY_RECORDS = 100

    # 性能优化配置
    CMD_TIMEOUT = 1.5  # 单条命令最大等待时间（秒）
    PROMPT_POLL_INTERVAL = 0.05  # 提示符轮询间隔（秒）
    FLUSH_TIMEOUT = 0.3  # 缓冲区清空超时（秒）
    READ_TIMEOUT = 3.0  # 读取命令超时时间（秒）
    BATCH_MAX_WORKERS = 4  # 批量下发最大并发数
    
    # 路径配置
    BASE_DIR = os.path.dirname(os.path.abspath(__file__))
    DATA_DIR = os.path.join(BASE_DIR, 'data')
    TEMPLATES_DIR = os.path.join(DATA_DIR, 'config_templates')
    HISTORY_DIR = os.path.join(DATA_DIR, 'history')
    
    @classmethod
    def init_data_dirs(cls):
        """初始化数据目录"""
        for dir_path in [cls.DATA_DIR, cls.TEMPLATES_DIR, cls.HISTORY_DIR]:
            if not os.path.exists(dir_path):
                os.makedirs(dir_path)
                logger.info(f'创建目录: {dir_path}')


def init_logging(log_file=None, log_level=None):
    """
    统一初始化日志配置
    
    Args:
        log_file: 日志文件路径
        log_level: 日志级别
    """
    log_file = log_file or Config.LOG_FILE
    log_level = log_level or Config.LOG_LEVEL
    
    # 检查是否已经配置过日志
    root_logger = logging.getLogger()
    if root_logger.handlers:
        return
    
    logging.basicConfig(
        level=log_level,
        format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
        handlers=[
            logging.FileHandler(log_file, encoding='utf-8'),
            logging.StreamHandler()
        ]
    )
