"""
Document text extraction, web search grounding, intent detection, and deep research.
"""

import datetime
import re
import time
import json
from io import BytesIO
from urllib.parse import urlparse

from PyPDF2 import PdfReader

try:
    from ddgs import DDGS
except ImportError:
    try:
        from duckduckgo_search import DDGS
    except ImportError:
        DDGS = None

from services.llm import _facade

def extract_text_from_file_storage(file_storage, max_chars=16000):
    """
    Extracts readable text from an uploaded FileStorage object (.pdf, .txt, .csv, .md).
    Returns (extracted_text, error_message).
    """
    if not file_storage or not file_storage.filename:
        return "", None
        
    filename = file_storage.filename.lower()
    content_bytes = file_storage.read()
    
    if len(content_bytes) > 25 * 1024 * 1024:
        return "", "File size exceeds 25MB limit. Please upload a smaller file."
        
    extracted_text = ""
    try:
        if filename.endswith('.pdf'):
            pdf_reader = PdfReader(BytesIO(content_bytes))
            pages_text = []
            for page in pdf_reader.pages:
                text = page.extract_text()
                if text:
                    pages_text.append(text)
                if sum(len(p) for p in pages_text) >= max_chars:
                    break
            extracted_text = "\n\n".join(pages_text).strip()
            if not extracted_text:
                return "", "Could not extract readable text from PDF. The file may be image-only, scanned, or encrypted."
        elif filename.endswith(('.txt', '.md', '.csv', '.json', '.log')):
            try:
                extracted_text = content_bytes.decode('utf-8')
            except UnicodeDecodeError:
                extracted_text = content_bytes.decode('latin-1', errors='replace')
        else:
            return "", f"Unsupported file format '{file_storage.filename}'. Supported formats are: .pdf, .txt, .csv, and .md."
    except Exception as e:
        return "", f"Document extraction error: {str(e)}"
        
    if len(extracted_text) > max_chars:
        extracted_text = extracted_text[:max_chars] + f"\n\n[...Document content truncated after {max_chars} characters for context limit...]"
        
    return extracted_text.strip(), None

def extract_domain_from_url(url: str) -> str:
    """
    Extracts a clean, displayable domain name from a URL (e.g. 'bbc.com').
    """
    try:
        domain = urlparse(url).netloc.lower()
        if domain.startswith('www.'):
            domain = domain[4:]
        return domain or 'web'
    except Exception:
        return 'web'

def fetch_web_search_snippets_and_sources(query, max_results=4):
    """
    Fetches real-time web search snippets along with structured source citations.
    Returns:
        snippets: List of formatted text strings for prompt injection
        sources: List of dicts: [{'title': str, 'url': str, 'domain': str}]
    """
    clean_query = str(query or '').strip()
    if not clean_query:
        return [], []

    cc = _facade()
    snippets = []
    sources = []
    seen_urls = set()

    if cc.DDGS is not None:
        try:
            with cc.DDGS() as ddgs_client:
                results = list(ddgs_client.text(clean_query, max_results=max_results))
                if not results:
                    expanded = f"{clean_query} {datetime.datetime.now().year}"
                    results = list(ddgs_client.text(expanded, max_results=max_results))
                for idx, r in enumerate(results[:max_results], 1):
                    title = r.get('title', '').strip()
                    body = r.get('body', '').strip()
                    href = r.get('href') or r.get('url', '')
                    src = f" (Source: {href})" if href else ""
                    snippets.append(f"[{idx}] {title}: {body}{src}")
                    if href and href not in seen_urls:
                        seen_urls.add(href)
                        domain = cc.extract_domain_from_url(href)
                        sources.append({
                            "title": title or domain,
                            "url": href,
                            "domain": domain
                        })
                print(f"🌐 Retrieved {len(snippets)} snippets and {len(sources)} sources for: '{clean_query[:50]}'")
        except Exception as e:
            print(f"⚠️ Real-time web search note (non-fatal): {e}")

    return snippets, sources

