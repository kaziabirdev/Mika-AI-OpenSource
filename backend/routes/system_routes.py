import os
import re
import sys
import subprocess
import requests
import psutil
from flask import Blueprint, request, jsonify, render_template, send_from_directory, current_app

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
    candidates = []
    if getattr(sys, 'frozen', False):
        meipass = getattr(sys, '_MEIPASS', None)
        if meipass:
            candidates.append(os.path.join(meipass, 'frontend', 'build'))
        exe_dir = os.path.dirname(sys.executable)
        candidates.append(os.path.join(exe_dir, 'frontend', 'build'))
        candidates.append(os.path.join(exe_dir, '_internal', 'frontend', 'build'))
    backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    candidates.append(os.path.abspath(os.path.join(backend_dir, '..', 'frontend', 'build')))
    candidates.append(os.path.abspath(os.path.join(os.getcwd(), 'frontend', 'build')))
    for build_dir in candidates:
        if os.path.isfile(os.path.join(build_dir, 'index.html')):
            return build_dir
    return None

@system_bp.route('/')
def index():
    build_dir = _get_frontend_build_dir()
    if build_dir:
        return send_from_directory(build_dir, 'index.html')
    return render_template('index.html')

def _get_backend_static_dir():
    backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    return os.path.join(backend_dir, 'static')


def _get_asset_search_dirs(asset_type):
    """Returns candidate asset directories, preferring the production build."""
    candidates = []
    build_dir = _get_frontend_build_dir()
    if build_dir:
        candidates.append(os.path.join(build_dir, asset_type))
    backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    candidates.append(os.path.abspath(os.path.join(backend_dir, '..', 'frontend', 'public', asset_type)))
    candidates.append(os.path.join(_get_backend_static_dir(), asset_type))
    return candidates


@system_bp.route('/static/<path:filename>')
def serve_frontend_static(filename):
    build_dir = _get_frontend_build_dir()
    if build_dir:
        build_static = os.path.join(build_dir, 'static')
        if os.path.exists(os.path.join(build_static, filename)):
            return send_from_directory(build_static, filename)
    static_folder = current_app.static_folder or _get_backend_static_dir()
    return send_from_directory(static_folder, filename)

@system_bp.route('/manifest.json')
@system_bp.route('/favicon.ico')
@system_bp.route('/logo192.png')
@system_bp.route('/logo512.png')
def serve_root_assets():
    asset_name = request.path.lstrip('/')
    build_dir = _get_frontend_build_dir()
    if build_dir and os.path.exists(os.path.join(build_dir, asset_name)):
        return send_from_directory(build_dir, asset_name)
    static_folder = current_app.static_folder or _get_backend_static_dir()
    return send_from_directory(static_folder, asset_name)

@system_bp.route('/assets/<path:filename>')
def serve_custom_assets(filename):
    candidates = []
    build_dir = _get_frontend_build_dir()
    if build_dir:
        candidates.append(os.path.join(build_dir, 'assets'))
    candidates.append(os.path.join(_get_backend_static_dir(), 'assets'))
    for assets_dir in candidates:
        if os.path.exists(os.path.join(assets_dir, filename)):
            return send_from_directory(assets_dir, filename)
    return send_from_directory(candidates[0], filename)

@system_bp.route('/mascots/<path:filename>')
def serve_mascot_assets(filename):
    candidates = _get_asset_search_dirs('mascots')
    for mascots_dir in candidates:
        if os.path.exists(os.path.join(mascots_dir, filename)):
            return send_from_directory(mascots_dir, filename)
    return send_from_directory(candidates[0], filename)

@system_bp.route('/wallpapers/<path:filename>')
def serve_wallpaper_assets(filename):
    candidates = _get_asset_search_dirs('wallpapers')
    for wallpapers_dir in candidates:
        if os.path.exists(os.path.join(wallpapers_dir, filename)):
            return send_from_directory(wallpapers_dir, filename)
    return send_from_directory(candidates[0], filename)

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


