"""
Cloud provider request building and SSE streaming with self-healing failover.
"""

import json
from services.llm.reasoning_stream import CloudReasoningWrapper, ReasoningTagNormalizer

from services.llm import _facade

def has_cloud_api_key():
    """Returns True if any cloud provider API key is configured in env or vault."""
    return any(_facade().vault.get_all_configured().values())

def _parse_data_url(data_url):
    """Parse `data:<mime>;base64,<b64>` -> `(mime_type, b64_data)` or `(None, None)`."""
    if not isinstance(data_url, str) or not data_url.startswith('data:') or ',' not in data_url:
        return None, None
    header, b64_data = data_url.split(',', 1)
    mime = header[5:].split(';', 1)[0].strip() or 'image/jpeg'
    return mime, b64_data.strip()


def _to_anthropic_content(content):
    """Convert string or OpenAI-style multimodal content list into Anthropic content blocks."""
    if not isinstance(content, list):
        return str(content or '')
    blocks = []
    for part in content:
        if not isinstance(part, dict):
            continue
        ptype = part.get('type')
        if ptype == 'text' and part.get('text'):
            blocks.append({"type": "text", "text": str(part['text'])})
        elif ptype == 'image_url':
            url = (part.get('image_url') or {}).get('url', '')
            mime, b64 = _parse_data_url(url)
            if mime and b64 and mime.startswith('image/'):
                blocks.append({
                    "type": "image",
                    "source": {"type": "base64", "media_type": mime, "data": b64}
                })
    return blocks or [{"type": "text", "text": ""}]


def _to_gemini_parts(content):
    """Convert string or multimodal content list into Gemini `parts` (supporting images and native video)."""
    if not isinstance(content, list):
        return [{"text": str(content or '')}]
    parts = []
    for part in content:
        if not isinstance(part, dict):
            continue
        ptype = part.get('type')
        if ptype == 'text' and part.get('text'):
            parts.append({"text": str(part['text'])})
        elif ptype in ('image_url', 'video_url'):
            url_obj = part.get('image_url') or part.get('video_url') or {}
            url = url_obj.get('url', '') if isinstance(url_obj, dict) else str(url_obj)
            mime, b64 = _parse_data_url(url)
            if mime and b64:
                parts.append({"inline_data": {"mime_type": mime, "data": b64}})
    return parts or [{"text": ""}]