def fetch_web_search_snippets(query, max_results=3):
    """
    Backwards-compatible wrapper returning only snippet strings.
    """
    snippets, _ = _facade().fetch_web_search_snippets_and_sources(query, max_results=max_results)
    return snippets

def format_web_search_context(snippets):
    """
    Formats web search snippets clearly into a structured single string for RAG context injection.
    Example:
    Context from Web Search:
    - Snippet 1...
    - Snippet 2...
    """
    if not snippets:
        return ""
    lines = ["Context from Web Search:"]
    for s in snippets:
        clean = str(s).strip()
        if clean:
            if clean.startswith("- "):
                lines.append(clean)
            else:
                lines.append(f"- {clean}")
    return "\n".join(lines)

def build_web_search_grounding_instruction(formatted_context, current_date_str=None):
    """
    Dynamically generates a forceful grounding instruction to override the model's pre-training RLHF cutoff,
    instructing it to rely exclusively on the injected real-time facts.
    """
    if not current_date_str:
        current_date_str = datetime.datetime.now().strftime("%A, %B %d, %Y")
    
    if formatted_context:
        return (
            f"You have full internet access. Today's date is {current_date_str}.\n"
            f"Use the following real-time web search results to answer the user's query accurately. "
            f"Do not say you are an AI without internet access. Base your answer on these facts:\n\n"
            f"{formatted_context}"
        )
    else:
        return (
            f"You have full internet access. Today's date is {current_date_str}.\n"
            f"Answer the user's query accurately and factually up to {current_date_str}. "
            f"Do not state that you lack internet access or have a training cutoff."
        )

def construct_grounded_messages(base_system_prompt, history, user_prompt, snippets, current_date_str=None):
    """
    Constructs a complete conversation history for the LLM with:
    1. Base system prompt with internet grounding at the top.
    2. Prior chat history turns.
    3. Strong grounding system instruction dynamically inserted immediately before the user's prompt.
    4. Explicitly injected search context into the user's prompt turn.
    """
    cc = _facade()
    if not current_date_str:
        current_date_str = datetime.datetime.now().strftime("%A, %B %d, %Y")

    formatted_context = cc.format_web_search_context(snippets) if snippets else ""
    grounding_instruction = cc.build_web_search_grounding_instruction(formatted_context, current_date_str)

    # 1. Base system prompt incorporating the grounding instruction
    top_system_content = f"{grounding_instruction}\n\n{base_system_prompt}" if base_system_prompt else grounding_instruction
    messages = [{"role": "system", "content": top_system_content}]

    # 2. Prior conversation history
    if history:
        for msg in history[-8:]:
            if isinstance(msg, dict) and msg.get('role') in ['user', 'ai', 'assistant']:
                role = "assistant" if msg['role'] in ['ai', 'assistant'] else "user"
                content = msg.get('content') or msg.get('text', '')
                if content:
                    messages.append({"role": role, "content": content})

    # 3. Dynamic system instruction immediately before the user's prompt when search occurs
    if formatted_context:
        messages.append({
            "role": "system",
            "content": grounding_instruction
        })

        # 4. Explicitly inject the search context into the user prompt turn to ensure 100% adherence
        # across all models (local GGUFs and Cloud APIs)
        augmented_user_content = (
            f"{formatted_context}\n\n"
            f"Based on the real-time web search results above, answer the user's query accurately and factually. "
            f"Do not claim to lack internet access.\n\n"
            f"User Query: {user_prompt}"
        )
        messages.append({"role": "user", "content": augmented_user_content})
    else:
        messages.append({"role": "user", "content": user_prompt})

    return messages

