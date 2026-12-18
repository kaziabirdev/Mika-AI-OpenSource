import asyncio
import importlib.util
import io
import logging
from flask import Blueprint, jsonify, request, send_file

logger = logging.getLogger(__name__)

tts_bp = Blueprint("tts", __name__)

OFFLINE_KOKORO_VOICES = [
    {"id": "kokoro:af_heart", "voice_id": "af_heart", "name": "Heart (US Female)", "lang": "en-US", "lang_code": "a", "language": "English (US)", "engine": "kokoro"},
    {"id": "kokoro:af_bella", "voice_id": "af_bella", "name": "Bella (US Female)", "lang": "en-US", "lang_code": "a", "language": "English (US)", "engine": "kokoro"},
    {"id": "kokoro:am_adam", "voice_id": "am_adam", "name": "Adam (US Male)", "lang": "en-US", "lang_code": "a", "language": "English (US)", "engine": "kokoro"},
    {"id": "kokoro:bf_emma", "voice_id": "bf_emma", "name": "Emma (UK Female)", "lang": "en-GB", "lang_code": "b", "language": "English (UK)", "engine": "kokoro"},
    {"id": "kokoro:bm_george", "voice_id": "bm_george", "name": "George (UK Male)", "lang": "en-GB", "lang_code": "b", "language": "English (UK)", "engine": "kokoro"},
    {"id": "kokoro:hf_alpha", "voice_id": "hf_alpha", "name": "Alpha (Hindi Female)", "lang": "hi-IN", "lang_code": "h", "language": "Hindi", "engine": "kokoro"},
    {"id": "kokoro:hm_omega", "voice_id": "hm_omega", "name": "Omega (Hindi Male)", "lang": "hi-IN", "lang_code": "h", "language": "Hindi", "engine": "kokoro"},
    {"id": "kokoro:ef_dora", "voice_id": "ef_dora", "name": "Dora (Spanish Female)", "lang": "es-ES", "lang_code": "e", "language": "Spanish", "engine": "kokoro"},
    {"id": "kokoro:em_alex", "voice_id": "em_alex", "name": "Alex (Spanish Male)", "lang": "es-ES", "lang_code": "e", "language": "Spanish", "engine": "kokoro"},
    {"id": "kokoro:ff_siwis", "voice_id": "ff_siwis", "name": "Siwis (French Female)", "lang": "fr-FR", "lang_code": "f", "language": "French", "engine": "kokoro"},
    {"id": "kokoro:if_sara", "voice_id": "if_sara", "name": "Sara (Italian Female)", "lang": "it-IT", "lang_code": "i", "language": "Italian", "engine": "kokoro"},
    {"id": "kokoro:im_nicola", "voice_id": "im_nicola", "name": "Nicola (Italian Male)", "lang": "it-IT", "lang_code": "i", "language": "Italian", "engine": "kokoro"},
    {"id": "kokoro:pf_dora", "voice_id": "pf_dora", "name": "Dora (Portuguese Female)", "lang": "pt-BR", "lang_code": "p", "language": "Portuguese", "engine": "kokoro"},
    {"id": "kokoro:pm_alex", "voice_id": "pm_alex", "name": "Alex (Portuguese Male)", "lang": "pt-BR", "lang_code": "p", "language": "Portuguese", "engine": "kokoro"},
    {"id": "kokoro:jf_alpha", "voice_id": "jf_alpha", "name": "Alpha (Japanese Female)", "lang": "ja-JP", "lang_code": "j", "language": "Japanese", "engine": "kokoro"},
    {"id": "kokoro:jm_kumo", "voice_id": "jm_kumo", "name": "Kumo (Japanese Male)", "lang": "ja-JP", "lang_code": "j", "language": "Japanese", "engine": "kokoro"},
    {"id": "kokoro:zf_xiaobei", "voice_id": "zf_xiaobei", "name": "Xiaobei (Chinese Female)", "lang": "zh-CN", "lang_code": "z", "language": "Chinese", "engine": "kokoro"},
    {"id": "kokoro:zm_yunjian", "voice_id": "zm_yunjian", "name": "Yunjian (Chinese Male)", "lang": "zh-CN", "lang_code": "z", "language": "Chinese", "engine": "kokoro"},
]

