"""
Mika AI - High-Speed Structured JSON Semantic Router
Unified Intent Classifier and Tool Router for Agentic Automation:
1. Multilingual Support: Full English and Bangla parsing.
2. Strict JSON Structured Output schema enforcement.
3. Multi-tier Engine Auto-Resolver:
   - Dedicated local router models: 'gemma-3-4b' (priority for Bangla/multilingual),
     'llama-3.2-1b' (priority for ultra-low-latency sub-second routing).
   - Fallback to active local LLM (e.g. Phi-4) or Cloud API.
   - Fast Semantic Heuristic Fallback engine (< 1ms execution, 100% offline).
"""

import os
import re
import json
import logging
from typing import Dict, Any, Optional, List
from urllib.parse import quote_plus

from config import LLM_SPECS, LLM_MODELS_DIR, BACKEND_DIR
from services.llm_service import is_llm_downloaded, find_llm_model_path, get_current_loaded_model_id

logger = logging.getLogger("mika.semantic_router")
logging.basicConfig(level=logging.INFO)

# Data visualization / chart / graph requests must never be routed to Stable Diffusion
DATA_VIZ_EXCLUSION_RE = re.compile(
    r'\b(?:pie\s+chart|bar\s+chart|line\s+chart|area\s+chart|percentage\s+chart|histogram|scatter(?:\s+plot)?|flow\s*chart|flowchart|diagram|data\s+visuali[sz]ation|graphs?|charts?|plots?)\b',
    re.IGNORECASE,
)

# Valid intent set
VALID_INTENTS = {
    "chat",
    "generate_image",
    "edit_image",
    "generate_video",
    "generate_music",
    "web_search"
}

ROUTER_SYSTEM_PROMPT = """You are Mika AI's High-Speed Semantic Router.
Your sole job is to classify the user's intent into EXACTLY ONE category and extract structured parameters.

Available Intents:
1. "generate_image": User asks to create, draw, paint, generate, or render a new picture, photo, artwork, or wallpaper.
2. "edit_image": User asks to modify, edit, restyle, or change an existing image or attachment.
3. "generate_video": User asks to generate a video, animation, motion clip, or animate an image.
4. "generate_music": User asks to generate music, a song, a beat, a melody, background audio, or a soundtrack.
5. "web_search": User asks for real-time information, today's news, current events, live stock prices, weather, sports scores, or facts beyond training cutoff date.
6. "chat": General conversation, reasoning, coding, math, tutorials, explanations, or creative writing without external tools.

Respond ONLY with a JSON object matching this schema:
{
  "intent": "chat" | "generate_image" | "edit_image" | "generate_video" | "generate_music" | "web_search",
  "confidence": 0.0 to 1.0,
  "reasoning": "Brief 1-line reason",
  "parameters": {
    "optimized_prompt": "Enriched and translated English prompt for media models, or empty string",
    "aspect_ratio": "16:9" | "9:16" | "1:1",
    "duration": 5,
    "requested_model": null,
    "target_url": "https://... or empty string",
    "search_query": "Specific search keywords or empty string"
  }
}

Important Rules:
- If prompt is in Bangla for image/video/music, translate and enrich it into detailed English inside parameters.optimized_prompt.
- Output strictly raw JSON. Do NOT wrap in markdown fences (no ```json). Do NOT add conversational prose.
"""

# Bangla site map for browser agent
BANGLA_SITE_MAP = {
    "উইকিপিডিয়া": "https://www.wikipedia.org",
    "উইকিপিডিয়া": "https://www.wikipedia.org",
    "গুগল": "https://www.google.com",
    "ইউটিউব": "https://www.youtube.com",
    "অ্যামাজন": "https://www.amazon.com",
    "ফেসবুক": "https://www.facebook.com",
    "টুইটার": "https://www.x.com",
    "রেডিট": "https://www.reddit.com",
    "গিটহাব": "https://www.github.com"
}

