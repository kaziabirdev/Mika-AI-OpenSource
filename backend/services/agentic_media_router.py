import os
import sys
import re
import logging

if sys.stdout and hasattr(sys.stdout, 'reconfigure'):
    try:
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    except Exception:
        pass
if sys.stderr and hasattr(sys.stderr, 'reconfigure'):
    try:
        sys.stderr.reconfigure(encoding='utf-8', errors='replace')
    except Exception:
        pass
from config import (
    MODEL_REGISTRY,
    VIDEO_MODELS_REGISTRY,
    VIDEO_MODEL_ALIASES,
    MUSIC_MODELS_REGISTRY,
)
import services.image_service as image_svc
import services.state_service as state_svc
from services.hardware_service import (
    evaluate_model_compatibility,
    get_system_hardware_profile,
)
from routes.image_routes import execute_image_generation
from routes.video_routes import execute_video_generation
from routes.music_routes import execute_music_generation

logger = logging.getLogger(__name__)

# Informational patterns to exclude (questions about media rather than generation commands)
INFORMATIONAL_PREFIXES = [
    r'^(?:how\s+(?:do|can|to|would)\s+(?:i|we|you)\s+)',
    r'^(?:what\s+(?:is|are|was|were)\s+)',
    r'^(?:explain\s+)',
    r'^(?:describe\s+how\s+)',
    r'^(?:tell\s+me\s+about\s+)',
    r'^(?:write\s+(?:a\s+)?(?:code|script|python|program)\s+)',
    r'^(?:who\s+(?:created|painted|made|invented)\s+)',
    r'^(?:why\s+(?:is|are|does|do)\s+)',
    r'^(?:where\s+(?:can|do|is)\s+)',
    r'^(?:can\s+you\s+(?:explain|tell\s+me|show\s+code)\s+)',
]

# Video generation action indicators
VIDEO_ACTION_PATTERNS = [
    r'\b(?:generate|create|make|produce|render|animate)\s+(?:me\s+)?(?:an?\s+)?(?:video|clip|animation|footage|motion)\b',
    r'\b(?:animate|make\s+a\s+video\s+of|video\s+of)\b',
    r'\b(?:text[\s-]to[\s-]video|image[\s-]to[\s-]video)\b',
]

# Music generation action indicators
MUSIC_ACTION_PATTERNS = [
    r'\b(?:generate|create|make|compose|produce|write|play)\s+(?:me\s+)?(?:some\s+)?(?:music|a\s+song|an?\s+(?:instrumental|beat|melody|soundtrack|tune))\b',
    r'\b(?:music|song|beat|melody|soundtrack|bgm)\s+(?:generation|track|clip)\b',
    r'\b(?:text[\s-]to[\s-]music|lo-?fi\s+(?:beat|track|music))\b',
]

# Image generation action indicators
IMAGE_ACTION_PATTERNS = [
    r'\b(?:generate|create|draw|paint|render|make|produce|illustrate|sketch|design)\s+(?:me\s+)?(?:an?\s+)?(?:image|picture|photo|photograph|art|artwork|painting|drawing|illustration|sketch|portrait|wallpaper|avatar|graphic)\b',
    r'\b(?:draw|paint|illustrate|sketch)\s+(?:me\s+)?(?:an?\s+)?(?:picture|image|scene|landscape|portrait|character)?\b',
    r'\b(?:picture|image|photo)\s+of\b',
    r'\b(?:text[\s-]to[\s-]image)\b',
]

def extract_aspect_ratio(text: str) -> str:
    """Extracts aspect ratio from text, supporting both ratio formats and keywords."""
    m = re.search(r'\b(16:9|9:16|1:1|4:3|3:4|21:9|3:2|2:3)\b', text, re.IGNORECASE)
    if m:
        return m.group(1)
        
    lower = text.lower()
    if re.search(r'\b(?:widescreen|wide|landscape|horizontal|desktop|banner|youtube)\b', lower):
        return '16:9'
    if re.search(r'\b(?:portrait|vertical|tall|story|stories|reel|reels|tiktok|shorts|phone)\b', lower):
        return '9:16'
    if re.search(r'\b(?:square|avatar|profile(?:\s*pic(?:ture)?)?|instagram\s*post)\b', lower):
        return '1:1'
    return '1:1'

