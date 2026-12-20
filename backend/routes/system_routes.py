import os
import re
import sys
import subprocess
import requests
import psutil
from flask import Blueprint, abort, request, jsonify, render_template, send_from_directory, current_app

from core.paths import (
    get_backend_static_dir,
    get_frontend_build_dir,
    get_resource_path,
)
import services.state_service as state_svc
from services.hardware_service import get_system_hardware_profile

MIKA_VERSION = "1.0.0"
MIKA_GITHUB_REPO = "kaziabir/Mika-AI"

# Prime psutil's non-blocking CPU sampler so the first /stats poll reports a delta.
try:
    psutil.cpu_percent(interval=None)
except Exception:
    pass

system_bp = Blueprint('system_bp', __name__)

def _get_frontend_build_dir():
    candidates = [str(get_frontend_build_dir())]
    if getattr(sys, 'frozen', False):
        meipass = getattr(sys, '_MEIPASS', None)
        if meipass:
            candidates.append(os.path.join(meipass, 'frontend', 'build'))
            candidates.append(os.path.join(meipass, 'frontend', 'dist'))
        exe_dir = os.path.dirname(sys.executable)
        candidates.append(os.path.join(exe_dir, 'frontend', 'build'))
        candidates.append(os.path.join(exe_dir, '_internal', 'frontend', 'build'))
    else:
        backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        candidates.append(os.path.abspath(os.path.join(backend_dir, '..', 'frontend', 'build')))
        candidates.append(os.path.abspath(os.path.join(os.getcwd(), 'frontend', 'build')))
    for build_dir in candidates:
        if build_dir and os.path.isfile(os.path.join(build_dir, 'index.html')):
            return build_dir
    return None

@system_bp.route('/')
def index():
    build_dir = _get_frontend_build_dir()
    if build_dir:
        return send_from_directory(build_dir, 'index.html')
    return render_template('index.html')

def _get_backend_static_dir():
    return str(get_backend_static_dir())


def _get_asset_search_dirs(asset_type):
    """Returns candidate asset directories, preferring the bundled production build."""
    candidates = []
    build_dir = _get_frontend_build_dir()
    if build_dir:
        candidates.append(os.path.join(build_dir, asset_type))
    candidates.append(str(get_resource_path('frontend', 'public', asset_type)))
    candidates.append(os.path.join(_get_backend_static_dir(), asset_type))
    return candidates


@system_bp.route('/static/<path:filename>')
def serve_frontend_static(filename):
    build_dir = _get_frontend_build_dir()
    if build_dir:
        build_static = os.path.join(build_dir, 'static')
        if os.path.isfile(os.path.join(build_static, filename)):
            return send_from_directory(build_static, filename)
    static_folder = current_app.static_folder or _get_backend_static_dir()
    if static_folder and os.path.isfile(os.path.join(static_folder, filename)):
        return send_from_directory(static_folder, filename)
    abort(404)

@system_bp.route('/manifest.json')
@system_bp.route('/favicon.ico')
@system_bp.route('/logo192.png')
@system_bp.route('/logo512.png')
def serve_root_assets():
    asset_name = request.path.lstrip('/')
    build_dir = _get_frontend_build_dir()
    if build_dir and os.path.isfile(os.path.join(build_dir, asset_name)):
        return send_from_directory(build_dir, asset_name)
    static_folder = current_app.static_folder or _get_backend_static_dir()
    if static_folder and os.path.isfile(os.path.join(static_folder, asset_name)):
        return send_from_directory(static_folder, asset_name)
    abort(404)

@system_bp.route('/assets/<path:filename>')
def serve_custom_assets(filename):
    candidates = []
    build_dir = _get_frontend_build_dir()
    if build_dir:
        candidates.append(os.path.join(build_dir, 'assets'))
    candidates.append(os.path.join(_get_backend_static_dir(), 'assets'))
    for assets_dir in candidates:
        if os.path.isfile(os.path.join(assets_dir, filename)):
            return send_from_directory(assets_dir, filename)
    abort(404)

@system_bp.route('/mascots/<path:filename>')
def serve_mascot_assets(filename):
    candidates = _get_asset_search_dirs('mascots')
    for mascots_dir in candidates:
        if os.path.isfile(os.path.join(mascots_dir, filename)):
            return send_from_directory(mascots_dir, filename)
    abort(404)

@system_bp.route('/wallpapers/<path:filename>')
def serve_wallpaper_assets(filename):
    candidates = _get_asset_search_dirs('wallpapers')
    for wallpapers_dir in candidates:
        if os.path.isfile(os.path.join(wallpapers_dir, filename)):
            return send_from_directory(wallpapers_dir, filename)
    abort(404)

@system_bp.route('/stats', methods=['GET'])
def get_stats():
    try:
        vm = psutil.virtual_memory()
        state_svc.sys_stats["cpu"] = round(psutil.cpu_percent(interval=None), 1)
        state_svc.sys_stats["cpu_cores"] = psutil.cpu_count(logical=True) or 1
        state_svc.sys_stats["ram"] = round(vm.percent, 1)
        state_svc.sys_stats["ram_used_gb"] = round((vm.total - vm.available) / (1024 ** 3), 1)
        state_svc.sys_stats["ram_total_gb"] = round(vm.total / (1024 ** 3), 1)
        state_svc.sys_stats["ram_available_gb"] = round(vm.available / (1024 ** 3), 1)
    except Exception as exc:
        print(f"Telemetry sampling notice: {exc}")
    try:
        import services.llm_service as llm_svc
        state_svc.sys_stats["loaded_llm_id"] = llm_svc.CURRENT_LOADED_MODEL_ID
    except Exception:
        state_svc.sys_stats["loaded_llm_id"] = None
    return jsonify(state_svc.sys_stats)

@system_bp.route('/content/<path:filename>')
def serve_content(filename):
    return send_from_directory(state_svc.OUTPUT_FOLDER, filename, as_attachment=True)

@system_bp.route('/stop', methods=['POST'])
def stop_generation():
    print("🛑 Received STOP signal")
    state_svc.stop_signal = True
    state_svc.is_processing = False 
    state_svc.gen_progress["active"] = False
    state_svc.sys_stats["progress"] = state_svc.gen_progress
    return jsonify({"status": "stopped"})

@system_bp.route('/system-info', methods=['GET'])
@system_bp.route('/api/system-info', methods=['GET'])
@system_bp.route('/system-profile', methods=['GET'])
@system_bp.route('/api/system-profile', methods=['GET'])
@system_bp.route('/api/system/profile', methods=['GET'])
@system_bp.route('/api/system/hardware', methods=['GET'])
@system_bp.route('/system/hardware', methods=['GET'])
def get_system_hardware_profile_route():
    """Returns the comprehensive hardware auto-detection profile."""
    profile = get_system_hardware_profile()
    return jsonify(profile)