# Bangla to English visual concepts dictionary for media prompts
BANGLA_CONCEPT_MAP = {
    "বিড়াল": "cat",
    "বিড়াল": "cat",
    "কুকুর": "dog",
    "সূর্যাস্ত": "sunset",
    "সূর্যোদয়": "sunrise",
    "বাগান": "lush garden with vibrant flowers",
    "পাহাড়": "majestic mountain landscape",
    "পাহাড়": "majestic mountain landscape",
    "নদী": "serene flowing river",
    "শহর": "futuristic cityscape",
    "প্রকৃতি": "breathtaking nature landscape",
    "সমুদ্র": "ocean waves crashing on sandy beach",
    "চাঁদ": "luminous glowing full moon in starry night sky",
    "মহাকাশ": "deep space cosmos with nebulae",
    "বৃষ্টি": "rainy moody atmosphere",
    "রোবট": "futuristic cybernetic robot",
    "ফুল": "blooming flowers",
    "গাছ": "ancient mystical tree",
    "পাখি": "colorful exotic bird"
}


def resolve_router_engine() -> Dict[str, Any]:
    """
    Checks if a dedicated local router model is installed:
    1. 'gemma-4-e2b-router': Mandatory flagship offline router.
    2. 'gemma-3-4b': Priority for multilingual / Bangla precision.
    3. 'llama-3.2-1b': Priority for ultra-low latency sub-second routing.
    4. Fallback: High-Performance Fast Semantic Heuristic Engine (< 1ms).
    """
    if is_llm_downloaded('gemma-4-e2b-router'):
        path = find_llm_model_path('gemma-4-e2b-router')
        return {
            "engine": "local_llm",
            "model_id": "gemma-4-e2b-router",
            "model_name": "Gemma 4 E2B (Intent Router)",
            "model_path": path
        }

    if is_llm_downloaded('gemma-3-4b'):
        path = find_llm_model_path('gemma-3-4b')
        return {
            "engine": "local_llm",
            "model_id": "gemma-3-4b",
            "model_name": "Gemma 3 4B (Router)",
            "model_path": path
        }
    
    if is_llm_downloaded('llama-3.2-1b'):
        path = find_llm_model_path('llama-3.2-1b')
        return {
            "engine": "local_llm",
            "model_id": "llama-3.2-1b",
            "model_name": "Llama 3.2 1B (Router)",
            "model_path": path
        }

    return {
        "engine": "fast_heuristic",
        "model_id": "fast_heuristic_v1",
        "model_name": "Fast Semantic Heuristic Engine",
        "model_path": None
    }


def translate_bangla_prompt_to_english(prompt: str) -> str:
    """Translates common Bangla visual requests into rich English diffusion prompts."""
    translated_terms = []
    for bn_key, en_val in BANGLA_CONCEPT_MAP.items():
        if bn_key in prompt:
            translated_terms.append(en_val)
            
    if translated_terms:
        joined = ", ".join(translated_terms)
        return f"Ultra-realistic photograph of {joined}, cinematic lighting, highly detailed, 8k resolution"
        
    # Generic cleanup for Bangla prompt
    cleaned = re.sub(r'(?:আমাকে|একটি|একটা|ছবি|চিত্র|বানিয়ে|বানিয়ে|দাও|করো|তৈরি|আঁকো)\s*', '', prompt).strip()
    if cleaned:
        return f"High quality artwork of {cleaned}, detailed aesthetic, 8k resolution"
    return "Stunning high-quality artwork, vibrant colors, detailed composition, 8k resolution"


BANGLA_MUSIC_CONCEPT_MAP = {
    "শান্ত": "calm ambient",
    "আনন্দ": "joyful upbeat",
    "দুঃখ": "melancholic",
    "বৃষ্টি": "rainy lo-fi",
    "রাত": "nighttime",
    "ঘুম": "sleep ambient",
    "নাচ": "dance",
    "পপ": "pop",
    "রক": "rock",
    "লোকগীতি": "folk",
    "ক্লাসিক্যাল": "classical",
    "সুর": "melody",
    "গান": "song",
    "মিউজিক": "music",
    "সঙ্গীত": "music",
    "বিট": "beat",
}


def translate_bangla_music_prompt_to_english(prompt: str) -> str:
    """Builds a clean English MusicGen prompt from a Bangla music request."""
    terms = [en for bn, en in BANGLA_MUSIC_CONCEPT_MAP.items() if bn in prompt]
    if terms:
        joined = ", ".join(dict.fromkeys(terms))
        return f"Instrumental {joined} track, rich production, high quality audio"
    return "Instrumental music track, rich production, high quality audio"


def extract_aspect_ratio_from_prompt(prompt: str) -> str:
    """Extracts aspect ratio from user text or defaults to appropriate ratio."""
    p_lower = prompt.lower()
    if any(k in p_lower for k in ["16:9", "widescreen", "landscape", "wallpaper", "desktop", "ওয়াইডস্ক্রিন", "ওয়ালপেপার"]):
        return "16:9"
    if any(k in p_lower for k in ["9:16", "portrait", "story", "reel", "shorts", "vertical", "লম্বা", "পোর্ট্রেট"]):
        return "9:16"
    return "1:1"