def extract_duration(text: str, model_id: str = 'ltx-video') -> str:
    """Extracts video duration from text and aligns with model capabilities."""
    m = re.search(r'\b(\d+)\s*(?:seconds?|secs?|s)\b', text, re.IGNORECASE)
    raw_seconds = int(m.group(1)) if m else 4

    if model_id == 'cogvideox-2b':
        return "6s"
    if model_id == 'stable-video-diffusion':
        return "2s" if raw_seconds <= 2 else "4s"
    if model_id in ('fal-ltx-video', 'replicate-video'):
        return f"{max(2, min(5, raw_seconds))}s"
    # ltx-video at the default 720p allows 2s-4s
    if raw_seconds <= 2:
        return "2s"
    if raw_seconds == 3:
        return "3s"
    return "4s"


def extract_music_duration(text: str) -> int:
    """Extracts a MusicGen duration in seconds (5-30, default 10)."""
    m = re.search(r'\b(\d+)\s*(?:seconds?|secs?|s)\b', text, re.IGNORECASE)
    raw = int(m.group(1)) if m else 10
    return max(5, min(30, raw))

def extract_model_preference(text: str, media_type: str = 'image'):
    """Identifies if the user specified a particular media model."""
    lower = text.lower()
    if media_type == 'image':
        if re.search(r'\b(?:flux|flux\.?2|schnell|dev)\b', lower):
            return 'flux-2'
        if re.search(r'\b(?:sdxl|sd\s*xl|stable\s*diffusion\s*xl)\b', lower):
            return 'sdxl'
        if re.search(r'\b(?:realvis|realvisxl|photorealistic|realism)\b', lower):
            return 'realvisxl'
        if re.search(r'\b(?:sd[\s-]?turbo|turbo)\b', lower):
            return 'sd-turbo'
        if re.search(r'\b(?:sd[\s-]?1[\s.-]?5|stable\s*diffusion(?:\s*1\.5)?)\b', lower):
            return 'sd-1-5'
    elif media_type == 'music':
        if re.search(r'\b(?:stereo)\b', lower):
            return 'musicgen-stereo-medium'
        if re.search(r'\b(?:musicgen[\s-]?medium|medium|large)\b', lower):
            return 'musicgen-medium'
        if re.search(r'\b(?:musicgen[\s-]?small|small)\b', lower):
            return 'musicgen-small'
        if re.search(r'\b(?:fal|fal\.ai)\b', lower):
            return 'fal-music'
        if re.search(r'\b(?:replicate)\b', lower):
            return 'replicate-musicgen'
    else:
        if re.search(r'\b(?:fal|fal\.ai)\b', lower):
            return 'fal-ltx-video'
        if re.search(r'\b(?:replicate)\b', lower):
            return 'replicate-video'
        if re.search(r'\b(?:ltx|ltx[\s-]?video)\b', lower):
            return 'ltx-video'
        if re.search(r'\b(?:cogvideo|cogvideox)\b', lower):
            return 'cogvideox-2b'
        if re.search(r'\b(?:svd|stable\s*video\s*diffusion)\b', lower):
            return 'stable-video-diffusion'
    return None