def build_cloud_request_spec(model_id, messages, api_key="", temperature=0.7, provider_hint=None, think_mode=False):
    """
    Builds the exact provider HTTP request tuple (provider, provider_name, url, headers, payload, cfg)
    for OpenAI, Anthropic Claude (omitting sampling params for Fable/Mythos), Google Gemini,
    xAI Grok, and OpenRouter, preserving custom model IDs untouched.
    """
    cc = _facade()
    info = cc.get_cloud_provider_info(model_id, provider=provider_hint)
    provider = info['provider']
    target_model = info['model']
    enable_thinking = bool(think_mode) and cc.supports_toggleable_thinking(target_model)

    prov_labels = {
        'openai': 'OpenAI',
        'anthropic': 'Anthropic Claude',
        'gemini': 'Google Gemini',
        'grok': 'xAI Grok',
        'openrouter': 'OpenRouter',
        'groq': 'Groq',
        'deepseek': 'DeepSeek',
    }
    provider_name = prov_labels.get(provider, provider.capitalize())
    cfg = cc.CLOUD_PROVIDERS_CONFIG.get(provider, {})

    if provider == 'openai':
        url = cfg.get('endpoint', "https://api.openai.com/v1/chat/completions")
        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json"
        }
        formatted_messages = []
        for m in messages or []:
            r = m.get('role', 'user')
            c = m.get('content', '')
            if r not in ['system', 'user', 'assistant', 'developer']:
                r = 'user'
            formatted_messages.append({"role": r, "content": c})
        if not formatted_messages:
            formatted_messages = [{"role": "user", "content": "Hello"}]

        payload = {
            "model": target_model,
            "messages": formatted_messages,
            "stream": True
        }
        if cc.is_openai_reasoning_model(target_model):
            payload["max_completion_tokens"] = 4096
            if enable_thinking:
                payload["reasoning_effort"] = "high"
        else:
            payload["max_tokens"] = 4096
            try:
                payload["temperature"] = float(temperature) if temperature is not None else 0.7
            except (ValueError, TypeError):
                payload["temperature"] = 0.7
        return provider, provider_name, url, headers, payload, cfg

    if provider == 'anthropic':
        url = cfg.get('endpoint', "https://api.anthropic.com/v1/messages")
        headers = {
            "x-api-key": api_key,
            "anthropic-version": cfg.get('version', "2023-06-01"),
            "content-type": "application/json"
        }
        mapped_id = cc.map_anthropic_model(target_model)
        system_text = ""
        raw_messages = []
        for m in messages or []:
            role = m.get('role', 'user')
            content = m.get('content', '')
            if not content:
                continue
            if role == 'system':
                system_text += f"{content}\n"
            elif role in ['user', 'assistant']:
                raw_messages.append({"role": role, "content": _to_anthropic_content(content)})
            else:
                raw_messages.append({"role": "user", "content": _to_anthropic_content(content)})

        if not raw_messages:
            raw_messages = [{"role": "user", "content": "Hello"}]

        clean_messages = []
        for msg in raw_messages:
            if clean_messages and clean_messages[-1]['role'] == msg['role']:
                prev_c = clean_messages[-1]['content']
                cur_c = msg['content']
                if isinstance(prev_c, str) and isinstance(cur_c, str):
                    clean_messages[-1]['content'] = prev_c + "\n\n" + cur_c
                else:
                    prev_list = prev_c if isinstance(prev_c, list) else [{"type": "text", "text": str(prev_c)}]
                    cur_list = cur_c if isinstance(cur_c, list) else [{"type": "text", "text": str(cur_c)}]
                    clean_messages[-1]['content'] = prev_list + cur_list
            else:
                clean_messages.append(msg)

        if clean_messages and clean_messages[0]['role'] != 'user':
            clean_messages.insert(0, {"role": "user", "content": "Hello"})

        payload = {
            "model": mapped_id,
            "messages": clean_messages,
            "max_tokens": 4096,
            "stream": True
        }
        # Claude Fable / Mythos reasoning models reject temperature, top_p, and top_k with HTTP 400
        # Anthropic extended thinking also requires omitting temperature/top_p/top_k and max_tokens > budget_tokens
        if enable_thinking and not cc.is_anthropic_no_sampling_model(mapped_id):
            payload["max_tokens"] = 8192
            payload["thinking"] = {"type": "enabled", "budget_tokens": 4096}
            payload.pop("temperature", None)
            payload.pop("top_p", None)
            payload.pop("top_k", None)
        elif not cc.is_anthropic_no_sampling_model(mapped_id) and temperature is not None:
            try:
                payload["temperature"] = min(1.0, max(0.0, float(temperature)))
            except (ValueError, TypeError):
                pass
        if system_text.strip():
            payload["system"] = system_text.strip()
        return provider, provider_name, url, headers, payload, cfg

    if provider == 'grok':
        url = cfg.get('endpoint', "https://api.x.ai/v1/chat/completions")
        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json"
        }
        mapped_id = cc.map_grok_model(target_model)
        formatted_messages = []
        for m in messages or []:
            r = m.get('role', 'user')
            c = m.get('content', '')
            if r not in ['system', 'user', 'assistant']:
                r = 'user'
            formatted_messages.append({"role": r, "content": c})
        if not formatted_messages:
            formatted_messages = [{"role": "user", "content": "Hello"}]

        payload = {
            "model": mapped_id,
            "messages": formatted_messages,
            "stream": True,
            "temperature": float(temperature) if temperature is not None else 0.7
        }
        return provider, provider_name, url, headers, payload, cfg

    if provider == 'gemini':
        mapped_model_id = cc.map_gemini_model(target_model)
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{mapped_model_id}:streamGenerateContent?key={api_key}&alt=sse"
        headers = {
            "Content-Type": "application/json",
            "x-goog-api-key": api_key
        }

        gemini_contents = []
        system_parts = []
        for m in messages or []:
            role = m.get('role', 'user')
            content = m.get('content', '')
            if not content:
                continue
            if role == 'system':
                system_parts.append({"text": str(content)})
            elif role in ['assistant', 'model']:
                gemini_contents.append({"role": "model", "parts": _to_gemini_parts(content)})
            else:
                gemini_contents.append({"role": "user", "parts": _to_gemini_parts(content)})

        if not gemini_contents:
            gemini_contents = [{"role": "user", "parts": [{"text": "Hello"}]}]

        normalized_contents = []
        for turn in gemini_contents:
            role = turn.get('role', 'user')
            parts = turn.get('parts') or []
            if normalized_contents and normalized_contents[-1].get('role') == role:
                normalized_contents[-1]['parts'].extend(parts)
            else:
                normalized_contents.append({"role": role, "parts": list(parts)})

        payload = {"contents": normalized_contents}
        if system_parts:
            payload["system_instruction"] = {"parts": system_parts}
        if temperature is not None:
            try:
                payload["generationConfig"] = {
                    "temperature": min(2.0, max(0.0, float(temperature)))
                }
            except (ValueError, TypeError):
                pass
        if enable_thinking:
            payload.setdefault("generationConfig", {})["thinkingConfig"] = {"thinkingBudget": 4096}
        return provider, provider_name, url, headers, payload, cfg

    # Default / OpenAI-compatible (OpenRouter, Groq, DeepSeek)
    url = cfg.get('endpoint', "https://openrouter.ai/api/v1/chat/completions")
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json"
    }
    if provider == 'openrouter':
        headers["HTTP-Referer"] = "http://localhost:5000"
        headers["X-Title"] = "Mika AI"
    formatted_messages = []
    for m in messages or []:
        r = m.get('role', 'user')
        c = m.get('content', '')
        if r not in ['system', 'user', 'assistant']:
            r = 'user'
        formatted_messages.append({"role": r, "content": c})
    if not formatted_messages:
        formatted_messages = [{"role": "user", "content": "Hello"}]

    payload = {
        "model": target_model,
        "messages": formatted_messages,
        "stream": True
    }
    if temperature is not None:
        try:
            payload["temperature"] = float(temperature)
        except (ValueError, TypeError):
            pass
    return provider, provider_name, url, headers, payload, cfg