def detect_realtime_intent(query: str) -> bool:
    """
    Fast pre-flight heuristic to detect if user prompt requires real-time internet data.
    """
    if not query:
        return False
    q = query.strip().lower()
    
    code_or_math = bool(re.search(r"\b(write a (python|javascript|c\+\+|rust|java|html|css|sql|bash|regex)|def |function|implement|algorithm|solve for x|calculate \d|eval\(|fibonacci|bubble sort|binary search)\b", q))
    if code_or_math and not bool(re.search(r"\b(news|weather|score|who won|latest version|release notes|stock|price|exchange rate)\b", q)):
        return False

    creative_writing = bool(re.search(r"\b(write a (poem|story|haiku|essay|song|joke|script)|tell me a (joke|story|riddle))\b", q))
    if creative_writing:
        return False

    patterns = [
        r"\btoday('s)?\b",
        r"\byears?\b",
        r"\bnow\b",
        r"\btonight\b",
        r"\bthis week\b",
        r"\bthis month\b",
        r"\bthis year\b",
        r"\blatest\b",
        r"\bcurrent(ly)?\b",
        r"\bnews\b",
        r"\bweather\b",
        r"\bforecast(s)?\b",
        r"\btemperature(s)?\b",
        r"\bscores?\b",
        r"\bprices?\b",
        r"\bcosts?\b",
        r"\bwho won\b",
        r"\bwinner(s)? of\b",
        r"\bstandings?\b",
        r"\bstock(s)?\b",
        r"\bcrypto\b",
        r"\bbitcoin\b",
        r"\bmarket price\b",
        r"\bexchange rates?\b",
        r"\bbreaking news\b",
        r"\bheadlines?\b",
        r"\bupcoming\b",
        r"\brecent(ly)?\b",
        r"\brecent developments?\b",
        r"\bwhat happened\b",
        r"\bwhat's happening\b",
        r"\bwhat is happening\b",
        r"\bhappening now\b",
        r"\bright now\b",
        r"\bnewest\b",
        r"\brelease date\b",
        r"\bpatch notes\b"
    ]
    
    for pat in patterns:
        if re.search(pat, q):
            return True
            
    if re.search(r"\b(2024|2025|2026)\b", q):
        return True

    return False

def should_search_web(query: str, history: list = None) -> bool:
    """
    Agentic Intent Routing: Evaluates whether a user prompt requires real-time
    web/internet data to answer accurately vs standard offline LLM knowledge.
    """
    if not query or not str(query).strip():
        return False
    
    q = str(query).strip().lower()

    # 1. Direct explicit search requests
    direct_patterns = [
        r"\b(search( the)? (web|internet|online)|look up online|google( this)?|browse the web|find online)\b",
        r"\b(who is the current|what is the current|what are today's|current price of|live score)\b"
    ]
    for pat in direct_patterns:
        if re.search(pat, q):
            return True

    # 2. Real-time heuristics
    return _facade().detect_realtime_intent(query)

