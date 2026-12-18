import threading
from flask import Blueprint, jsonify, request

from services.browser_agent_service import browser_agent_service, normalize_and_validate_url
from services.browser_service import browser_session
from services.cloud_client import is_auto_model, is_cloud_model, resolve_smart_auto_model
from services.llm_service import find_llm_model_path
from services.obscura_manager import (
    cancel_obscura_install,
    get_obscura_binary_path,
    get_obscura_status,
    install_obscura_async,
    pause_obscura_install,
    resume_obscura_install,
    uninstall_obscura,
)

browser_bp = Blueprint('browser_bp', __name__, url_prefix='/api/browser')


def _is_internet_enabled(data) -> bool:
    if not isinstance(data, dict):
        return True
    raw = data.get('internet_enabled') if 'internet_enabled' in data else data.get('internetEnabled')
    if raw is False:
        return False
    if isinstance(raw, str) and raw.strip().lower() in ('false', '0', 'no', 'off'):
        return False
    return True


_OFFLINE_ERROR = 'Offline Mode is active. Switch to Online in the header to use Live Browser.'


@browser_bp.route('/status', methods=['GET'])
def get_browser_status():
    obscura = get_obscura_status()
    session = browser_session.get_state()
    return jsonify({
        **obscura,
        **session,
        'obscura': obscura,
        'session': session,
    }), 200


@browser_bp.route('/install', methods=['POST'])
def post_browser_install():
    data = request.get_json(force=True, silent=True) or {}
    force_fresh = bool(data.get('force_fresh'))
    started = install_obscura_async(force_fresh=force_fresh)
    status = get_obscura_status()
    return jsonify({
        'started': started,
        'status': status,
    }), 202


@browser_bp.route('/install/pause', methods=['POST'])
def post_browser_install_pause():
    status = pause_obscura_install()
    return jsonify({
        'paused': status.get('state') == 'paused',
        'status': status,
    }), 200


@browser_bp.route('/install/resume', methods=['POST'])
def post_browser_install_resume():
    status = resume_obscura_install()
    return jsonify({
        'resumed': True,
        'status': status,
    }), 202


@browser_bp.route('/install/cancel', methods=['POST'])
def post_browser_install_cancel():
    status = cancel_obscura_install()
    return jsonify({
        'cancelled': True,
        'status': status,
    }), 200


@browser_bp.route('/install', methods=['DELETE'])
@browser_bp.route('/uninstall', methods=['POST'])
def delete_browser_install():
    status = uninstall_obscura(stop_session_fn=browser_session.stop)
    return jsonify({
        'uninstalled': True,
        'status': status,
    }), 200


@browser_bp.route('/navigate', methods=['POST'])
@browser_bp.route('/open', methods=['POST'])
def post_browser_navigate():
    data = request.get_json(force=True, silent=True) or {}
    if not _is_internet_enabled(data):
        return jsonify({'error': _OFFLINE_ERROR}), 403
    raw_url = str(data.get('url') or '').strip()
    try:
        url = normalize_and_validate_url(raw_url)
    except ValueError:
        return jsonify({
            'error': 'Invalid or blocked URL. Only public http(s):// URLs are allowed.',
        }), 400

    try:
        timeout = int(data.get('timeout') or 15)
    except (TypeError, ValueError):
        timeout = 15
    timeout = max(5, min(60, timeout))

    def _run():
        try:
            browser_session.open_and_extract(url, timeout=timeout)
        except Exception:
            pass

    threading.Thread(target=_run, daemon=True).start()
    return jsonify({
        'accepted': True,
        'url': url,
        'state': browser_session.get_state(),
    }), 202


@browser_bp.route('/agent/run', methods=['POST'])
def post_browser_agent_run():
    data = request.get_json(force=True, silent=True) or {}
    if not _is_internet_enabled(data):
        return jsonify({'error': _OFFLINE_ERROR}), 403
    goal = str(data.get('goal') or '').strip()
    if not goal:
        return jsonify({'error': 'Agent goal is required.'}), 400

    raw_start_url = str(data.get('start_url') or '').strip()
    start_url = ''
    if raw_start_url:
        try:
            start_url = normalize_and_validate_url(raw_start_url)
        except ValueError:
            return jsonify({
                'error': 'Invalid or blocked start URL. Only public http(s):// URLs are allowed.',
            }), 400

    binary_path = get_obscura_binary_path()
    obscura_info = get_obscura_status()
    if not binary_path:
        return jsonify({'error': 'Obscura is not installed. Install Obscura in Tools & Skills first.'}), 400
    if obscura_info.get('needs_reinstall'):
        return jsonify({'error': 'Installed Obscura build lacks rendering support. Upgrade to the full build first.'}), 400

    model = str(data.get('model') or '').strip()
    provider = str(data.get('provider') or '').strip()
    raw_is_cloud = data.get('is_cloud') if 'is_cloud' in data else data.get('isCloud')
    explicit_is_cloud = raw_is_cloud if isinstance(raw_is_cloud, bool) else None
    target_model = model or 'phi-4'

    if is_auto_model(target_model):
        picked = resolve_smart_auto_model(require_agent_capable=True)
        if not picked:
            return jsonify({
                'error': 'Auto (Smart) found no connected Cloud model or downloaded 7B+ local model for Browser Agent.',
            }), 400
    else:
        treat_as_cloud = is_cloud_model(target_model, provider=provider or None, is_cloud=explicit_is_cloud)
        if not treat_as_cloud and not find_llm_model_path(target_model):
            return jsonify({
                'error': f"Model '{target_model}' is not downloaded. Please download it or select a ready model.",
            }), 400

    if browser_agent_service.is_running():
        return jsonify({'error': 'Another browser agent task is already running.'}), 409

    try:
        max_steps = int(data.get('max_steps') or 10)
    except (TypeError, ValueError):
        max_steps = 10
    max_steps = max(1, min(15, max_steps))

    def _run_agent():
        try:
            browser_agent_service.run_task(
                goal=goal,
                start_url=start_url,
                model=model,
                max_steps=max_steps,
                provider=provider,
                is_cloud=explicit_is_cloud,
            )
        except Exception:
            pass

    threading.Thread(target=_run_agent, daemon=True).start()
    return jsonify({
        'accepted': True,
        'goal': goal,
        'start_url': start_url,
        'state': browser_session.get_state(),
    }), 202


@browser_bp.route('/agent/approve', methods=['POST'])
def post_browser_agent_approve():
    data = request.get_json(force=True, silent=True) or {}
    approved = bool(data.get('approved'))
    state = browser_session.resolve_approval(approved)
    return jsonify({
        'approved': approved,
        'state': state,
    }), 200


@browser_bp.route('/stop', methods=['POST'])
def post_browser_stop():
    state = browser_session.stop()
    return jsonify({
        'stopped': True,
        'state': state,
    }), 200


@browser_bp.route('/clear', methods=['POST'])
def post_browser_clear():
    state = browser_session.clear()
    return jsonify({
        'cleared': True,
        'state': state,
    }), 200