def auto_select_best_media_model(media_type: str, requested_model: str = None):
    """
    Selects the requested model if valid, or auto-selects the highest-quality
    available/downloaded model from the registry.
    """
    if media_type == 'image':
        all_models = MODEL_REGISTRY + image_svc.get_custom_models()
        if requested_model:
            target = next((m for m in all_models if m["id"] == requested_model), None)
            if target:
                return target["id"], target["name"]
        
        # Priority order of quality for local image models
        downloaded = [m for m in all_models if image_svc.is_model_downloaded(m)]
        priority_order = ['flux-2', 'sdxl', 'realvisxl', 'sd-1-5', 'sd-turbo']
        for p_id in priority_order:
            match = next((m for m in downloaded if m["id"] == p_id), None)
            if match:
                return match["id"], match["name"]
                
        # If currently active model is in memory, use it
        active_id = image_svc.get_active_model_id()
        if active_id:
            active_m = next((m for m in all_models if m["id"] == active_id), None)
            if active_m:
                return active_m["id"], active_m["name"]
                
        fallback = next((m for m in all_models if m["id"] == 'sd-1-5'), all_models[0] if all_models else None)
        return (fallback["id"] if fallback else 'sd-1-5'), (fallback["name"] if fallback else 'Stable Diffusion v1.5')

    if media_type == 'music':
        if requested_model:
            target = next((m for m in MUSIC_MODELS_REGISTRY if m["id"] == requested_model), None)
            if target:
                return target["id"], target["name"]

        hw = get_system_hardware_profile()
        for candidate_id in ('musicgen-small', 'musicgen-medium', 'musicgen-stereo-medium'):
            candidate = next((m for m in MUSIC_MODELS_REGISTRY if m["id"] == candidate_id), None)
            if candidate and evaluate_model_compatibility(candidate, hw).get('compatible'):
                return candidate["id"], candidate["name"]

        for candidate_id in ('replicate-musicgen', 'fal-music'):
            candidate = next((m for m in MUSIC_MODELS_REGISTRY if m["id"] == candidate_id), None)
            if candidate:
                return candidate["id"], candidate["name"]

        default_m = MUSIC_MODELS_REGISTRY[0] if MUSIC_MODELS_REGISTRY else None
        return (default_m["id"] if default_m else 'musicgen-small'), (default_m["name"] if default_m else 'MusicGen Small')

    # Video
    if requested_model:
        canonical = VIDEO_MODEL_ALIASES.get(requested_model, requested_model)
        target = next((m for m in VIDEO_MODELS_REGISTRY if m["id"] == canonical), None)
        if target:
            return target["id"], target["name"]

    preferred = ['ltx-video', 'fal-ltx-video', 'stable-video-diffusion', 'cogvideox-2b', 'replicate-video']
    for p_id in preferred:
        match = next((m for m in VIDEO_MODELS_REGISTRY if m["id"] == p_id), None)
        if match:
            return match["id"], match["name"]

    default_v = VIDEO_MODELS_REGISTRY[0] if VIDEO_MODELS_REGISTRY else None
    return (default_v["id"] if default_v else 'ltx-video'), (default_v["name"] if default_v else 'LTX-Video')