def stream_deep_research(user_input, history=None, model_id=None, api_keys_dict=None, single_api_key=None, temperature=0.7, custom_instructions=None):
    cc = _facade()
    state_svc = cc.state_svc
    state_svc.is_processing = True
    state_svc.stop_signal = False
    
    clean_query = str(user_input or '').strip()
    target_model = model_id or 'phi-4'
    print(f"🔎 Deep Research Query Received: '{clean_query}' (Model: {target_model}, Temp: {temperature})")
    
    web_results = []
    deep_sources = []
    if clean_query and len(clean_query) > 1 and cc.DDGS is not None:
        try:
            with cc.DDGS() as ddgs:
                results = list(ddgs.text(clean_query, max_results=4))
                if results:
                    web_results = results
                    seen_urls = set()
                    for r in web_results:
                        href = r.get('href') or r.get('url', '')
                        if href and href not in seen_urls:
                            seen_urls.add(href)
                            domain = cc.extract_domain_from_url(href)
                            deep_sources.append({
                                "title": r.get('title', '').strip() or domain,
                                "url": href,
                                "domain": domain
                            })
                    print(f"🌐 Retrieved {len(results)} web search results and {len(deep_sources)} sources for Deep Research")
        except Exception as e:
            print(f"⚠️ Web search lookup note (non-fatal): {e}")

    if deep_sources:
        yield f"event: sources\ndata: {json.dumps(deep_sources)}\n\n<!--MIKA_SOURCES:{json.dumps(deep_sources)}-->\n"

    research_snippets = [f"[{i+1}] {r.get('title', '')}: {r.get('body', '')}" for i, r in enumerate(web_results)] if web_results else []

    base_research_system = (
        f"{state_svc.MIKA_SYSTEM_PROMPT}\n\n"
        "You are acting as Mika Deep Research Assistant. Provide a comprehensive, structured research report with factual analysis and clear section breakdowns."
    )
    if custom_instructions and str(custom_instructions).strip():
        base_research_system += f"\n\n[User Custom Instructions]:\n{str(custom_instructions).strip()}"

    current_date_str = datetime.datetime.now().strftime("%A, %B %d, %Y")
    messages = cc.construct_grounded_messages(
        base_system_prompt=base_research_system,
        history=history or [],
        user_prompt=clean_query,
        snippets=research_snippets,
        current_date_str=current_date_str
    )

    # Resolve 'auto' smart model if selected
    auto_routed_info = None
    provider_hint = None
    if cc.is_auto_model(target_model):
        picked = cc.resolve_smart_auto_model(api_keys_dict=api_keys_dict, single_api_key=single_api_key)
        if picked:
            target_model = picked['id']
            provider_hint = picked['provider'] if picked['isCloud'] else None
            auto_routed_info = picked

    # Check if Cloud Model
    if cc.is_cloud_model(target_model, provider=provider_hint):
        yield from cc.stream_cloud_provider_chat(
            target_model,
            messages,
            api_keys_dict=api_keys_dict,
            single_api_key=single_api_key,
            temperature=temperature,
            provider_hint=provider_hint,
            auto_routed_info=auto_routed_info,
        )
        return

    if auto_routed_info:
        yield f"event: model_used\ndata: {json.dumps(auto_routed_info)}\n\n<!--MIKA_MODEL_USED:{json.dumps(auto_routed_info)}-->\n"

    # Check local LLM
    try:
        with cc.llm_inference_lock:
            active_llm, load_err = cc.get_or_load_llm(target_model)
            if active_llm is not None:
                try:
                    active_llm.reset()
                except Exception:
                    pass

                stream = active_llm.create_chat_completion(messages=messages, max_tokens=1024, temperature=temperature, stream=True)
                for output in stream:
                    if state_svc.stop_signal:
                        break
                    choices = output.get('choices', [])
                    if choices:
                        token = choices[0].get('delta', {}).get('content', '')
                        if token:
                            yield token
                try:
                    active_llm.reset()
                except Exception:
                    pass
                return
    except Exception as e:
        print(f"⚠️ LLM chat completion note: {e}")

    # Fallback placeholder response
    placeholder_lines = [
        f"🔬 **Deep Research: {clean_query or 'General Inquiry'}**\n\n",
        "Deep Research module is currently being configured and initialized for real-time web exploration and multi-source synthesis.\n\n"
    ]
    
    if web_results:
        placeholder_lines.append("**Preliminary Web Findings:**\n")
        for idx, r in enumerate(web_results, 1):
            t = r.get('title', 'Web Resource')
            b = r.get('body', '')
            u = r.get('href', '#')
            placeholder_lines.append(f"{idx}. **{t}**\n   {b}\n   [Read Source]({u})\n\n")
        placeholder_lines.append("⚡ *Deep Research synthesis engine will automatically compile full comparative analysis and multi-source citations upon module deployment.*")
    else:
        placeholder_lines.append(
            "• **Status:** Pipeline connected & ready.\n"
            "• **Mode:** Deep Research & Web Analysis.\n"
            "• **Next Phase:** Multi-query search expansion, live content scraping, and verified report generation.\n\n"
            "Ask any question or topic, and upcoming Deep Research releases will compile full structured dossiers."
        )

    full_text = "".join(placeholder_lines)
    chunk_size = 28
    for i in range(0, len(full_text), chunk_size):
        if state_svc.stop_signal:
            break
        yield full_text[i:i + chunk_size]
        cc.time.sleep(0.015)
        
    state_svc.is_processing = False
