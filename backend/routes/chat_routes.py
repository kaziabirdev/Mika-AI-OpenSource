import os
import sys
import json
import base64
import datetime
from io import BytesIO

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

from flask import Blueprint, request, jsonify, Response, stream_with_context
from PyPDF2 import PdfReader
import time
import queue
import threading

from config import LLM_SPECS
from services.cloud_client import (
    is_auto_model,
    is_cloud_model,
    resolve_smart_auto_model,
    supports_toggleable_thinking,
    is_openai_reasoning_model,
)
from services.local_tools_service import (
    evaluate_math_expressions,
    fetch_urls_context,
    get_system_context,
)
import services.state_service as state_svc
from services.llm_service import (
    find_llm_model_path,
    get_or_load_llm,
    stream_cloud_provider_chat,
    extract_text_from_file_storage,
    fetch_web_search_snippets,
    fetch_web_search_snippets_and_sources,
    format_web_search_context,
    build_web_search_grounding_instruction,
    construct_grounded_messages,
    detect_realtime_intent,
    should_search_web,
    stream_deep_research,
    llm_inference_lock,
    ReasoningTagNormalizer,
)
from services.semantic_router import (
    classify_user_intent,
    resolve_router_engine
)
from services.intent_router_service import (
    execute_routed_tool,
    get_tool_labels,
    parse_slash_command,
    route_user_intent,
)
from services.capability_registry import build_capability_system_prompt
from services.tool_card_builder import build_tool_card_payload
from services.memory_service import memory_service
from services.agentic_media_router import (
    detect_media_intent,
    execute_agentic_media,
    auto_select_best_media_model,
    extract_model_preference,
    extract_duration
)

chat_bp = Blueprint('chat_bp', __name__)

@chat_bp.route('/research', methods=['POST'])
@chat_bp.route('/api/research', methods=['POST'])
def research_endpoint():
    state_svc.is_processing = True
    state_svc.stop_signal = False
    try:
        data = request.json or {}
        user_input = data.get('query') or data.get('message') or data.get('prompt') or ''
        history = data.get('history', [])
        model_id = data.get('modelId') or data.get('model')
        user_api_keys = data.get('api_keys') or data.get('apiKeys') or {}
        user_api_key = data.get('apiKey') or data.get('api_key') or ''
        
        try:
            temp_raw = data.get('temperature')
            temperature = max(0.0, min(2.0, float(temp_raw))) if temp_raw is not None else 0.7
        except (ValueError, TypeError):
            temperature = 0.7
        custom_instructions = data.get('system_prompt') or data.get('custom_instructions') or ''
        user_context = data.get('user_context') or data.get('mika_user_context') or ''
        response_style = data.get('response_style') or data.get('mika_response_style') or ''
        
        memory_blocks = []
        if user_context and str(user_context).strip():
            memory_blocks.append(f"[What Mika Knows About The User (AI Memory)]:\n{str(user_context).strip()}")
        if response_style and str(response_style).strip():
            memory_blocks.append(f"[How Mika Should Respond (Response Style)]:\n{str(response_style).strip()}")
        if custom_instructions and str(custom_instructions).strip():
            memory_blocks.append(f"[User Custom Instructions]:\n{str(custom_instructions).strip()}")
        if active_skill and isinstance(active_skill, dict) and str(active_skill.get('instructions') or '').strip():
            skill_name = str(active_skill.get('name') or 'Active Skill').strip()
            skill_inst = str(active_skill.get('instructions')).strip()
            memory_blocks.append(f"[Active Skill: {skill_name}]:\n{skill_inst}")

        if isinstance(enabled_tools, dict):
            if enabled_tools.get('system_info'):
                try:
                    sys_ctx = get_system_context()
                    if sys_ctx:
                        memory_blocks.append(sys_ctx)
                except Exception:
                    pass
            if enabled_tools.get('calculator') and user_input.strip():
                try:
                    math_ctx = evaluate_math_expressions(user_input)
                    if math_ctx:
                        memory_blocks.append(math_ctx)
                except Exception:
                    pass
            if enabled_tools.get('url_reader') and user_input.strip():
                try:
                    url_ctx = fetch_urls_context(user_input)
                    if url_ctx:
                        memory_blocks.append(url_ctx)
                except Exception:
                    pass
        effective_research_instructions = "\n\n".join(memory_blocks) if memory_blocks else ''
        
        if not user_input.strip():
            state_svc.is_processing = False
            return jsonify({"error": "Empty query provided for research"}), 400

        if not state_svc.is_safe_prompt(user_input):
            state_svc.is_processing = False
            return Response("Safety violation.", mimetype='text/plain')

        return Response(stream_with_context(stream_deep_research(
            user_input, 
            history, 
            model_id=model_id,
            api_keys_dict=user_api_keys,
            single_api_key=user_api_key,
            temperature=temperature,
            custom_instructions=effective_research_instructions
        )), mimetype='text/plain')
    except Exception as e:
        state_svc.is_processing = False
        print(f"❌ Error in /research endpoint: {e}")
        return jsonify({"error": f"Research error: {str(e)}"}), 500