FALLBACK_EDGE_VOICES = [
    {"id": "edge:en-US-AriaNeural", "voice_id": "en-US-AriaNeural", "name": "Aria (US Female)", "language": "English", "locale": "en-US", "lang": "en-US", "gender": "Female", "engine": "edge"},
    {"id": "edge:en-US-GuyNeural", "voice_id": "en-US-GuyNeural", "name": "Guy (US Male)", "language": "English", "locale": "en-US", "lang": "en-US", "gender": "Male", "engine": "edge"},
    {"id": "edge:bn-BD-NabanitaNeural", "voice_id": "bn-BD-NabanitaNeural", "name": "Nabanita (Bangla Female)", "language": "Bangla", "locale": "bn-BD", "lang": "bn-BD", "gender": "Female", "engine": "edge"},
    {"id": "edge:bn-BD-PradeepNeural", "voice_id": "bn-BD-PradeepNeural", "name": "Pradeep (Bangla Male)", "language": "Bangla", "locale": "bn-BD", "lang": "bn-BD", "gender": "Male", "engine": "edge"},
    {"id": "edge:hi-IN-SwaraNeural", "voice_id": "hi-IN-SwaraNeural", "name": "Swara (Hindi Female)", "language": "Hindi", "locale": "hi-IN", "lang": "hi-IN", "gender": "Female", "engine": "edge"},
    {"id": "edge:ar-SA-ZariyahNeural", "voice_id": "ar-SA-ZariyahNeural", "name": "Zariyah (Arabic Female)", "language": "Arabic", "locale": "ar-SA", "lang": "ar-SA", "gender": "Female", "engine": "edge"},
    {"id": "edge:ur-PK-UzmaNeural", "voice_id": "ur-PK-UzmaNeural", "name": "Uzma (Urdu Female)", "language": "Urdu", "locale": "ur-PK", "lang": "ur-PK", "gender": "Female", "engine": "edge"},
    {"id": "edge:es-ES-ElviraNeural", "voice_id": "es-ES-ElviraNeural", "name": "Elvira (Spanish Female)", "language": "Spanish", "locale": "es-ES", "lang": "es-ES", "gender": "Female", "engine": "edge"},
    {"id": "edge:fr-FR-DeniseNeural", "voice_id": "fr-FR-DeniseNeural", "name": "Denise (French Female)", "language": "French", "locale": "fr-FR", "lang": "fr-FR", "gender": "Female", "engine": "edge"},
    {"id": "edge:ja-JP-NanamiNeural", "voice_id": "ja-JP-NanamiNeural", "name": "Nanami (Japanese Female)", "language": "Japanese", "locale": "ja-JP", "lang": "ja-JP", "gender": "Female", "engine": "edge"},
    {"id": "edge:ko-KR-SunHiNeural", "voice_id": "ko-KR-SunHiNeural", "name": "SunHi (Korean Female)", "language": "Korean", "locale": "ko-KR", "lang": "ko-KR", "gender": "Female", "engine": "edge"},
    {"id": "edge:de-DE-KatjaNeural", "voice_id": "de-DE-KatjaNeural", "name": "Katja (German Female)", "language": "German", "locale": "de-DE", "lang": "de-DE", "gender": "Female", "engine": "edge"},
]

_EDGE_VOICES_CACHE = None


def _is_kokoro_installed() -> bool:
    return bool(
        importlib.util.find_spec("kokoro") is not None
        or importlib.util.find_spec("kokoro_onnx") is not None
    )


def _is_edge_tts_available() -> bool:
    return importlib.util.find_spec("edge_tts") is not None


def _extract_language_name(friendly_name: str, locale: str) -> str:
    if friendly_name and " - " in friendly_name:
        tail = friendly_name.split(" - ", 1)[1]
        return tail.split(" (", 1)[0].strip()
    return locale.split("-")[0].upper() if locale else "Other"


def _get_online_edge_voices():
    global _EDGE_VOICES_CACHE
    if _EDGE_VOICES_CACHE is not None:
        return _EDGE_VOICES_CACHE
    if not _is_edge_tts_available():
        return FALLBACK_EDGE_VOICES
    try:
        import edge_tts

        async def _fetch():
            return await asyncio.wait_for(edge_tts.list_voices(), timeout=6.0)

        raw_list = asyncio.run(_fetch())
        normalized = []
        for item in raw_list or []:
            short = item.get("ShortName") or ""
            if not short:
                continue
            locale = item.get("Locale") or ""
            gender = item.get("Gender") or ""
            friendly = item.get("FriendlyName") or short
            lang_name = _extract_language_name(friendly, locale)
            display_name = short.replace("Neural", "").split("-")[-1]
            normalized.append({
                "id": f"edge:{short}",
                "voice_id": short,
                "name": f"{display_name} ({locale} {gender})".strip(),
                "language": lang_name,
                "locale": locale,
                "lang": locale,
                "gender": gender,
                "engine": "edge",
            })
        if normalized:
            _EDGE_VOICES_CACHE = normalized
            return _EDGE_VOICES_CACHE
    except Exception as e:
        logger.warning("edge_tts.list_voices() failed, using fallback: %s", e)
    return FALLBACK_EDGE_VOICES


