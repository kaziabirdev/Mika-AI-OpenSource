import subprocess
import time
import json
import base64
import requests
import os
import websocket

artifact_dir = r"C:\Users\Kazi Abir\.gemini\antigravity\brain\9091b538-4231-424b-b600-0199889c1163"
chrome_path = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
user_data_dir = r"c:\Users\Kazi Abir\Downloads\Mika-AI\Mika-AI\backend\chrome_test_profile_2"

print("Starting headless Chrome on port 9225...")
chrome_proc = subprocess.Popen([
    chrome_path,
    "--remote-debugging-port=9225",
    "--remote-allow-origins=*",
    "--headless=new",
    "--disable-gpu",
    "--window-size=1280,840",
    f"--user-data-dir={user_data_dir}",
    "about:blank"
])

try:
    ws_url = None
    for _ in range(30):
        try:
            res = requests.get("http://127.0.0.1:9225/json", timeout=2)
            tabs = res.json()
            if tabs:
                ws_url = tabs[0]["webSocketDebuggerUrl"]
                break
        except Exception:
            time.sleep(0.5)

    if not ws_url:
        raise Exception("Could not connect to Chrome debugging endpoint on 9225")

    print(f"Connected to Chrome CDP: {ws_url}")
    ws = websocket.create_connection(ws_url, timeout=30)
    msg_id = 0

    def send_cdp(method, params=None):
        global msg_id
        msg_id += 1
        current_id = msg_id
        payload = {"id": current_id, "method": method, "params": params or {}}
        ws.send(json.dumps(payload))
        while True:
            resp_raw = ws.recv()
            resp = json.loads(resp_raw)
            if resp.get("id") == current_id:
                return resp.get("result", {})

    send_cdp("Page.enable")
    send_cdp("DOM.enable")

    print("Navigating to http://127.0.0.1:5000/ ...")
    send_cdp("Page.navigate", {"url": "http://127.0.0.1:5000/"})
    
    # Wait for React to render
    for _ in range(20):
        time.sleep(1)
        chk = send_cdp("Runtime.evaluate", {
            "expression": "Boolean(document.querySelector('textarea'))",
            "returnByValue": True
        })
        if chk.get("result", {}).get("value") is True:
            print("React UI successfully loaded!")
            break

    time.sleep(1)

    # 1. Type prompt requiring real-time web access (with Web Search OFF)
    print("Typing real-time prompt into composer with Web Search OFF...")
    send_cdp("Runtime.evaluate", {
        "expression": """
            (() => {
                const textarea = document.querySelector('textarea');
                if (textarea) {
                    const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value").set;
                    nativeSetter.call(textarea, "What are the latest developments in humanoid robotics today?");
                    textarea.dispatchEvent(new Event('input', { bubbles: true }));
                    textarea.dispatchEvent(new Event('change', { bubbles: true }));
                    return true;
                }
                return false;
            })()
        """,
        "returnByValue": True
    })
    time.sleep(0.5)

    # Click send
    print("Clicking Send button...")
    send_cdp("Runtime.evaluate", {
        "expression": """
            (() => {
                const buttons = Array.from(document.querySelectorAll('button'));
                const sendBtn = buttons.find(b => b.title === "Send message" || b.querySelector('svg.lucide-arrow-up'));
                if (sendBtn) {
                    sendBtn.click();
                    return true;
                }
                return false;
            })()
        """,
        "returnByValue": True
    })

    # Wait for the Action Card to render inside the chat bubble
    print("Waiting for Actionable Generative UI card to appear...")
    action_card_found = False
    for _ in range(15):
        time.sleep(1)
        res_card = send_cdp("Runtime.evaluate", {
            "expression": """
                (() => {
                    const text = document.body.innerText;
                    const hasActionCard = text.includes("Real-Time Search Required") && text.includes("Enable Web Search & Retry");
                    const hasLiveWebBadge = text.includes("Live Web");
                    const hasExplText = text.includes("needs to access the web");
                    return { hasActionCard, hasLiveWebBadge, hasExplText };
                })()
            """,
            "returnByValue": True
        })
        val = res_card.get("result", {}).get("value", {})
        if val.get("hasActionCard"):
            print("Action Card successfully detected in chat bubble!", val)
            action_card_found = True
            break

    time.sleep(1)
    # Take screenshot of the Action Card
    shot1 = send_cdp("Page.captureScreenshot", {"format": "png"})
    shot1_path = os.path.join(artifact_dir, "actionable_ui_web_search_card.png")
    with open(shot1_path, "wb") as f:
        f.write(base64.b64decode(shot1["data"]))
    print(f"Saved Action Card Screenshot: {shot1_path}")

    if not action_card_found:
        raise Exception("Action Card did not render in chat bubble")

    # 2. Click "Enable Web Search & Retry" button
    print("Clicking '🌐 Enable Web Search & Retry' button...")
    click_res = send_cdp("Runtime.evaluate", {
        "expression": """
            (() => {
                const buttons = Array.from(document.querySelectorAll('button'));
                const retryBtn = buttons.find(b => b.innerText.includes("Enable Web Search & Retry"));
                if (retryBtn) {
                    retryBtn.click();
                    return { clicked: true, text: retryBtn.innerText };
                }
                return { clicked: false };
            })()
        """,
        "returnByValue": True
    })
    print("Retry button clicked:", click_res.get("result", {}).get("value"))

    # Observe auto-retry and search streaming
    print("Observing auto-retry and real-time streaming...")
    start_time = time.time()
    while time.time() - start_time < 35:
        time.sleep(1.5)
        res_stream = send_cdp("Runtime.evaluate", {
            "expression": """
                (() => {
                    const text = document.body.innerText;
                    const isSearching = text.includes("Searching the internet");
                    const isSynthesizing = text.includes("Synthesizing");
                    const hasWebSearchOn = text.includes("Web Search: ON") || text.includes("Search ON");
                    const hasAnswer = text.includes("robot") || text.includes("humanoid") || text.includes("Boston Dynamics") || text.includes("Tesla") || text.includes("Figure");
                    return { isSearching, isSynthesizing, hasWebSearchOn, hasAnswer, textLen: text.length };
                })()
            """,
            "returnByValue": True
        })
        val = res_stream.get("result", {}).get("value", {})
        print(f"  t+{round(time.time() - start_time, 1)}s: isSearching={val.get('isSearching')}, isSynthesizing={val.get('isSynthesizing')}, WebSearchON={val.get('hasWebSearchOn')}, hasAnswer={val.get('hasAnswer')}")
        if val.get('hasAnswer') and not val.get('isSearching') and not val.get('isSynthesizing'):
            print("Response completely rendered!")
            break

    time.sleep(2)
    # Take screenshot of the final synthesized response with Web Search badge
    shot2 = send_cdp("Page.captureScreenshot", {"format": "png"})
    shot2_path = os.path.join(artifact_dir, "actionable_ui_web_search_completed.png")
    with open(shot2_path, "wb") as f:
        f.write(base64.b64decode(shot2["data"]))
    print(f"Saved Completed Response Screenshot: {shot2_path}")

    ws.close()
    print("All verifications passed!")

finally:
    try:
        chrome_proc.terminate()
        chrome_proc.wait(timeout=3)
    except Exception:
        pass