def clean_and_optimize_prompt(prompt: str, media_type: str = 'image') -> str:
    """
    Strips conversational commands and parameter tokens from the user input
    to create a clean, natural prompt for the diffusion models.
    """
    cleaned = prompt.strip()
    
    # 1. Strip duration and model mentions anywhere in the string
    cleaned = re.sub(r'\b(?:for\s+)?\d+\s*(?:seconds?|secs?|s)\b', '', cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r'\b(?:using|with)\s+(?:the\s+)?(?:model\s+)?(?:flux[\w.-]*|sdxl|realvis[\w.-]*|sd-?1\.?5|ltx[\w.-]*|wan[\w.-]*|hunyuan[\w.-]*|mochi[\w.-]*|cogvideo[\w.-]*|hailuo[\w.-]*)\b', '', cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r'\b(?:in\s+)?(?:16:9|9:16|1:1|4:3|3:4|21:9|3:2)\s*(?:aspect\s*ratio|ratio)?\b', '', cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r'\b(?:in\s+)?(?:widescreen|landscape|portrait|square|vertical|horizontal)\s*(?:mode|format|ratio)?\b', '', cleaned, flags=re.IGNORECASE)

    # 2. Strip conversational command preamble
    prefix_patterns = [
        r'^(?:please\s+)?(?:can\s+you\s+)?(?:could\s+you\s+)?(?:i\s+want\s+(?:you\s+to\s+)?(?:to\s+)?)?(?:generate|create|make|produce|render|paint|draw|illustrate|sketch|animate|compose|write|play)\s+(?:me\s+)?(?:some\s+)?(?:an?|the\s+)?(?:image|picture|photo|photograph|video|clip|animation|illustration|artwork|painting|drawing|music|song|beat|melody|soundtrack|tune|instrumental)?\s*(?:of\s+|about\s+|for\s+)?',
        r'^(?:can\s+you\s+)?(?:draw|paint|illustrate|sketch|animate)\s+(?:me\s+)?(?:an?\s+)?',
        r'^(?:show\s+me\s+)(?:an?\s+)?(?:image|picture|photo|video|clip)?\s*(?:of\s+)?',
        r'^(?:give\s+me\s+)(?:an?\s+)?(?:image|picture|photo|video|clip)?\s*(?:of\s+)?',
    ]
    for p in prefix_patterns:
        cleaned = re.sub(p, '', cleaned, flags=re.IGNORECASE).strip()
    
    # 3. Clean leading 'of ', 'a ', or whitespace and trailing punctuation
    cleaned = re.sub(r'^(?:of\s+)', '', cleaned, flags=re.IGNORECASE).strip()
    cleaned = re.sub(r'\s+', ' ', cleaned).strip()
    cleaned = cleaned.rstrip('.?!,; ')
    
    if len(cleaned) < 3:
        cleaned = prompt.strip()
        
    return cleaned

def detect_media_intent(prompt: str):
    """
    Evaluates whether the user message is an actionable media generation request.
    Returns a parameter dict if intent is detected, or None for regular chat/text.
    """
    if not prompt or not isinstance(prompt, str):
        return None
        
    p_lower = prompt.strip().lower()
    
    # Check informational exclusions first
    for pattern in INFORMATIONAL_PREFIXES:
        if re.search(pattern, p_lower):
            return None
            
    # Never route data-visualization / chart / graph / diagram requests to Stable Diffusion
    if re.search(
        r'\b(?:pie\s+chart|bar\s+chart|line\s+chart|area\s+chart|percentage\s+chart|histogram|scatter(?:\s+plot)?|flow\s*chart|flowchart|diagram|data\s+visuali[sz]ation|graphs?|charts?|plots?)\b',
        p_lower,
    ):
        return None

    is_music = False
    for pattern in MUSIC_ACTION_PATTERNS:
        if re.search(pattern, p_lower):
            is_music = True
            break

    is_video = False
    if not is_music:
        for pattern in VIDEO_ACTION_PATTERNS:
            if re.search(pattern, p_lower):
                is_video = True
                break

    is_image = False
    if not is_music and not is_video:
        for pattern in IMAGE_ACTION_PATTERNS:
            if re.search(pattern, p_lower):
                is_image = True
                break

    if not is_music and not is_video and not is_image:
        return None

    if is_music:
        media_type = 'music'
    elif is_video:
        media_type = 'video'
    else:
        media_type = 'image'

    aspect_ratio = extract_aspect_ratio(prompt)
    if is_video and aspect_ratio == '1:1' and '1:1' not in p_lower and 'square' not in p_lower:
        aspect_ratio = '16:9'

    requested_model = extract_model_preference(prompt, media_type)
    selected_model_id, selected_model_name = auto_select_best_media_model(media_type, requested_model)
    if is_music:
        duration = extract_music_duration(prompt)
    elif is_video:
        duration = extract_duration(prompt, selected_model_id)
    else:
        duration = None
    optimized_prompt = clean_and_optimize_prompt(prompt, media_type)
    
    return {
        "media_type": media_type,
        "optimized_prompt": optimized_prompt,
        "aspect_ratio": aspect_ratio,
        "duration": duration,
        "requested_model": requested_model,
        "selected_model_id": selected_model_id,
        "selected_model_name": selected_model_name,
        "raw_prompt": prompt
    }

