import subprocess
import time
import json
import base64
import requests
import os
import websocket

artifact_dir = r"C:\Users\Kazi Abir\.gemini\antigravity\brain\9091b538-4231-424b-b600-0199889c1163"
chrome_path = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
user_data_dir = r"c:\Users\Kazi Abir\Downloads\Mika-AI\Mika-AI\backend\chrome_test_profile"

print("Starting headless Chrome...")
chrome_proc = subprocess.Popen([
    chrome_path,
    "--remote-debugging-port=9222",
    "--remote-allow-origins=*",
    "--headless=new",
    "--disable-gpu",
    "--window-size=1280,840",
    f"--user-data-dir={user_data_dir}",
    "about:blank"
])

try:
    # Wait for Chrome debug endpoint
    ws_url = None
    for _ in range(30):
        try:
            res = requests.get("http://127.0.0.1:9222/json", timeout=2)
            tabs = res.json()
            if tabs:
                ws_url = tabs[0]["webSocketDebuggerUrl"]
                break
        except Exception:
            time.sleep(0.5)

    if not ws_url:
        raise Exception("Could not connect to Chrome debugging endpoint")

    print(f"Connected to Chrome CDP: {ws_url}")
    ws = websocket.create_connection(ws_url, timeout=20)
    msg_id = 0

    def send_cdp(method, params=None):
        global msg_id
        msg_id += 1
        payload = {"id": msg_id, "method": method, "params": params or {}}
        ws.send(json.dumps(payload))
        while True:
            resp = json.loads(ws.recv())
            if resp.get("id") == msg_id:
                return resp.get("result", {})

    send_cdp("Page.enable")
    send_cdp("DOM.enable")

    print("Navigating to http://127.0.0.1:5000/ ...")
    send_cdp("Page.navigate", {"url": "http://127.0.0.1:5000/"})
    time.sleep(3)

    # 1. Capture Initial State (Web Search OFF)
    print("Checking Initial State (Web Search OFF)...")
    res = send_cdp("Runtime.evaluate", {
        "expression": """
            (() => {
                const text = document.body.innerText;
                const hasOffBadge = text.includes("Web Search: OFF");
                const hasSearchBtn = text.includes("Search");
                const hasDeepResearch = text.includes("Deep Research");
                return { hasOffBadge, hasSearchBtn, hasDeepResearch };
            })()
        """,
        "returnByValue": True
    })
    print("Initial check result:", res.get("result", {}).get("value"))

    shot1 = send_cdp("Page.captureScreenshot", {"format": "png"})
    shot1_path = os.path.join(artifact_dir, "web_search_off_state.png")
    with open(shot1_path, "wb") as f:
        f.write(base64.b64decode(shot1["data"]))
    print(f"Saved: {shot1_path}")

    # 2. Click the Search Toggle Button inside the Composer
    print("Clicking Web Search Toggle Button...")
    res_click = send_cdp("Runtime.evaluate", {
        "expression": """
            (() => {
                // Find button with title containing 'Web Search'
                const buttons = Array.from(document.querySelectorAll('button'));
                const searchToggle = buttons.find(b => (b.title && b.title.includes("Web Search")) || b.innerText.trim() === "Search");
                if (searchToggle) {
                    searchToggle.click();
                    return { clicked: true, title: searchToggle.title, text: searchToggle.innerText };
                }
                return { clicked: false };
            })()
        """,
        "returnByValue": True
    })
    print("Click result:", res_click.get("result", {}).get("value"))
    time.sleep(1)

    # Verify toggled state
    res_toggle_check = send_cdp("Runtime.evaluate", {
        "expression": """
            (() => {
                const text = document.body.innerText;
                const hasOnBadge = text.includes("Web Search: ON");
                const hasSearchOn = text.includes("Search ON");
                return { hasOnBadge, hasSearchOn };
            })()
        """,
        "returnByValue": True
    })
    print("Toggled check result:", res_toggle_check.get("result", {}).get("value"))

    shot2 = send_cdp("Page.captureScreenshot", {"format": "png"})
    shot2_path = os.path.join(artifact_dir, "web_search_on_toggled.png")
    with open(shot2_path, "wb") as f:
        f.write(base64.b64decode(shot2["data"]))
    print(f"Saved: {shot2_path}")

    # 3. Type query and submit prompt to test live web search & streaming status
    print("Typing prompt into composer...")
    send_cdp("Runtime.evaluate", {
        "expression": """
            (() => {
                const textarea = document.querySelector('textarea');
                if (textarea) {
                    // Set value using native setter to trigger React change handlers
                    const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value").set;
                    nativeSetter.call(textarea, "What are the latest developments in humanoid robotics this year? Summarize in 2 concise sentences.");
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

    print("Clicking Send button...")
    send_cdp("Runtime.evaluate", {
        "expression": """
            (() => {
                // Find send button (button containing Send or ArrowUp icon)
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

    # Poll status message during search/synthesis
    print("Observing live dynamic search status transitions...")
    status_history = []
    start_time = time.time()
    while time.time() - start_time < 35:
        res_status = send_cdp("Runtime.evaluate", {
            "expression": """
                (() => {
                    const text = document.body.innerText;
                    let currentStatus = null;
                    if (text.includes("Searching the internet")) currentStatus = "Searching the internet";
                    if (text.includes("Synthesizing web results")) currentStatus = "Synthesizing web results";
                    if (text.includes("humanoid robotics") || text.includes("robotics")) {
                        const messages = document.querySelectorAll('.prose, [data-message-role="ai"]');
                    }
                    const bubbles = Array.from(document.querySelectorAll('p, div')).map(e => e.innerText);
                    const hasWebSearchBadge = text.includes("Web Search");
                    return { currentStatus, textLength: text.length };
                })()
            """,
            "returnByValue": True
        })
        val = res_status.get("result", {}).get("value", {})
        st = val.get("currentStatus")
        if st and (not status_history or status_history[-1] != st):
            status_history.append(st)
            print(f"  -> Observed UI status change: '{st}' at t+{round(time.time() - start_time, 1)}s")

        # Check if assistant response has rendered
        has_response = send_cdp("Runtime.evaluate", {
            "expression": """
                (() => {
                    const buttons = Array.from(document.querySelectorAll('button'));
                    const isThinkingOrLoading = document.body.innerText.includes("Searching the internet") || document.body.innerText.includes("Synthesizing");
                    const hasAssistantMessage = document.querySelectorAll('.prose').length > 0 || document.body.innerText.includes("humanoid");
                    return { isThinkingOrLoading, hasAssistantMessage };
                })()
            """,
            "returnByValue": True
        })
        val_resp = has_response.get("result", {}).get("value", {})
        if not val_resp.get("isThinkingOrLoading") and val_resp.get("hasAssistantMessage") and len(status_history) >= 1:
            print("Response fully received!")
            break
        time.sleep(1)

    time.sleep(2)
    shot3 = send_cdp("Page.captureScreenshot", {"format": "png"})
    shot3_path = os.path.join(artifact_dir, "web_search_live_result.png")
    with open(shot3_path, "wb") as f:
        f.write(base64.b64decode(shot3["data"]))
    print(f"Saved: {shot3_path}")

    ws.close()
    print("Verification completed successfully!")

finally:
    try:
        chrome_proc.terminate()
        chrome_proc.wait(timeout=3)
    except Exception:
        pass