@chat_bp.route('/chat', methods=['POST'])
@chat_bp.route('/api/chat', methods=['POST'])
@chat_bp.route('/generate', methods=['POST'])
@chat_bp.route('/api/generate', methods=['POST'])
def chat():
    state_svc.is_processing = True
    state_svc.stop_signal = False
    
    try:
        extracted_text = ""
        uploaded_file = None
        file_data = None
        media_attachments = []
        is_multipart = bool(request.content_type and 'multipart/form-data' in request.content_type.lower())
        
        if is_multipart:
            form = request.form
            user_input = form.get('message') or form.get('prompt') or ''
            mode = form.get('mode', 'file')
            
            history_raw = form.get('history', '[]')
            try:
                history = json.loads(history_raw) if isinstance(history_raw, str) else history_raw
            except Exception:
                history = []
                
            selected_model = (form.get('modelId') or form.get('model') or form.get('model_id') or 'phi-4').strip()
            cloud_provider_hint = (form.get('provider') or form.get('providerKey') or form.get('cloud_provider') or '').strip().lower() or None
            
            api_keys_raw = form.get('api_keys') or form.get('apiKeys') or '{}'
            try:
                user_api_keys = json.loads(api_keys_raw) if isinstance(api_keys_raw, str) else api_keys_raw
            except Exception:
                user_api_keys = {}
                
            user_api_key = form.get('apiKey') or form.get('api_key') or ''
            custom_instructions = form.get('system_prompt') or form.get('custom_instructions') or ''
            user_context = form.get('user_context') or form.get('mika_user_context') or ''
            response_style = form.get('response_style') or form.get('mika_response_style') or ''
            try:
                temp_raw = form.get('temperature')
                temperature = max(0.0, min(2.0, float(temp_raw))) if temp_raw is not None else 0.7
            except (ValueError, TypeError):
                temperature = 0.7
            raw_internet = form.get('internet_enabled') if 'internet_enabled' in form else form.get('internetEnabled')
            internet_enabled = True if raw_internet is None else (str(raw_internet).strip().lower() not in ('false', '0', 'no', 'off'))
            is_web_search_allowed = bool(internet_enabled) and (
                str(form.get('isWebSearchAllowed') or form.get('is_web_search_allowed') or form.get('useWebSearch') or form.get('use_web_search') or '').lower() in ('true', '1')
                or mode == 'research'
            )
            think_mode = str(form.get('think_mode') or form.get('thinkMode') or '').lower() in ('true', '1')
            try:
                active_skill_raw = form.get('active_skill')
                active_skill = json.loads(active_skill_raw) if isinstance(active_skill_raw, str) and active_skill_raw else None
            except Exception:
                active_skill = None
            try:
                enabled_tools_raw = form.get('enabled_tools')
                enabled_tools = json.loads(enabled_tools_raw) if isinstance(enabled_tools_raw, str) and enabled_tools_raw else {}
            except Exception:
                enabled_tools = {}
            source_chat_id = str(form.get('chatId') or form.get('chat_id') or '').strip()
            is_temporary_chat = str(form.get('is_temporary') or form.get('isTemporary') or '').strip().lower() in ('true', '1', 'yes')
            
            uploaded_file = request.files.get('file')
            if uploaded_file and uploaded_file.filename:
                extracted_text, extract_err = extract_text_from_file_storage(uploaded_file)
                if extract_err:
                    state_svc.is_processing = False
                    return jsonify({"error": extract_err}), 400
        else:
            data = request.get_json(force=True, silent=True) or {}
            user_input = data.get('message') or data.get('prompt') or ''
            mode = data.get('mode', 'chat')
            history = data.get('history', [])
            file_data = data.get('file', None)
            selected_model = (data.get('modelId') or data.get('model') or data.get('model_id') or 'phi-4').strip()
            cloud_provider_hint = (data.get('provider') or data.get('providerKey') or data.get('cloud_provider') or '').strip().lower() or None
            user_api_keys = data.get('api_keys') or data.get('apiKeys') or {}
            user_api_key = data.get('apiKey') or data.get('api_key') or ''
            custom_instructions = data.get('system_prompt') or data.get('custom_instructions') or ''
            user_context = data.get('user_context') or data.get('mika_user_context') or ''
            response_style = data.get('response_style') or data.get('mika_response_style') or ''
            try:
                temp_raw = data.get('temperature')
                temperature = max(0.0, min(2.0, float(temp_raw))) if temp_raw is not None else 0.7
            except (ValueError, TypeError):
                temperature = 0.7
            raw_internet = data.get('internet_enabled') if 'internet_enabled' in data else data.get('internetEnabled')
            if raw_internet is None:
                internet_enabled = True
            elif isinstance(raw_internet, bool):
                internet_enabled = raw_internet
            else:
                internet_enabled = str(raw_internet).strip().lower() not in ('false', '0', 'no', 'off')
            is_web_search_allowed = bool(internet_enabled) and bool(
                data.get('isWebSearchAllowed') or data.get('is_web_search_allowed') or data.get('useWebSearch') or data.get('use_web_search') or mode == 'research'
            )
            think_mode = bool(data.get('think_mode') or data.get('thinkMode'))
            active_skill = data.get('active_skill') if isinstance(data.get('active_skill'), dict) else None
            enabled_tools = data.get('enabled_tools') if isinstance(data.get('enabled_tools'), dict) else {}
            source_chat_id = str(data.get('chatId') or data.get('chat_id') or '').strip()
            is_temporary_chat = bool(data.get('is_temporary') or data.get('isTemporary'))
            
            media_attachments = data.get('media_attachments') if isinstance(data.get('media_attachments'), list) else []
            inline_image_data = data.get('image') if isinstance(data.get('image'), str) and data.get('image', '').startswith('data:image') else None
            if inline_image_data and not media_attachments:
                media_attachments = [{"type": "image", "data": inline_image_data}]

            if file_data and isinstance(file_data, str):
                try:
                    if file_data.startswith('data:image/'):
                        if not any(m.get('data') == file_data for m in media_attachments):
                            media_attachments.append({"type": "image", "data": file_data})
                    elif 'application/pdf' in file_data or file_data.startswith('data:application/pdf'):
                        header, encoded = file_data.split(",", 1)
                        pdf_bytes = base64.b64decode(encoded)
                        pdf_reader = PdfReader(BytesIO(pdf_bytes))
                        extracted_text = "\n\n".join([page.extract_text() for page in pdf_reader.pages if page.extract_text()])
                    elif file_data.startswith('data:'):
                        header, encoded = file_data.split(",", 1)
                        extracted_text = base64.b64decode(encoded).decode('utf-8', errors='replace')
                except Exception as e:
                    print(f"⚠️ Warning decoding base64 file_data: {e}")

        # Seamlessly inject extracted document text into prompt context
        if extracted_text:
            combined_user_prompt = f"Here is the content of the attached document: \n\n{extracted_text}\n\nUser Question: {user_input if user_input.strip() else 'Please summarize and explain the key findings of this document.'}"
        else:
            combined_user_prompt = user_input

        if not state_svc.is_safe_prompt(user_input):
            state_svc.is_processing = False
            return Response("Safety violation.", mimetype='text/plain')

        # =====================================================================
        # Main-Model-First Agentic Orchestration
        # Skip blind pre-model keyword / tiny-router hijacking (gemma-4-e2b-router).
        # Let the active main model think inside <think>...</think> using the
        # dynamically verified capability list unless the user explicitly forced
        # a tool via @ Studio Menu, / slash command, or dedicated media mode.
        # =====================================================================
        forced_tool = str(data.get('forced_tool') or '').strip() or None
        if user_input.strip():
            parsed_slash_tool, stripped_prompt = parse_slash_command(user_input)
            if parsed_slash_tool:
                if not forced_tool:
                    forced_tool = parsed_slash_tool
                if stripped_prompt:
                    user_input = stripped_prompt

        attachments = []
        if file_data and isinstance(file_data, str):
            attachments.append({"type": "image" if ('image' in file_data or file_data.startswith('data:image')) else "file", "data": file_data})
        elif uploaded_file and uploaded_file.filename:
            attachments.append({"type": "file", "filename": uploaded_file.filename})

        router_intent = 'chat'
        router_params = {}
        # Respect explicit dedicated media modes (image/video/music UI modes only)
        if mode in ('image', 'video', 'music') and user_input.strip() and not extracted_text:
            router_intent = {
                'image': 'generate_image',
                'video': 'generate_video',
                'music': 'generate_music',
            }[mode]

        # Never route chart/graph/data-visualization requests to Stable Diffusion image generation
        if router_intent in ('generate_image', 'edit_image') and user_input.strip():
            _viz_exclusion_re = re.compile(
                r'\b(?:pie\s+chart|bar\s+chart|line\s+chart|area\s+chart|percentage\s+chart|histogram|scatter(?:\s+plot)?|flow\s*chart|flowchart|diagram|data\s+visuali[sz]ation|graphs?|charts?|plots?)\b',
                re.IGNORECASE,
            )
            if _viz_exclusion_re.search(user_input):
                print(f"📊 Overriding media intent '{router_intent}' -> 'chat' for chart/graph request")
                router_intent = 'chat'
                router_params = {}

        # 1. Media Generation & Image Editing Intents
        if router_intent in ('generate_image', 'edit_image', 'generate_video', 'generate_music'):
            if router_intent == 'generate_music':
                m_type = 'music'
            elif router_intent == 'generate_video':
                m_type = 'video'
            else:
                m_type = 'image'
            aspect_ratio = router_params.get('aspect_ratio') or ('16:9' if m_type == 'video' else '1:1')
            optimized_prompt = router_params.get('optimized_prompt') or user_input.strip()

            pref_model = extract_model_preference(user_input, m_type)
            sel_model_id, sel_model_name = auto_select_best_media_model(m_type, pref_model)
            duration = router_params.get('duration')
            if m_type == 'video':
                if duration is None:
                    duration = extract_duration(user_input, sel_model_id)
                elif isinstance(duration, (int, float)):
                    duration = f"{max(2, min(10, int(duration)))}s"
                elif isinstance(duration, str) and duration.isdigit():
                    duration = f"{max(2, min(10, int(duration)))}s"
            elif m_type == 'music':
                duration = max(5, min(30, int(duration))) if duration else 10

            media_payload = {
                "media_type": m_type,
                "optimized_prompt": optimized_prompt,
                "aspect_ratio": aspect_ratio,
                "duration": duration,
                "requested_model": pref_model,
                "selected_model_id": sel_model_id,
                "selected_model_name": sel_model_name,
                "raw_prompt": user_input,
                "api_keys": user_api_keys,
                "source_image_path": router_params.get('source_image_path') or (file_data if router_intent == 'edit_image' else None),
                "last_frame_path": router_params.get('last_frame_path')
            }

            print(f"🎨 Agentic Media Routing: {router_intent.upper()} via {sel_model_name} ({sel_model_id}) | Ratio: {aspect_ratio}")
            print(f"   Optimized Prompt: '{optimized_prompt}'")

            def stream_agentic_media():
                try:
                    # Emit SSE event indicating media generation status
                    status_data = {
                        "action": "generating_media",
                        "type": m_type,
                        "model": sel_model_name,
                        "prompt": optimized_prompt
                    }
                    yield f"event: agent_status\ndata: {json.dumps(status_data)}\n\n<!--MIKA_AGENT_STATUS:GENERATING_{m_type.upper()}:{sel_model_name}-->\n"
                    
                    # Execute media generation internally
                    result = execute_agentic_media(media_payload)
                    
                    if result.get('success'):
                        # Emit media result SSE event
                        yield f"event: media_result\ndata: {json.dumps(result)}\n\n<!--MIKA_MEDIA_RESULT:{json.dumps(result)}-->\n"
                        yield f"Here is the {m_type} you requested:\n\n"
                    else:
                        err_text = result.get('error', 'Generation failed')
                        yield f"I attempted to generate that {m_type} with {sel_model_name}, but encountered an error: {err_text}"
                except Exception as gen_err:
                    print(f"❌ Error in stream_agentic_media: {gen_err}")
                    yield f"I encountered an error generating the {m_type}: {str(gen_err)}"
                finally:
                    try:
                        if not is_temporary_chat and user_input.strip():
                            memory_service.extract_and_store_memories_async(
                                user_message=user_input,
                                active_model_id=selected_model,
                                provider=cloud_provider_hint,
                                api_keys=user_api_keys,
                                single_api_key=user_api_key,
                                source_chat_id=source_chat_id,
                            )
                    except Exception:
                        pass
                    state_svc.is_processing = False

            return Response(stream_with_context(stream_agentic_media()), mimetype='text/plain')

        effective_enabled_tools = dict(enabled_tools) if isinstance(enabled_tools, dict) else {}
        if not internet_enabled:
            for net_key in ('web_search', 'live_browser', 'browser_agent', 'url_reader'):
                effective_enabled_tools[net_key] = False

        # Explicit @desktop (DeskDive Cross-Platform Desktop Control)
        if mode == 'chat' and forced_tool == 'desktop_control':
            def stream_desktop_control():
                try:
                    from services.deskdive_manager import deskdive_client, get_deskdive_binary_path
                    exe = get_deskdive_binary_path()
                    if not exe:
                        yield (
                            "<!--MIKA_STREAM_START-->\n"
                            "DeskDive is not installed yet. Click **Install Binary** in the `@desktop` tool status "
                            "or run `POST /api/desktop/install` to set up cross-platform Desktop Control."
                        )
                        return

                    # Check Vision/multimodal capability via auto-updating capability engine
                    from services.llm.capabilities import resolve_model_capabilities
                    is_vision_model = bool(resolve_model_capabilities(selected_model).get('vision', False))
                    if not is_vision_model:
                        yield (
                            "<!--MIKA_STREAM_START-->\n"
                            f"**Desktop Control (`@desktop`) requires a Vision-capable model**, but `{selected_model}` is text-only.\n\n"
                            "Please switch to a Vision-capable model (e.g., Gemini, OpenAI GPT-4o/4.1, Claude, or a local VLM) and try again."
                        )
                        return

                    yield "<!--MIKA_STREAM_START-->\n<!--MIKA_STATUS:Observing desktop...-->\n"
                    deskdive_client.start(exe)
                    if state_svc.stop_signal:
                        deskdive_client.stop_session()
                        yield "Desktop Control stopped."
                        return
                    obs = deskdive_client.call_tool('desktop_observe', {})
                    if obs.get('error'):
                        yield f"DeskDive reported an error while observing the desktop: {obs['error']}"
                        return
                    yield (
                        "DeskDive desktop observation completed safely.\n\n"
                        "Ready to proceed with your task under DeskDive's local confirmation gate."
                    )
                except Exception as desk_err:
                    yield f"Desktop Control encountered an issue: {desk_err}"
                finally:
                    state_svc.is_processing = False

            return Response(stream_with_context(stream_desktop_control()), mimetype='text/plain')

        # Explicit @ Studio Tool / / slash command execution ONLY (no tiny-router hijacking)
        intent_decision = {'tool': 'none', 'args': {}, 'reason': 'Main-model-first direct chat'}
        if mode == 'chat' and forced_tool and not extracted_text:
            intent_decision = route_user_intent(
                message=user_input,
                history=history,
                enabled_tools=effective_enabled_tools,
                active_model_id=selected_model,
                provider=cloud_provider_hint,
                api_keys=user_api_keys,
                single_api_key=user_api_key,
                web_search_allowed=is_web_search_allowed,
                internet_enabled=internet_enabled,
                forced_tool=forced_tool,
            )

        routed_tool = intent_decision.get('tool', 'none')

        # Auto-open LiveBrowserPanel from normal chat when router selects live_browser
        if routed_tool == 'live_browser':
            def stream_live_browser_handoff():
                try:
                    labels = get_tool_labels('live_browser')
                    payload = {
                        "tool": "live_browser",
                        "status": "running",
                        "label": labels["running"],
                        "args": intent_decision.get('args') or {},
                    }
                    yield f"event: tool_call\ndata: {json.dumps(payload)}\n\n<!--MIKA_TOOL_CALL:{json.dumps(payload)}-->\n"
                finally:
                    state_svc.is_processing = False

            return Response(stream_with_context(stream_live_browser_handoff()), mimetype='text/plain')

        # 2. Agentic Web Search Intent Routing
        routed_args = intent_decision.get('args') or {}
        search_query_refined = (
            routed_args.get('query')
            or router_params.get('search_query')
            or user_input.strip()
        )
        do_web_search = False
        if is_web_search_allowed and user_input.strip():
            if routed_tool == 'web_search' or mode == 'research':
                do_web_search = True
                print(f"🌐 Agentic Routing: Real-time search needed for prompt: '{user_input.strip()[:60]}'")
            elif routed_tool == 'none' and (router_intent == 'web_search' or should_search_web(user_input, history)):
                do_web_search = True
                routed_tool = 'web_search'
                intent_decision = {'tool': 'web_search', 'args': {'query': search_query_refined}, 'reason': 'Realtime web search'}
                print(f"🌐 Agentic Routing: Real-time search needed for prompt: '{user_input.strip()[:60]}'")
            else:
                print(f"🔒 Agentic Routing: Offline answer sufficient for prompt: '{user_input.strip()[:60]}'. Bypassing search.")
        else:
            print(f"🛡️ Master Permission OFF (Private): Proceeding with strict local/offline generation.")

        # Incorporate user custom instructions, AI memory (user context), and response style into system prompt
        base_system_prompt = state_svc.MIKA_SYSTEM_PROMPT
        memory_blocks = []
        if user_context and str(user_context).strip():
            memory_blocks.append(f"[What Mika Knows About The User (AI Memory)]:\n{str(user_context).strip()}")
        if response_style and str(response_style).strip():
            memory_blocks.append(f"[How Mika Should Respond (Response Style)]:\n{str(response_style).strip()}")
        if custom_instructions and str(custom_instructions).strip():
            memory_blocks.append(f"[User Custom Instructions]:\n{str(custom_instructions).strip()}")
        if active_skill and isinstance(active_skill, dict) and str(active_skill.get('instructions') or '').strip():
            skill_name = str(active_skill.get('name') or 'Active Skill').strip()
            skill_inst = str(active_skill.get('instructions')).strip()
            memory_blocks.append(f"[Active Skill: {skill_name}]:\n{skill_inst}")

        if mode != 'chat' and isinstance(effective_enabled_tools, dict):
            if effective_enabled_tools.get('system_info'):
                try:
                    sys_ctx = get_system_context()
                    if sys_ctx:
                        memory_blocks.append(sys_ctx)
                except Exception:
                    pass
            if effective_enabled_tools.get('calculator') and user_input.strip():
                try:
                    math_ctx = evaluate_math_expressions(user_input)
                    if math_ctx:
                        memory_blocks.append(math_ctx)
                except Exception:
                    pass
            if internet_enabled and effective_enabled_tools.get('url_reader') and user_input.strip():
                try:
                    url_ctx = fetch_urls_context(user_input)
                    if url_ctx:
                        memory_blocks.append(url_ctx)
                except Exception:
                    pass

        # Mem0-Style Long-Term Memory Recall & Explicit Remember/Forget Handling
        # Strictly bypassed in Temporary Chat privacy mode so nothing is read or stored.
        explicit_memory_event = None
        recalled_memories = []
        memory_sse_events = []
        if not is_temporary_chat and user_input.strip() and memory_service.is_memory_enabled():
            try:
                explicit_memory_event = memory_service.apply_explicit_memory_command(
                    user_input, source_chat_id=source_chat_id
                )
            except Exception:
                explicit_memory_event = None

            try:
                recalled_memories = memory_service.retrieve_relevant_memories(user_input, limit=6)
                mem_block = memory_service.format_user_memory_block(recalled_memories)
                if mem_block:
                    memory_blocks.append(mem_block)
            except Exception:
                recalled_memories = []

            if explicit_memory_event and explicit_memory_event.get('action') == 'updated':
                memory_sse_events.append({
                    'action': 'updated',
                    'summary': explicit_memory_event.get('summary') or 'Memory updated',
                })
            elif recalled_memories:
                memory_sse_events.append({
                    'action': 'recalled',
                    'count': len(recalled_memories),
                })

        # Inject dynamic capability-aware tool guide so the main model selects accurately
        try:
            cap_block = build_capability_system_prompt(
                internet_enabled=internet_enabled,
                web_search_allowed=is_web_search_allowed,
                enabled_tools=effective_enabled_tools,
                api_keys=user_api_keys,
            )
            if cap_block:
                memory_blocks.insert(0, cap_block)
        except Exception:
            pass

        if memory_blocks:
            base_system_prompt = f"{base_system_prompt}\n\n" + "\n\n".join(memory_blocks)

        def _schedule_memory_extraction():
            if not user_input.strip() or explicit_memory_event is not None:
                return
            try:
                memory_service.extract_and_store_memories_async(
                    user_message=user_input,
                    active_model_id=selected_model,
                    provider=cloud_provider_hint,
                    api_keys=user_api_keys,
                    single_api_key=user_api_key,
                    source_chat_id=source_chat_id,
                )
            except Exception:
                pass

        def _execute_stream_tools(target_model_id):
            """Shared generator that emits tool_call SSE pills and collects tool context/snippets/sources."""
            tool_snippets = []
            tool_sources = []
            extra_blocks = []

            if do_web_search and user_input.strip():
                ws_labels = get_tool_labels('web_search')
                ws_running = {"tool": "web_search", "status": "running", "label": ws_labels["running"], "args": {"query": search_query_refined}}
                yield f"event: tool_call\ndata: {json.dumps(ws_running)}\n\n<!--MIKA_TOOL_CALL:{json.dumps(ws_running)}-->\n"
                yield "event: agent_status\ndata: {\"action\": \"searching_web\"}\n\n<!--MIKA_AGENT_STATUS:SEARCHING_WEB-->\n"
                try:
                    tool_snippets, tool_sources = fetch_web_search_snippets_and_sources(search_query_refined, max_results=4)
                except Exception as search_err:
                    print(f"⚠️ Search error in stream: {search_err}")
                if tool_sources:
                    yield f"event: sources\ndata: {json.dumps(tool_sources)}\n\n<!--MIKA_SOURCES:{json.dumps(tool_sources)}-->\n"
                ws_done = {"tool": "web_search", "status": "done", "label": ws_labels["done"], "args": {"query": search_query_refined}}
                yield f"event: tool_call\ndata: {json.dumps(ws_done)}\n\n<!--MIKA_TOOL_CALL:{json.dumps(ws_done)}-->\n"
                yield "<!--MIKA_STATUS:SYNTHESIZING-->\n"
            elif routed_tool == 'offline_blocked':
                req_tool = str(routed_args.get('requested_tool') or 'online_tool')
                off_payload = {
                    "tool": req_tool,
                    "status": "done",
                    "label": "Offline Mode is active — online tool blocked",
                    "args": routed_args,
                }
                yield f"event: tool_call\ndata: {json.dumps(off_payload)}\n\n<!--MIKA_TOOL_CALL:{json.dumps(off_payload)}-->\n"
                yield f"Offline Mode is active. Switch to Online Mode to use `{req_tool}`.\n"
                extra_blocks.append("[Offline Mode]: Online tool execution was blocked because Offline Mode is active.")
            elif (routed_tool in ('url_reader', 'web_markdown', 'exact_math', 'pc_context', 'schedule_task', 'knowledge_graph', 'motion_video', 'meeting_notes', 'python_sandbox', 'podcast_overview', 'pro_doc_parser', 'agent_workflow', 'screen_vision', 'sql_analyst', 'video_studio', 'slide_deck', 'git_reviewer') or str(routed_tool).lower().startswith('mcp:')) and (user_input.strip() or forced_tool):
                t_labels = get_tool_labels(routed_tool, decision=intent_decision)
                t_running = {"tool": routed_tool, "status": "running", "label": t_labels["running"], "args": routed_args}
                yield f"event: tool_call\ndata: {json.dumps(t_running)}\n\n<!--MIKA_TOOL_CALL:{json.dumps(t_running)}-->\n"
                try:
                    t_res = execute_routed_tool(
                        intent_decision,
                        user_input,
                        active_model_id=target_model_id,
                        internet_enabled=internet_enabled,
                    )
                    if t_res.get('context_block'):
                        extra_blocks.append(t_res['context_block'])
                    if t_res.get('sources'):
                        tool_sources = t_res['sources']
                        yield f"event: sources\ndata: {json.dumps(tool_sources)}\n\n<!--MIKA_SOURCES:{json.dumps(tool_sources)}-->\n"
                    if t_res.get('media_result'):
                        mr = t_res['media_result']
                        yield f"event: media_result\ndata: {json.dumps(mr)}\n\n<!--MIKA_MEDIA_RESULT:{json.dumps(mr)}-->\n"
                    card_payload = t_res.get('tool_card') or build_tool_card_payload(routed_tool, t_res)
                    if card_payload:
                        yield f"event: tool_card\ndata: {json.dumps(card_payload)}\n\n<!--MIKA_TOOL_CARD:{json.dumps(card_payload)}-->\n"
                except Exception as tool_err:
                    print(f"⚠️ Routed tool '{routed_tool}' error: {tool_err}")
                t_done = {"tool": routed_tool, "status": "done", "label": t_labels["done"], "args": routed_args}
                yield f"event: tool_call\ndata: {json.dumps(t_done)}\n\n<!--MIKA_TOOL_CALL:{json.dumps(t_done)}-->\n"

            return tool_snippets, tool_sources, extra_blocks

        auto_routed_info = None
        if is_auto_model(selected_model):
            picked = resolve_smart_auto_model(api_keys_dict=user_api_keys, single_api_key=user_api_key)
            if not picked:
                state_svc.is_processing = False
                return jsonify({
                    "error": "Auto (Smart) could not find a healthy Cloud API key or downloaded local model. Configure an API key or download a local model.",
                    "modelId": "auto"
                }), 400
            selected_model = picked['id']
            cloud_provider_hint = picked['provider'] if picked.get('isCloud') else None
            auto_routed_info = picked

        effective_think_mode = bool(think_mode) and supports_toggleable_thinking(selected_model)
        if effective_think_mode:
            sel_lower = selected_model.lower()
            is_native_anthropic = sel_lower.startswith(('claude-sonnet-', 'claude-opus-', 'claude-3-7-', 'claude-3.7-'))
            is_native_openai_reasoning = is_openai_reasoning_model(selected_model)
            is_native_gemini = sel_lower.startswith(('gemini-4-', 'gemini-3', 'gemini-2.5-'))
            if not (is_native_anthropic or is_native_openai_reasoning or is_native_gemini):
                base_system_prompt = (
                    f"{base_system_prompt}\n\n"
                    "[Deep Thinking Mode]:\n"
                    "Think step-by-step thoroughly inside <think>...</think> tags before giving a clear, well-structured final answer."
                )

        # Cloud Provider Model
        if is_cloud_model(selected_model, provider=cloud_provider_hint):
            def generate_cloud_chat():
                try:
                    for mev in memory_sse_events:
                        yield f"event: memory\ndata: {json.dumps(mev)}\n\n<!--MIKA_MEMORY:{json.dumps(mev)}-->\n"
                    snippets, _sources, extra_tool_blocks = yield from _execute_stream_tools(selected_model)
                    sys_prompt_eff = base_system_prompt
                    if extra_tool_blocks:
                        sys_prompt_eff = f"{sys_prompt_eff}\n\n" + "\n\n".join(extra_tool_blocks)

                    current_date_str = datetime.datetime.now().strftime("%A, %B %d, %Y")
                    messages = construct_grounded_messages(
                        base_system_prompt=sys_prompt_eff,
                        history=history,
                        user_prompt=combined_user_prompt,
                        snippets=snippets if do_web_search else [],
                        current_date_str=current_date_str
                    )

                    # Inject multimodal image / video-keyframe / native-video parts on final user turn
                    if media_attachments and messages:
                        from services.llm.capabilities import resolve_model_capabilities
                        caps = resolve_model_capabilities(selected_model, provider=cloud_provider_hint)
                        parts = [{"type": "text", "text": str(messages[-1].get("content") or "Describe the attached media.")}]
                        for item in media_attachments:
                            if not isinstance(item, dict):
                                continue
                            mtype = str(item.get("type") or "image").lower()
                            if mtype == "video":
                                native_vid = item.get("native_video_data") or item.get("video_data")
                                if caps.get("native_video") and isinstance(native_vid, str) and native_vid.startswith("data:video/"):
                                    parts.append({"type": "video_url", "video_url": {"url": native_vid}})
                                else:
                                    kframes = item.get("keyframes") if isinstance(item.get("keyframes"), list) else []
                                    if kframes:
                                        dur = item.get("duration") or ""
                                        parts[0]["text"] += f"\n\n[Attached video '{item.get('name', 'video')}'{f' ({dur})' if dur else ''} represented by {len(kframes)} evenly-spaced keyframes in chronological order.]"
                                        for kf in kframes[:6]:
                                            if isinstance(kf, str) and kf.startswith("data:image/"):
                                                parts.append({"type": "image_url", "image_url": {"url": kf}})
                            else:
                                img_url = item.get("data") or item.get("url")
                                if isinstance(img_url, str) and img_url.startswith("data:image/"):
                                    parts.append({"type": "image_url", "image_url": {"url": img_url}})
                        if len(parts) > 1:
                            messages[-1]["content"] = parts

                    print(f"🧠 Cloud RAG Grounding: {len(snippets)} snippets injected into conversation history for '{user_input.strip()[:50]}'")

                    yield from stream_cloud_provider_chat(
                        selected_model,
                        messages,
                        api_keys_dict=user_api_keys,
                        single_api_key=user_api_key,
                        temperature=temperature,
                        provider_hint=cloud_provider_hint,
                        think_mode=effective_think_mode,
                        auto_routed_info=auto_routed_info,
                    )
                except Exception as e:
                    print(f"❌ Cloud chat error: {e}")
                    yield f"Error: Cloud API generation failed - {str(e)}"
                finally:
                    try:
                        if not is_temporary_chat and user_input.strip():
                            memory_service.extract_and_store_memories_async(
                                user_message=user_input,
                                active_model_id=selected_model,
                                provider=cloud_provider_hint,
                                api_keys=user_api_keys,
                                single_api_key=user_api_key,
                                source_chat_id=source_chat_id,
                            )
                    except Exception:
                        pass
                    state_svc.is_processing = False

            return Response(stream_with_context(generate_cloud_chat()), mimetype='text/plain')

        # Local GGUF Model
        target_path = find_llm_model_path(selected_model)
        spec = LLM_SPECS.get(selected_model, {})
        display_name = spec.get('name', selected_model)
        if not target_path or not os.path.exists(target_path):
            state_svc.is_processing = False
            print(f"❌ Requested model '{selected_model}' ({display_name}) weights not found on disk.")
            return jsonify({
                "error": f"Model '{display_name}' weights not found on disk. Please download the model first.",
                "modelId": selected_model
            }), 404

        def generate():
            active_llm = None
            try:
                for mev in memory_sse_events:
                    yield f"event: memory\ndata: {json.dumps(mev)}\n\n<!--MIKA_MEMORY:{json.dumps(mev)}-->\n"
                snippets, _sources, extra_tool_blocks = yield from _execute_stream_tools(selected_model)
                sys_prompt_eff = base_system_prompt
                if extra_tool_blocks:
                    sys_prompt_eff = f"{sys_prompt_eff}\n\n" + "\n\n".join(extra_tool_blocks)

                yield "<!--MIKA_STREAM_START-->\n"
                if auto_routed_info:
                    yield f"event: model_used\ndata: {json.dumps(auto_routed_info)}\n\n<!--MIKA_MODEL_USED:{json.dumps(auto_routed_info)}-->\n"

                current_date_str = datetime.datetime.now().strftime("%A, %B %d, %Y")
                messages = construct_grounded_messages(
                    base_system_prompt=sys_prompt_eff,
                    history=history,
                    user_prompt=combined_user_prompt,
                    snippets=snippets if do_web_search else [],
                    current_date_str=current_date_str
                )

                # Attach image / video-keyframe multimodal parts for local Vision models (mmproj)
                if media_attachments and messages:
                    parts = [{"type": "text", "text": str(messages[-1].get("content") or "Describe the attached media.")}]
                    for item in media_attachments:
                        if not isinstance(item, dict):
                            continue
                        mtype = str(item.get("type") or "image").lower()
                        if mtype == "video":
                            kframes = item.get("keyframes") if isinstance(item.get("keyframes"), list) else []
                            if kframes:
                                dur = item.get("duration") or ""
                                parts[0]["text"] += f"\n\n[Attached video '{item.get('name', 'video')}'{f' ({dur})' if dur else ''} represented by {len(kframes)} evenly-spaced keyframes.]"
                                for kf in kframes[:6]:
                                    if isinstance(kf, str) and kf.startswith("data:image/"):
                                        parts.append({"type": "image_url", "image_url": {"url": kf}})
                        else:
                            img_url = item.get("data") or item.get("url")
                            if isinstance(img_url, str) and img_url.startswith("data:image/"):
                                parts.append({"type": "image_url", "image_url": {"url": img_url}})
                    if len(parts) > 1:
                        messages[-1]["content"] = parts

                print(f"🧠 Local RAG Grounding: {len(snippets)} snippets injected into conversation history for '{user_input.strip()[:50]}'")

                if getattr(state_svc, 'active_llm_id', None) != selected_model:
                    yield "<!--MIKA_STATUS:Loading model weights...-->\n"
                else:
                    yield "<!--MIKA_STATUS:Thinking...-->\n"

                acquired_local_lock = llm_inference_lock.acquire(blocking=False)
                if not acquired_local_lock:
                    yield "<!--MIKA_STATUS:Waiting for another local chat to finish...-->\n"
                    while not acquired_local_lock:
                        if state_svc.stop_signal:
                            return
                        acquired_local_lock = llm_inference_lock.acquire(timeout=0.25)

                try:
                    active_llm, load_err = get_or_load_llm(selected_model)
                    if active_llm is None:
                        err_msg = f"\n\n[Error: {load_err or 'Model weights not found. Please download the model first.'}]"
                        print(f"❌ LLM Load Error in stream: {err_msg}")
                        yield err_msg
                        return

                    yield "<!--MIKA_STATUS:Thinking...-->\n"
                    # Pre-inference Context Budget Trimmer (n_ctx=4096, reserve 512 for output)
                    max_input_tokens = 3584
                    while len(messages) > 2 and sum(len(str(m.get('content', ''))) // 3 for m in messages) > max_input_tokens:
                        drop_idx = 1 if messages[0].get('role') == 'system' else 0
                        if drop_idx < len(messages) - 1:
                            messages.pop(drop_idx)
                        else:
                            break

                    try:
                        active_llm.reset()
                    except Exception:
                        pass
                    
                    stream = active_llm.create_chat_completion(
                        messages=messages,
                        max_tokens=1024,
                        temperature=temperature,
                        stream=True
                    )
                    has_tokens = False
                    norm = ReasoningTagNormalizer()
                    for output in stream:
                        if state_svc.stop_signal:
                            break
                        choices = output.get('choices', [])
                        if choices:
                            token = choices[0].get('delta', {}).get('content', '')
                            if token:
                                has_tokens = True
                                out = norm.feed(token)
                                if out:
                                    yield out
                    rem = norm.flush()
                    if rem:
                        has_tokens = True
                        yield rem
                    
                    if not has_tokens and not state_svc.stop_signal:
                        yield "I am ready. How can I assist you today?"
                    return
                finally:
                    if acquired_local_lock:
                        llm_inference_lock.release()
            except GeneratorExit:
                return
            except Exception as e:
                print(f"❌ Chat generation error: {e}")
                yield f"\n\n[Error: Inference pipeline exception - {str(e)}]"
            finally:
                if active_llm is not None:
                    try:
                        active_llm.reset()
                    except Exception:
                        pass
                if not is_temporary_chat:
                    _schedule_memory_extraction()
                state_svc.is_processing = False

        return Response(stream_with_context(generate()), mimetype='text/plain')
    except Exception as e:
        state_svc.is_processing = False
        print(f"❌ Error in /chat: {e}")
        return jsonify({"error": f"Failed: {str(e)}"}), 500