def execute_agentic_media(intent_payload: dict):
    """
    Routes the extracted media intent payload to the appropriate internal generator.
    Returns a unified dict describing the result.
    """
    media_type = intent_payload.get('media_type', 'image')
    prompt = intent_payload.get('optimized_prompt', '')
    ratio = intent_payload.get('aspect_ratio', '1:1')
    model_id = intent_payload.get('selected_model_id')
    model_name = intent_payload.get('selected_model_name')
    duration = intent_payload.get('duration', '4s')
    
    if media_type == 'image':
        is_turbo = any(t in str(model_id).lower() for t in ['turbo', 'schnell', 'flash', 'lightning'])
        steps = 4 if is_turbo else 20
        gen_data = {
            "prompt": prompt,
            "ratio": ratio,
            "model_id": model_id,
            "custom_steps": steps
        }
        if intent_payload.get('source_image_path'):
            gen_data['image'] = intent_payload.get('source_image_path')
        elif intent_payload.get('image'):
            gen_data['image'] = intent_payload.get('image')
        elif intent_payload.get('init_image'):
            gen_data['image'] = intent_payload.get('init_image')
            
        if intent_payload.get('strength'):
            gen_data['strength'] = intent_payload.get('strength')

        res, status_code = execute_image_generation(gen_data)
        if status_code == 200 and res.get('image'):
            return {
                "success": True,
                "media_type": "image",
                "media_url": res.get('image'),
                "prompt": prompt,
                "model": model_name or res.get('model_name', 'Mika Image AI'),
                "model_id": model_id,
                "ratio": ratio,
                "duration": None
            }
        else:
            return {
                "success": False,
                "media_type": "image",
                "error": res.get('error', 'Image generation failed'),
                "prompt": prompt,
                "model": model_name
            }
    elif media_type == 'music':
        try:
            duration_sec = int(float(str(duration).replace('s', '') or 10))
        except (TypeError, ValueError):
            duration_sec = 10
        duration_sec = max(5, min(30, duration_sec))

        gen_data = {
            "prompt": prompt,
            "model_id": model_id,
            "duration_sec": duration_sec,
        }
        if intent_payload.get('api_keys'):
            gen_data['api_keys'] = intent_payload.get('api_keys')

        res, status_code = execute_music_generation(gen_data)
        if status_code == 200 and res.get('audio'):
            return {
                "success": True,
                "media_type": "music",
                "media_url": res.get('audio'),
                "prompt": prompt,
                "model": model_name or res.get('model_name', 'MusicGen'),
                "model_id": model_id,
                "ratio": None,
                "duration": duration_sec
            }
        return {
            "success": False,
            "media_type": "music",
            "error": res.get('error', 'Music generation failed'),
            "prompt": prompt,
            "model": model_name
        }
    else:
        # Video
        gen_data = {
            "prompt": prompt,
            "ratio": ratio,
            "video_model": model_id,
            "duration": duration,
            "custom_steps": 20
        }
        if intent_payload.get('source_image_path') or intent_payload.get('image') or intent_payload.get('first_frame'):
            gen_data['image'] = intent_payload.get('source_image_path') or intent_payload.get('image') or intent_payload.get('first_frame')
        if intent_payload.get('last_frame_path') or intent_payload.get('last_frame'):
            gen_data['last_frame'] = intent_payload.get('last_frame_path') or intent_payload.get('last_frame')

        res, status_code = execute_video_generation(gen_data)
        if status_code == 200 and res.get('video'):
            return {
                "success": True,
                "media_type": "video",
                "media_url": res.get('video'),
                "prompt": prompt,
                "model": model_name or res.get('model', 'Mika Video AI'),
                "model_id": model_id,
                "ratio": ratio,
                "duration": duration
            }
        else:
            return {
                "success": False,
                "media_type": "video",
                "error": res.get('error', 'Video generation failed'),
                "prompt": prompt,
                "model": model_name
            }