@tts_bp.route("/api/tts/voices", methods=["GET"])
def get_tts_voices():
    kokoro_ready = _is_kokoro_installed()
    edge_ready = _is_edge_tts_available()
    online_list = _get_online_edge_voices()
    return jsonify({
        "offline_voices": [
            {**v, "installed": kokoro_ready} for v in OFFLINE_KOKORO_VOICES
        ],
        "online_voices": [
            {**v, "available": edge_ready} for v in online_list
        ],
        "kokoro_installed": kokoro_ready,
        "edge_tts_available": edge_ready,
    })


@tts_bp.route("/api/tts/speak", methods=["POST"])
def speak_tts():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Invalid JSON object payload."}), 400

    raw_text = data.get("text")
    if not isinstance(raw_text, str) or not raw_text.strip():
        return jsonify({"error": "No text provided for speech synthesis."}), 400
    text = raw_text.strip()
    if len(text) > 5000:
        return jsonify({"error": "Text exceeds the 5,000 character studio limit."}), 400

    raw_voice_val = data.get("voice")
    if raw_voice_val is not None and not isinstance(raw_voice_val, str):
        return jsonify({"error": "Invalid voice parameter: expected string."}), 400
    raw_voice = (raw_voice_val or "").strip()

    raw_rate = data.get("rate") if data.get("rate") is not None else data.get("speed")
    if raw_rate is None:
        rate = 1.0
    else:
        if isinstance(raw_rate, bool):
            return jsonify({"error": "Invalid rate parameter: expected number."}), 400
        try:
            rate = float(raw_rate)
        except (TypeError, ValueError):
            return jsonify({"error": "Invalid rate parameter: expected number."}), 400
        if not (rate == rate) or rate in (float("inf"), float("-inf")):
            return jsonify({"error": "Invalid rate parameter: must be finite."}), 400
        rate = max(0.5, min(2.0, rate))

    voice_id = raw_voice.split(":", 1)[-1] if ":" in raw_voice else raw_voice

    # 1. Kokoro-82M Offline Neural Voices
    if raw_voice.startswith("kokoro:") or (len(voice_id) > 2 and voice_id[1:3] in ("f_", "m_")):
        if not _is_kokoro_installed():
            return jsonify({
                "error": "Kokoro-82M offline voice engine is not installed. Install it in Settings > Advanced."
            }), 503
        try:
            import numpy as np
            import soundfile as sf
            from kokoro import KPipeline

            lang_code = voice_id[0] if voice_id else "a"
            pipeline = KPipeline(lang_code=lang_code)
            chunks = [audio for _, _, audio in pipeline(text, voice=voice_id, speed=rate)]
            if not chunks:
                return jsonify({"error": "Kokoro produced no audio."}), 500
            full_audio = np.concatenate(chunks)
            buf = io.BytesIO()
            sf.write(buf, full_audio, 24000, format="WAV")
            buf.seek(0)
            return send_file(
                buf,
                mimetype="audio/wav",
                as_attachment=False,
                download_name="mika-speech.wav",
            )
        except Exception as e:
            logger.warning("Kokoro TTS failed: %s", e)
            return jsonify({"error": f"Kokoro synthesis failed: {e}"}), 500

    # 2. Edge-TTS Online Neural Voices
    if raw_voice.startswith("edge:") or voice_id.endswith("Neural"):
        if not _is_edge_tts_available():
            return jsonify({
                "error": "edge-tts package is not available on the backend."
            }), 503
        try:
            import edge_tts

            pct = int(round((rate - 1.0) * 100))
            rate_str = f"{pct:+d}%"

            async def _synth():
                communicate = edge_tts.Communicate(text, voice_id, rate=rate_str)
                out = io.BytesIO()
                async for chunk in communicate.stream():
                    if chunk["type"] == "audio":
                        out.write(chunk["data"])
                out.seek(0)
                return out

            buf = asyncio.run(_synth())
            return send_file(
                buf,
                mimetype="audio/mpeg",
                as_attachment=False,
                download_name="mika-speech.mp3",
            )
        except Exception as e:
            logger.warning("Edge-TTS failed: %s", e)
            return jsonify({"error": f"Online neural voice failed: {e}"}), 503

    return jsonify({"error": f"Unsupported backend voice ID: {raw_voice}"}), 400