def extract_target_url(prompt: str) -> str:
    """Extracts domain or URL from prompt, checking Bangla site map and English domains."""
    # 1. Direct URL match
    url_m = re.search(r'https?://[^\s]+', prompt)
    if url_m:
        return url_m.group(0)
        
    # 2. Domain regex match (e.g. wikipedia.org, google.com)
    dom_m = re.search(r'\b([a-zA-Z0-9-]+\.(?:com|org|net|io|edu|gov|co|ai))\b', prompt, re.IGNORECASE)
    if dom_m:
        return f"https://www.{dom_m.group(1).lower()}"
        
    # 3. Bangla site map
    for bn_name, site_url in BANGLA_SITE_MAP.items():
        if bn_name in prompt:
            return site_url
            
    # 4. English site names
    lower = prompt.lower()
    if "wikipedia" in lower:
        return "https://www.wikipedia.org"
    if "google" in lower:
        return "https://www.google.com"
    if "youtube" in lower:
        return "https://www.youtube.com"
    if "amazon" in lower:
        return "https://www.amazon.com"
    if "github" in lower:
        return "https://www.github.com"
        
    return ""


def extract_search_query(prompt: str) -> str:
    """Extracts the underlying search term or topic from a prompt."""
    p = prompt.strip()
    
    # 1. Clean Bangla site and navigation prefixes
    cleaned_bn = re.sub(
        r'^(?:উইকিপিডিয়া|উইকিপিডিয়া|গুগল|ইউটিউব|অ্যামাজন|ফেসবুক|টুইটার|রেডিট|গিটহাব)(?:তে|এ|য়|য়)?\s*(?:গিয়ে|গিয়ে|ঢুকে)?\s*',
        '',
        p
    ).strip()

    # Match "... সম্পর্কে সার্চ করো" / "... বিষয়ে খোঁজ"
    m_bn = re.search(r'^(.*?)\s*(?:সম্পর্কে|বিষয়ে|নিয়ে|নিয়ে)\s*(?:সার্চ|খোঁজ|খোজ)', cleaned_bn)
    if m_bn:
        term = m_bn.group(1).strip()
        if term:
            return term

    # 2. English pattern: "search for X", "look up X"
    m_en = re.search(r'(?:search\s+(?:for|about|on)?|look\s+up|find)\s+([^\n\r]+)', p, re.IGNORECASE)
    if m_en:
        q = m_en.group(1).strip()
        q = re.sub(r'\b(?:on|in|at)\s+(?:wikipedia|google|youtube|amazon|the\s+web)\b.*$', '', q, flags=re.IGNORECASE).strip()
        if q:
            return q
            
    # Clean fallback: strip common command words
    cleaned = re.sub(r'^(?:search|look up|google|find|সার্চ করো|খুঁজে বের করো)\s*', '', cleaned_bn, flags=re.IGNORECASE).strip()
    return cleaned[:100]