def _iter_cloud_sse_tokens(res, provider, provider_name, active_stop_fn):
    """Yields text tokens from OpenAI-compatible, Anthropic, or Gemini SSE responses."""
    rw = CloudReasoningWrapper()
    if provider in ('openai', 'grok', 'openrouter', 'groq', 'deepseek'):
        for line in res.iter_lines():
            if active_stop_fn():
                break
            if not line:
                continue
            line_str = line.decode('utf-8', errors='replace')
            if line_str.startswith('data: '):
                data_str = line_str[6:].strip()
                if data_str == '[DONE]':
                    break
                try:
                    chunk = json.loads(data_str)
                    choices = chunk.get('choices', [])
                    if choices:
                        delta = choices[0].get('delta', {})
                        r_tok = delta.get('reasoning_content') or delta.get('reasoning') or ''
                        if r_tok:
                            out = rw.feed(r_tok, is_reasoning=True)
                            if out:
                                yield out
                        token = delta.get('content', '')
                        if token:
                            out = rw.feed(token, is_reasoning=False)
                            if out:
                                yield out
                except Exception:
                    pass
    elif provider == 'anthropic':
        for line in res.iter_lines():
            if active_stop_fn():
                break
            if not line:
                continue
            line_str = line.decode('utf-8', errors='replace')
            if line_str.startswith('data: '):
                data_str = line_str[6:].strip()
                if not data_str:
                    continue
                try:
                    chunk = json.loads(data_str)
                    c_type = chunk.get('type')
                    if c_type in ('content_block_delta', 'message_delta'):
                        delta = chunk.get('delta', {})
                        if delta.get('type') == 'thinking_delta' or delta.get('thinking'):
                            t_txt = delta.get('thinking', '')
                            if t_txt:
                                out = rw.feed(t_txt, is_reasoning=True)
                                if out:
                                    yield out
                        txt = delta.get('text', '')
                        if txt:
                            out = rw.feed(txt, is_reasoning=False)
                            if out:
                                yield out
                    elif c_type == 'error':
                        err_msg = chunk.get('error', {}).get('message', 'Unknown error')
                        yield f"Error: Anthropic Claude API returned error - {err_msg}"
                except Exception:
                    pass
    elif provider == 'gemini':
        for line in res.iter_lines():
            if active_stop_fn():
                break
            if not line:
                continue
            line_str = line.decode('utf-8', errors='replace').strip()
            if line_str.startswith('data:'):
                data_str = line_str[5:].strip()
                if not data_str or data_str == '[DONE]':
                    continue
                try:
                    chunk = json.loads(data_str)
                    candidates = chunk.get('candidates', [])
                    for c in candidates:
                        content_obj = c.get('content', {})
                        for part in content_obj.get('parts', []):
                            txt = part.get('text', '')
                            if txt:
                                out = rw.feed(txt, is_reasoning=(part.get('thought') is True))
                                if out:
                                    yield out
                except Exception:
                    pass
            elif line_str.startswith('{') or line_str.startswith('[{'):
                try:
                    clean_json = line_str.lstrip('[').rstrip(',').rstrip(']')
                    chunk = json.loads(clean_json)
                    candidates = chunk.get('candidates', [])
                    for c in candidates:
                        content_obj = c.get('content', {})
                        for part in content_obj.get('parts', []):
                            txt = part.get('text', '')
                            if txt:
                                out = rw.feed(txt, is_reasoning=(part.get('thought') is True))
                                if out:
                                    yield out
                except Exception:
                    pass
    closing = rw.close()
    if closing:
        yield closing


