from datetime import datetime, timezone
import json
import os
from flask import Blueprint, jsonify, request

from services.memory_service import memory_service
from services.llm.local_runtime import get_auto_unload_minutes, set_auto_unload_minutes

backup_bp = Blueprint("backup", __name__)

_DATA_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "data"))
_CHATS_BACKUP_PATH = os.path.join(_DATA_DIR, "backup_chats.json")
_INSTRUCTIONS_PATH = os.path.join(_DATA_DIR, "custom_instructions.json")


def _read_json(path, default):
    try:
        if os.path.exists(path):
            with open(path, "r", encoding="utf-8") as f:
                return json.load(f)
    except Exception:
        pass
    return default


def _write_json(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


@backup_bp.route("/api/backup/export", methods=["GET"])
def export_backup():
    chats = _read_json(_CHATS_BACKUP_PATH, [])
    if not isinstance(chats, list):
        chats = []
    memories = memory_service.list_memories(limit=500)
    instructions = _read_json(_INSTRUCTIONS_PATH, "")
    return jsonify({
        "schema_version": "mika_backup_v1",
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "chats": chats,
        "memories": memories,
        "custom_instructions": instructions,
        "memory_settings": {
            "auto_unload_minutes": get_auto_unload_minutes(),
        },
    })


@backup_bp.route("/api/backup/import", methods=["POST"])
def import_backup():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict) or payload.get("schema_version") != "mika_backup_v1":
        return jsonify({"error": "Invalid backup file: expected schema_version 'mika_backup_v1'."}), 400

    chats_in = payload.get("chats", [])
    memories_in = payload.get("memories", [])
    if not isinstance(chats_in, list) or not isinstance(memories_in, list):
        return jsonify({"error": "Malformed backup: 'chats' and 'memories' must be lists."}), 400

    # 1. Idempotent chat merge
    existing_chats = _read_json(_CHATS_BACKUP_PATH, [])
    if not isinstance(existing_chats, list):
        existing_chats = []
    existing_ids = {str(c.get("id")) for c in existing_chats if isinstance(c, dict) and c.get("id") is not None}

    imported_chats = 0
    skipped_chats = 0
    for c in chats_in:
        if not isinstance(c, dict) or c.get("id") is None:
            continue
        cid = str(c.get("id"))
        if cid in existing_ids:
            skipped_chats += 1
        else:
            existing_chats.append(c)
            existing_ids.add(cid)
            imported_chats += 1
    _write_json(_CHATS_BACKUP_PATH, existing_chats)

    # 2. Idempotent memory merge
    existing_memories = memory_service.list_memories(limit=500)
    existing_mem_texts = {
        (m.get("content") or "").strip().lower()
        for m in existing_memories
        if isinstance(m, dict)
    }
    imported_memories = 0
    for m in memories_in:
        if not isinstance(m, dict):
            continue
        content = (m.get("content") or "").strip()
        if not content or content.lower() in existing_mem_texts:
            continue
        try:
            memory_service.add_memory(
                content=content,
                category=m.get("category") or "general",
                source="backup_import",
            )
            existing_mem_texts.add(content.lower())
            imported_memories += 1
        except Exception:
            pass

    # 3. Custom instructions
    restored_instructions = False
    if "custom_instructions" in payload and payload["custom_instructions"] is not None:
        _write_json(_INSTRUCTIONS_PATH, payload["custom_instructions"])
        restored_instructions = True

    # 4. Memory settings
    mem_settings = payload.get("memory_settings")
    if isinstance(mem_settings, dict) and "auto_unload_minutes" in mem_settings:
        try:
            set_auto_unload_minutes(int(mem_settings["auto_unload_minutes"]))
        except Exception:
            pass

    return jsonify({
        "status": "ok",
        "imported_chats": imported_chats,
        "skipped_chats": skipped_chats,
        "imported_memories": imported_memories,
        "restored_instructions": restored_instructions,
    })