def fast_heuristic_classifier(
    prompt: str,
    attachments: list = None,
    web_search_allowed: bool = True,
    mode: str = 'chat',
    **kwargs
) -> Dict[str, Any]:
    """
    Sub-millisecond High-Precision Semantic Heuristic Classifier.
    Used when dedicated router LLMs are not present or as instantaneous validation.
    """
    p = (prompt or "").strip()
    p_lower = p.lower()
    has_attachment = bool(attachments and len(attachments) > 0)
    
    # Explicit workspace mode overrides
    if mode == 'research':
        s_query = extract_search_query(p) or p
        return {
            "intent": "web_search",
            "confidence": 1.0,
            "reasoning": "Explicit deep research mode active in workspace",
            "parameters": {
                "optimized_prompt": "",
                "aspect_ratio": "16:9",
                "duration": 5,
                "requested_model": None,
                "target_url": "",
                "search_query": s_query
            }
        }
    
    # 1. Exclusions for informational/conversational questions about the AI's internal tools
    is_informational_meta = bool(re.search(
        r'^(?:how\s+(?:does|do|can)\s+(?:mika|the\s+ai|you|image\s+generation)\b|explain\s+code\b|কীভাবে\s+কাজ\s+করে)',
        p_lower
    ))

    # 2. Image Editing vs Video Generation vs Image Generation
    # Check for Edit Image
    is_edit_en = bool(re.search(r'\b(?:edit|change|modify|remove|replace|restyle|transform|add\s+to\s+this)\b', p_lower))
    is_edit_bn = any(w in p for w in ["এডিট", "পরিবর্তন", "বদল", "মুছে", "যোগ করো"])
    is_edit_verb = is_edit_en or is_edit_bn
    
    if has_attachment and is_edit_verb:
        return {
            "intent": "edit_image",
            "confidence": 0.95,
            "reasoning": "User provided an image attachment and requested edits or style transformation",
            "parameters": {
                "optimized_prompt": translate_bangla_prompt_to_english(p) if any(ord(c) > 127 for c in p) else p,
                "aspect_ratio": extract_aspect_ratio_from_prompt(p),
                "duration": 5,
                "requested_model": None,
                "target_url": "",
                "search_query": ""
            }
        }

    is_create_en = any(w in p_lower for w in ["generate", "create", "make", "render", "compose", "write", "play", "produce"])
    is_create_bn = any(w in p for w in ["বানাও", "তৈরি", "বানিয়ে", "বানিয়ে", "আঁকো", "দাও", "বাজাও", "লিখো"])
    is_create_verb = is_create_en or is_create_bn

    # Check for Generate Music / Audio
    is_music_en = bool(re.search(
        r'\b(?:music|song|melody|beat|soundtrack|tune|instrumental|jingle|bgm|lo-?fi|rap|compose|play\s+(?:me\s+)?(?:some\s+)?music)\b',
        p_lower
    ))
    is_music_bn = any(w in p for w in ["গান", "মিউজিক", "সুর", "বিট", "সঙ্গীত", "গীত", "মেলোডি"])
    is_music_keyword = is_music_en or is_music_bn

    if not is_informational_meta and is_music_keyword and (is_create_verb or mode == 'music'):
        music_dur = 10
        m_music_sec = re.search(r'(\d+)\s*(?:second|sec|s|সেকেন্ড)', p_lower)
        if m_music_sec:
            try:
                music_dur = max(5, min(30, int(m_music_sec.group(1))))
            except Exception:
                music_dur = 10

        return {
            "intent": "generate_music",
            "confidence": 0.95,
            "reasoning": "User requested generating music, a song, or an audio track",
            "parameters": {
                "optimized_prompt": (
                    translate_bangla_music_prompt_to_english(p)
                    if any(ord(c) > 127 for c in p)
                    else p
                ),
                "aspect_ratio": "1:1",
                "duration": music_dur,
                "requested_model": None,
                "target_url": "",
                "search_query": ""
            }
        }

    # Check for Generate Video
    is_video_en = bool(re.search(r'\b(?:video|animation|animate|motion\s+clip)\b', p_lower))
    is_video_bn = any(w in p for w in ["ভিডিও", "এনিমেশন", "চলচ্চিত্র"])
    is_video_keyword = is_video_en or is_video_bn

    if not is_informational_meta and is_video_keyword and (has_attachment or is_create_verb):
        dur = 5
        m_sec = re.search(r'(\d+)\s*(?:second|sec|s|সেকেন্ড)', p_lower)
        if m_sec:
            try:
                dur = max(2, min(10, int(m_sec.group(1))))
            except Exception:
                dur = 5

        return {
            "intent": "generate_video",
            "confidence": 0.95,
            "reasoning": "User requested generating or animating a video clip",
            "parameters": {
                "optimized_prompt": translate_bangla_prompt_to_english(p) if any(ord(c) > 127 for c in p) else p,
                "aspect_ratio": extract_aspect_ratio_from_prompt(p),
                "duration": dur,
                "requested_model": None,
                "target_url": "",
                "search_query": ""
            }
        }

    # Check for Generate Image (Separate English and Bangla matching for perfect Unicode compatibility)
    is_data_viz = bool(DATA_VIZ_EXCLUSION_RE.search(p_lower))
    is_image_en = bool(re.search(r'\b(?:image|picture|photo|photograph|drawing|painting|artwork|illustration|wallpaper|portrait)\b', p_lower))
    is_image_bn = any(w in p for w in ["ছবি", "চিত্র", "ওয়ালপেপার", "আঁকা", "পেইন্টিং"])
    is_image_keyword = is_image_en or is_image_bn
    
    is_generate_en = bool(re.search(r'\b(?:generate|draw|paint|create|render|make\s+me|show\s+me|design)\b', p_lower))
    is_generate_bn = any(w in p for w in ["বানাও", "বানিয়ে", "বানিয়ে", "তৈরি", "আঁকো", "দাও", "একটি", "একটা"])
    is_generate_verb = is_generate_en or is_generate_bn
    
    if not is_informational_meta and not is_data_viz and is_image_keyword and is_generate_verb:
        opt_prompt = translate_bangla_prompt_to_english(p) if any(ord(c) > 127 for c in p) else p
        return {
            "intent": "generate_image",
            "confidence": 0.95,
            "reasoning": "User explicitly asked to generate a visual image or artwork",
            "parameters": {
                "optimized_prompt": opt_prompt,
                "aspect_ratio": extract_aspect_ratio_from_prompt(p),
                "duration": 5,
                "requested_model": None,
                "target_url": "",
                "search_query": ""
            }
        }

    # 4. Web Search Intent Detection (Real-Time Information)
    is_realtime_en = bool(re.search(r'\b(?:today|current|latest|recent|news|headlines|weather|stock\s+price|price\s+of|score|who\s+won|score\s+of|live|breaking\s+news)\b', p_lower))
    is_realtime_bn = any(w in p for w in ["আজকের", "বর্তমান", "এখনকার", "খবর", "সংবাদ", "আবহাওয়া", "আবহাওয়া", "দাম", "দর", "তাজা খবর", "হেডলাইন", "সংবাদপত্র", "আন্তর্জাতিক সংবাদ"])
    is_realtime_query = is_realtime_en or is_realtime_bn
    
    if not is_informational_meta and is_realtime_query:
        s_query = extract_search_query(p)
        return {
            "intent": "web_search",
            "confidence": 0.92,
            "reasoning": "User prompt requests real-time, current events, or live web data",
            "parameters": {
                "optimized_prompt": "",
                "aspect_ratio": "16:9",
                "duration": 5,
                "requested_model": None,
                "target_url": "",
                "search_query": s_query
            }
        }

    # 5. Default: Pure Conversational Chat
    return {
        "intent": "chat",
        "confidence": 0.98,
        "reasoning": "General knowledge, coding, or conversational chat requiring no external tools",
        "parameters": {
            "optimized_prompt": "",
            "aspect_ratio": "16:9",
            "duration": 5,
            "requested_model": None,
            "target_url": "",
            "search_query": ""
        }
    }