def _fallback_reason_tag(status_code, err_text=''):
    if status_code == 429 or 'quota' in str(err_text or '').lower() or 'rate limit' in str(err_text or '').lower():
        return 'Quota limit'
    if status_code == 403:
        return 'Access denied'
    if status_code == 404:
        return 'Model unavailable'
    return 'API failover'


def stream_cloud_provider_chat(
    model_id,
    messages,
    api_keys_dict=None,
    single_api_key=None,
    temperature=0.7,
    provider_hint=None,
    think_mode=False,
    request_timeout=None,
    max_retries=None,
    fail_fast_on_429=False,
    stop_check_fn=None,
    allow_fallback=True,
    max_fallback_hops=2,
    auto_routed_info=None
):
    """
    Forwards chat prompt to designated Cloud Provider API with Bring-Your-Own-Key (BYOK),
    cooldown tracking, and self-healing auto-fallback across healthy Cloud/Local models.
    """
    cc = _facade()
    prov_labels = {
        'openai': 'OpenAI',
        'anthropic': 'Anthropic Claude',
        'gemini': 'Google Gemini',
        'grok': 'xAI Grok',
        'openrouter': 'OpenRouter',
        'groq': 'Groq',
        'deepseek': 'DeepSeek',
    }
    active_stop_fn = stop_check_fn or (lambda: cc.state_svc.stop_signal)

    orig_info = cc.get_cloud_provider_info(model_id, provider=provider_hint)
    orig_provider = orig_info['provider']
    orig_target_model = orig_info['model']
    orig_display_name = orig_info.get('name') or orig_target_model
    orig_provider_name = prov_labels.get(orig_provider, orig_provider.capitalize())

    def _attempt_cloud_call(cand_model, cand_prov_hint):
        c_info = cc.get_cloud_provider_info(cand_model, provider=cand_prov_hint)
        c_prov = c_info['provider']
        c_target = c_info['model']
        c_name = c_info.get('name') or c_target
        c_prov_label = prov_labels.get(c_prov, c_prov.capitalize())
        key = cc.get_secure_api_key(c_prov, client_keys=api_keys_dict, single_key=single_api_key if c_prov == orig_provider else None)
        if not key:
            err_msg = f"Error: No API key provided for {c_prov_label}. Please set {c_prov.upper()}_API_KEY in environment or configure your key in Settings > API Provider Keys."
            return None, err_msg, c_prov, c_target, c_name, c_prov_label, {'status_code': 401, 'raw_error': err_msg}

        r_prov, r_prov_name, url, headers, payload, cfg = cc.build_cloud_request_spec(
            cand_model,
            messages,
            api_key=key,
            temperature=temperature,
            provider_hint=cand_prov_hint,
            think_mode=think_mode
        )
        print(f"☁️ Routing to Cloud API ({r_prov_name} - {payload.get('model', c_target)}) [Key: {cc.mask_api_key(key)}]...")
        meta_out = {}
        res, err = cc.execute_cloud_request_with_retry(
            r_prov_name,
            url,
            payload=payload,
            headers=headers,
            stream=True,
            timeout=request_timeout if request_timeout is not None else cfg.get('timeout', 45),
            max_retries=max_retries if max_retries is not None else cfg.get('max_retries', 3),
            stop_check_fn=active_stop_fn,
            fail_fast_on_429=fail_fast_on_429,
            model_id=c_target,
            provider_key=r_prov,
            meta_out=meta_out,
        )
        if err:
            err_code = meta_out.get('status_code') or cc.extract_http_status_code(err)
            if err_code in (403, 404, 429) and cc.model_health_registry.is_healthy(c_target):
                cc.model_health_registry.record_failure(c_target, err_code, err, provider=r_prov, model_name=c_name)
                meta_out.setdefault('status_code', err_code)
            meta_out.setdefault('raw_error', err)
            return None, err, r_prov, c_target, c_name, r_prov_name, meta_out
        cc.model_health_registry.record_success(c_target)
        return res, None, r_prov, c_target, c_name, r_prov_name, meta_out

    try:
        res, err, r_prov, c_target, c_name, r_prov_name, primary_meta = _attempt_cloud_call(model_id, provider_hint)
        if res is not None:
            if auto_routed_info:
                yield f"event: model_used\ndata: {json.dumps(auto_routed_info)}\n\n<!--MIKA_MODEL_USED:{json.dumps(auto_routed_info)}-->\n"
            yield from cc._iter_cloud_sse_tokens(res, r_prov, r_prov_name, active_stop_fn)
            return

        err_code = primary_meta.get('status_code') or cc.extract_http_status_code(err)
        tried_ids = {c_target.lower(), str(model_id or '').strip().lower()}

        # Self-Healing Auto-Fallback on rate limit / quota / unavailable (429, 403, 404)
        if allow_fallback and max_fallback_hops > 0 and err_code in (403, 404, 429) and not active_stop_fn():
            candidates = cc.resolve_fallback_candidates(
                failed_model_id=c_target,
                provider=r_prov,
                require_agent_capable=False,
                api_keys_dict=api_keys_dict,
                single_api_key=single_api_key,
            )
            hops_tried = 0
            reason_tag = cc._fallback_reason_tag(err_code, err)

            for cand in candidates:
                if active_stop_fn() or hops_tried >= max_fallback_hops:
                    break
                cand_id = str(cand.get('id') or '').strip()
                if not cand_id or cand_id.lower() in tried_ids:
                    continue
                tried_ids.add(cand_id.lower())
                hops_tried += 1

                if cand.get('isCloud'):
                    fb_res, fb_err, fb_prov, fb_target, fb_name, fb_prov_name, _ = _attempt_cloud_call(
                        cand_id,
                        cand.get('provider'),
                    )
                    if fb_res is not None:
                        fb_payload = {
                            'from_model': orig_display_name,
                            'from_id': orig_target_model,
                            'to_model': cand_id,
                            'to_label': cand.get('name') or fb_name,
                            'reason': f"{orig_display_name} {reason_tag}".strip(),
                        }
                        used_payload = {
                            'id': cand_id,
                            'name': cand.get('name') or fb_name,
                            'provider': fb_prov,
                            'isCloud': True,
                        }
                        print(f"🔁 Self-healing failover: {orig_target_model} -> {cand_id} ({reason_tag})")
                        yield f"event: fallback_used\ndata: {json.dumps(fb_payload)}\n\n<!--MIKA_FALLBACK_USED:{json.dumps(fb_payload)}-->\n"
                        yield f"event: model_used\ndata: {json.dumps(used_payload)}\n\n<!--MIKA_MODEL_USED:{json.dumps(used_payload)}-->\n"
                        yield from cc._iter_cloud_sse_tokens(fb_res, fb_prov, fb_prov_name, active_stop_fn)
                        return
                else:
                    try:
                        with cc.llm_inference_lock:
                            active_llm, _ = cc.get_or_load_llm(cand_id)
                            if active_llm is not None:
                                fb_payload = {
                                    'from_model': orig_display_name,
                                    'from_id': orig_target_model,
                                    'to_model': cand_id,
                                    'to_label': cand.get('name') or cand_id,
                                    'reason': f"{orig_display_name} {reason_tag}".strip(),
                                }
                                used_payload = {
                                    'id': cand_id,
                                    'name': cand.get('name') or cand_id,
                                    'provider': 'local',
                                    'isCloud': False,
                                }
                                print(f"🔁 Self-healing failover to local GGUF: {orig_target_model} -> {cand_id} ({reason_tag})")
                                yield f"event: fallback_used\ndata: {json.dumps(fb_payload)}\n\n<!--MIKA_FALLBACK_USED:{json.dumps(fb_payload)}-->\n"
                                yield f"event: model_used\ndata: {json.dumps(used_payload)}\n\n<!--MIKA_MODEL_USED:{json.dumps(used_payload)}-->\n"
                                try:
                                    active_llm.reset()
                                except Exception:
                                    pass
                                local_stream = active_llm.create_chat_completion(
                                    messages=messages,
                                    max_tokens=1024,
                                    temperature=temperature if temperature is not None else 0.7,
                                    stream=True,
                                )
                                norm = ReasoningTagNormalizer()
                                for output in local_stream:
                                    if active_stop_fn():
                                        break
                                    choices = output.get('choices', [])
                                    if choices:
                                        tok = choices[0].get('delta', {}).get('content', '')
                                        if tok:
                                            out = norm.feed(tok)
                                            if out:
                                                yield out
                                rem = norm.flush()
                                if rem:
                                    yield rem
                                try:
                                    active_llm.reset()
                                except Exception:
                                    pass
                                return
                    except Exception:
                        pass

        # No fallback succeeded — emit structured error metadata + clean 1-line summary
        raw_err_text = primary_meta.get('raw_error') or err or f"{orig_provider_name} API error"
        clean_summary = cc.format_clean_cloud_error(
            raw_err_text,
            model_id=orig_target_model,
            model_name=orig_display_name,
            status_code=err_code,
            retry_after_sec=primary_meta.get('retry_after_sec'),
        )
        err_meta = {
            'summary': clean_summary,
            'raw': str(err or raw_err_text),
            'model': orig_display_name,
            'model_id': orig_target_model,
            'status_code': err_code,
            'retry_after_sec': primary_meta.get('retry_after_sec'),
        }
        yield f"event: error_meta\ndata: {json.dumps(err_meta)}\n\n<!--MIKA_ERROR_META:{json.dumps(err_meta)}-->\n"
        yield f"Error: {clean_summary}"

    except Exception as e:
        print(f"❌ Cloud provider request exception ({orig_provider_name}): {e}")
        clean_summary = cc.format_clean_cloud_error(str(e), model_id=orig_target_model, model_name=orig_display_name)
        err_meta = {
            'summary': clean_summary,
            'raw': str(e),
            'model': orig_display_name,
            'model_id': orig_target_model,
        }
        yield f"event: error_meta\ndata: {json.dumps(err_meta)}\n\n<!--MIKA_ERROR_META:{json.dumps(err_meta)}-->\n"
        yield f"Error: {clean_summary}"
    finally:
        cc.state_svc.is_processing = False