def _resolve_github_repo():
    """Detect owner/repo from git remote origin, falling back to MIKA_GITHUB_REPO."""
    try:
        repo_root = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
        out = subprocess.check_output(
            ['git', 'remote', 'get-url', 'origin'],
            cwd=repo_root,
            stderr=subprocess.DEVNULL,
            timeout=2,
            text=True,
        ).strip()
        m = re.search(r'github\.com[:/]([^/]+/[^/]+?)(?:\.git)?$', out)
        if m:
            return m.group(1)
    except Exception:
        pass
    return MIKA_GITHUB_REPO


def _parse_semver(tag):
    """Parse a semantic version string like 'v1.2.3' into a (major, minor, patch) tuple."""
    cleaned = str(tag or '').strip().lstrip('vV')
    parts = re.findall(r'\d+', cleaned)
    nums = [int(p) for p in parts[:3]]
    while len(nums) < 3:
        nums.append(0)
    return tuple(nums)


@system_bp.route('/api/system/check-update', methods=['GET'])
def check_update_route():
    """Offline-safe GitHub Releases update checker."""
    if getattr(state_svc, 'offline_mode', False):
        return jsonify({
            "status": "offline",
            "current_version": MIKA_VERSION,
            "message": "Offline Mode is enabled. Switch to Online to check for updates."
        }), 200

    repo = _resolve_github_repo()
    url = f"https://api.github.com/repos/{repo}/releases/latest"
    headers = {
        "User-Agent": f"Mika-AI/{MIKA_VERSION}",
        "Accept": "application/vnd.github+json",
    }
    try:
        resp = requests.get(url, headers=headers, timeout=8)
        if resp.status_code == 404:
            print(f"ℹ️ Update check for {repo}: HTTP 404 (no published release yet).")
            return jsonify({
                "status": "up_to_date",
                "current_version": MIKA_VERSION,
                "latest_version": MIKA_VERSION,
                "message": f"You're on the latest version (v{MIKA_VERSION})."
            }), 200
        if resp.status_code == 403:
            print(f"⚠️ Update check for {repo}: HTTP 403 (API rate limit). Falling back to web redirect.")
            web_url = f"https://github.com/{repo}/releases/latest"
            web_resp = requests.head(web_url, allow_redirects=False, timeout=8, headers={"User-Agent": f"Mika-AI/{MIKA_VERSION}"})
            loc = web_resp.headers.get("Location", "")
            if "/releases/tag/" in loc:
                tag = loc.split("/releases/tag/")[-1].split("?")[0].strip().lstrip("vV")
                if _parse_semver(tag) > _parse_semver(MIKA_VERSION):
                    return jsonify({
                        "status": "update_available",
                        "current_version": MIKA_VERSION,
                        "latest_version": tag,
                        "release_url": loc,
                        "release_notes": ""
                    }), 200
            return jsonify({
                "status": "up_to_date",
                "current_version": MIKA_VERSION,
                "latest_version": MIKA_VERSION,
                "message": f"You're on the latest version (v{MIKA_VERSION})."
            }), 200
        resp.raise_for_status()
        data = resp.json()
        tag = str(data.get('tag_name') or MIKA_VERSION).lstrip('vV')
        if _parse_semver(tag) > _parse_semver(MIKA_VERSION):
            return jsonify({
                "status": "update_available",
                "current_version": MIKA_VERSION,
                "latest_version": tag,
                "release_url": data.get('html_url') or f"https://github.com/{repo}/releases/latest",
                "release_notes": data.get('body') or ""
            }), 200
        return jsonify({
            "status": "up_to_date",
            "current_version": MIKA_VERSION,
            "latest_version": tag or MIKA_VERSION,
            "message": f"You're on the latest version (v{MIKA_VERSION})."
        }), 200
    except Exception as exc:
        print(f"⚠️ Update check failed for {repo}: {type(exc).__name__}: {exc}")
        return jsonify({
            "status": "error",
            "current_version": MIKA_VERSION,
            "message": "Could not reach GitHub right now. Try again later."
        }), 200