def validate_and_normalize_decision(data: Any, fallback_prompt: str, attachments: list = None) -> Dict[str, Any]:
    """
    Validates the parsed dictionary against the required strict JSON schema.
    Applies defensive fallback defaults if keys or formats are invalid.
    """
    heuristic = fast_heuristic_classifier(fallback_prompt, attachments)
    
    if not isinstance(data, dict):
        return heuristic
        
    intent = str(data.get("intent", "")).strip().lower()
    if intent not in VALID_INTENTS:
        intent = heuristic["intent"]
        
    confidence = data.get("confidence")
    try:
        confidence = float(confidence)
        confidence = max(0.0, min(1.0, confidence))
    except (ValueError, TypeError):
        confidence = heuristic.get("confidence", 0.9)
        
    reasoning = str(data.get("reasoning", "")).strip() or heuristic.get("reasoning", "Semantic routing evaluated")
    
    params = data.get("parameters")
    if not isinstance(params, dict):
        params = heuristic.get("parameters", {})
        
    # Ensure parameter fields
    opt_prompt = str(params.get("optimized_prompt", "")).strip()
    if not opt_prompt and intent in ("generate_image", "edit_image", "generate_video", "generate_music"):
        opt_prompt = heuristic.get("parameters", {}).get("optimized_prompt", fallback_prompt)
        
    aspect_ratio = str(params.get("aspect_ratio", "")).strip()
    if aspect_ratio not in ("16:9", "9:16", "1:1"):
        aspect_ratio = heuristic.get("parameters", {}).get("aspect_ratio", "1:1" if intent == "generate_image" else "16:9")
        
    try:
        duration = int(params.get("duration", 5))
        if intent == "generate_music":
            duration = max(5, min(30, duration))
        else:
            duration = max(2, min(15, duration))
    except (ValueError, TypeError):
        duration = 10 if intent == "generate_music" else 5
        
    target_url = str(params.get("target_url", "")).strip()
    if not target_url and intent == "browser_agent":
        target_url = heuristic.get("parameters", {}).get("target_url", "https://www.google.com")
        
    search_query = str(params.get("search_query", "")).strip()
    if not search_query and intent in ("web_search", "browser_agent"):
        search_query = heuristic.get("parameters", {}).get("search_query", fallback_prompt)
        
    # Strict safeguard: never send data visualization / graph / chart requests to Stable Diffusion
    if intent in ("generate_image", "edit_image") and DATA_VIZ_EXCLUSION_RE.search(fallback_prompt or ""):
        intent = "chat"
        reasoning = "Data visualization/chart request routed to chat/sandbox instead of image generation"

    return {
        "intent": intent,
        "confidence": confidence,
        "reasoning": reasoning,
        "parameters": {
            "optimized_prompt": opt_prompt,
            "aspect_ratio": aspect_ratio,
            "duration": duration,
            "requested_model": params.get("requested_model"),
            "target_url": target_url,
            "search_query": search_query
        }
    }


