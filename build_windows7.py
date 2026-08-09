import os
import sys
import shutil
import subprocess

ROOT_DIR = os.path.dirname(os.path.abspath(__file__))
DIST_DIR = os.path.join(ROOT_DIR, 'dist')
BUILD_DIR = os.path.join(ROOT_DIR, 'build')
SPEC_FILE = os.path.join(ROOT_DIR, 'eNSP_AutoConfig.spec')

print("=" * 60)
print("  eNSP AutoConfig v1.2 - Build Tool (Windows 7 兼容版)")
print("  Python 3.6.8 环境打包")
print("=" * 60)

print("\n检查 Python 版本...")
print(f"当前 Python: {sys.version}")

if not sys.version.startswith("3.6"):
    print("\n警告: 当前不是 Python 3.6.x 环境!")
    print("建议使用 Python 3.6.8 版本进行打包")
    print("以确保在 Windows 7 上完全兼容")
    response = input("是否继续? (y/N): ")
    if response.lower() != 'y':
        sys.exit(0)

if os.path.exists(DIST_DIR):
    print("\n[1/6] Cleaning dist...")
    shutil.rmtree(DIST_DIR, ignore_errors=True)
if os.path.exists(BUILD_DIR):
    print("[2/6] Cleaning build...")
    shutil.rmtree(BUILD_DIR, ignore_errors=True)
if os.path.exists(SPEC_FILE):
    os.remove(SPEC_FILE)

print("\n[3/6] Installing dependencies...")
deps = [
    "flask==2.0.3",
    "werkzeug==2.0.3",
    "jinja2==3.0.3",
    "markupsafe==2.0.1",
    "pyinstaller==4.10",
]
for dep in deps:
    print(f"  Installing {dep}...")
    subprocess.run([sys.executable, "-m", "pip", "install", "--upgrade", dep],
                   capture_output=True)

print("\n[4/6] PyInstaller packaging (onefile mode)...")

app_py = os.path.join(ROOT_DIR, 'app.py')
templates_dir = os.path.join(ROOT_DIR, 'templates')
static_dir = os.path.join(ROOT_DIR, 'static')
license_file = os.path.join(ROOT_DIR, 'LICENSE')
notice_file = os.path.join(ROOT_DIR, 'NOTICE')

hidden_imports = [
    "jinja2",
    "jinja2.ext",
    "markupsafe",
    "flask",
    "flask.json",
    "werkzeug",
    "werkzeug.utils",
    "werkzeug.serving",
    "ai_handler",
    "template_manager",
    "history_manager",
    "device_info_reader",
    "core_logic",
]

command = [
    sys.executable, "-m", "PyInstaller",
    "--noconfirm",
    "--onefile",
    "--windowed",
    "--name", "eNSP_AutoConfig",
]

for imp in hidden_imports:
    command.extend(["--hidden-import", imp])

command.extend([
    "--add-data", templates_dir + ";templates/",
    "--add-data", static_dir + ";static/",
    "--add-data", license_file + ";.",
    "--add-data", notice_file + ";.",
    app_py
])

print(f"执行命令: {' '.join(command[:5])} ...")
result = subprocess.run(command, capture_output=False)

exe_path = os.path.join(DIST_DIR, 'eNSP_AutoConfig.exe')
if os.path.exists(exe_path):
    size_mb = os.path.getsize(exe_path) / (1024 * 1024)
    print("\n[5/6] Build SUCCESS!")
    print(f"  Output: {exe_path}")
    print(f"  Size: {size_mb:.1f} MB")
else:
    print("\n[5/6] Build FAILED: output file not found")
    sys.exit(1)

print("\n[6/6] Creating data directories...")
history_dir = os.path.join(DIST_DIR, 'data', 'history')
os.makedirs(history_dir, exist_ok=True)
print(f"  Created: {history_dir}")
for name in ('LICENSE', 'NOTICE'):
    src = os.path.join(ROOT_DIR, name)
    dst = os.path.join(DIST_DIR, name)
    if os.path.exists(src):
        shutil.copy2(src, dst)
        print(f"  Copied {name} -> dist/")

print("\n" + "=" * 60)
print("Build completed!")
print("=" * 60)
print("\n使用方法:")
print("1. 将 dist/eNSP_AutoConfig.exe 复制到目标电脑")
print("2. 双击运行，浏览器会自动打开")
print("3. 访问 http://127.0.0.1:5001")
print("\n兼容性: Windows 7 SP1 及以上版本")
print("=" * 60)