def classify_user_intent(
    prompt: Optional[str] = None,
    conversation_history: Optional[List[Dict[str, str]]] = None,
    attachments: Optional[List[Any]] = None,
    api_keys: Optional[Dict[str, str]] = None,
    preferred_model: Optional[str] = None,
    user_prompt: Optional[str] = None,
    history: Optional[List[Dict[str, str]]] = None,
    web_search_allowed: bool = True,
    mode: Optional[str] = 'chat',
    **kwargs
) -> Dict[str, Any]:
    """
    Unified Orchestrator for Semantic Intent Classification & Tool Routing.
    1. Resolves router engine (Gemma 3 4B -> Llama 3.2 1B -> Active LLM -> Fast Heuristic).
    2. Executes inference with strict JSON structured outputs (response_format={'type': 'json_object'}).
    3. Normalizes and validates output strictly against schema.
    """
    clean_prompt = (prompt or user_prompt or "").strip()
    effective_history = conversation_history or history or []
    effective_mode = mode or 'chat'

    if not clean_prompt:
        return {
            "intent": "chat",
            "confidence": 1.0,
            "reasoning": "Empty prompt defaulted to chat",
            "parameters": {
                "optimized_prompt": "",
                "aspect_ratio": "16:9",
                "duration": 5,
                "requested_model": None,
                "target_url": "",
                "search_query": ""
            }
        }

    engine_info = resolve_router_engine()
    engine_type = engine_info.get("engine")
    model_id = engine_info.get("model_id")

    # If engine is local_llm, attempt fast llama_cpp JSON inference
    if engine_type == "local_llm":
        model_path = engine_info.get("model_path")
        try:
            from services.llm_service import get_or_load_llm
            active_llm, load_err = get_or_load_llm(model_id)
            if active_llm is not None:
                messages = [
                    {"role": "system", "content": ROUTER_SYSTEM_PROMPT},
                    {"role": "user", "content": f"User Prompt: \"{clean_prompt}\"\nAttachments: {len(attachments or [])} items\nMode: {effective_mode}"}
                ]
                
                # Execute sub-second JSON structured inference
                res = active_llm.create_chat_completion(
                    messages=messages,
                    temperature=0.0,
                    max_tokens=200,
                    response_format={"type": "json_object"},
                    stream=False
                )
                
                raw_json = res.get("choices", [{}])[0].get("message", {}).get("content", "").strip()
                parsed = json.loads(raw_json)
                decision = validate_and_normalize_decision(parsed, clean_prompt, attachments)
                decision["router_model_used"] = model_id
                logger.info(f"⚡ Semantic Router ({model_id}): Intent '{decision['intent']}' (conf: {decision['confidence']}) - {decision['reasoning']}")
                return decision
        except Exception as e:
            logger.warning(f"Notice: Local router inference for '{model_id}' failed ({e}). Falling back to fast heuristic.")

    # High-Performance Fast Semantic Heuristic Engine (< 1ms fallback)
    decision = fast_heuristic_classifier(
        prompt=clean_prompt,
        attachments=attachments,
        web_search_allowed=web_search_allowed,
        mode=effective_mode
    )
    decision["router_model_used"] = "fast_heuristic_v1"
    logger.info(f"⚡ Semantic Router (fast_heuristic): Intent '{decision['intent']}' (conf: {decision['confidence']}) - {decision['reasoning']}")
    return decision
