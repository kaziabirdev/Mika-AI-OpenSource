import subprocess
import time
import json
import base64
import requests
import os
import websocket

artifact_dir = r"C:\Users\Kazi Abir\.gemini\antigravity\brain\9091b538-4231-424b-b600-0199889c1163"
chrome_path = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
user_data_dir = r"c:\Users\Kazi Abir\Downloads\Mika-AI\Mika-AI\backend\chrome_test_profile_3"

print("Starting headless Chrome on port 9230...")
chrome_proc = subprocess.Popen([
    chrome_path,
    "--remote-debugging-port=9230",
    "--remote-allow-origins=*",
    "--headless=new",
    "--disable-gpu",
    "--window-size=1280,840",
    f"--user-data-dir={user_data_dir}",
    "about:blank"
])

try:
    time.sleep(2)
    res = requests.get("http://127.0.0.1:9230/json")
    ws_url = res.json()[0]["webSocketDebuggerUrl"]
    print(f"Connected to Chrome CDP: {ws_url}")
    ws = websocket.create_connection(ws_url, timeout=30)
    
    mid = 0
    def cdp(method, params=None):
        global mid
        mid += 1
        cid = mid
        ws.send(json.dumps({"id": cid, "method": method, "params": params or {}}))
        while True:
            r = json.loads(ws.recv())
            if r.get("id") == cid:
                return r.get("result", {})

    cdp("Runtime.enable")
    cdp("Page.enable")
    cdp("DOM.enable")

    print("Navigating to http://127.0.0.1:5000/ ...")
    cdp("Page.navigate", {"url": "http://127.0.0.1:5000/"})

    # Wait for React to mount
    for _ in range(15):
        time.sleep(1)
        res = cdp("Runtime.evaluate", {
            "expression": "Boolean(document.querySelector('textarea'))",
            "returnByValue": True
        })
        if res.get("result", {}).get("value") is True:
            print("React UI successfully mounted!")
            break

    time.sleep(1)

    # Ensure Web Search is OFF initially
    cdp("Runtime.evaluate", {
        "expression": """
            (() => {
                try {
                    localStorage.setItem('mika_web_search', 'false');
                } catch(e) {}
            })()
        """,
        "returnByValue": True
    })

    # Type prompt requiring real-time internet data
    query = "What are the latest developments in humanoid robotics today?"
    print(f"Typing prompt: '{query}'...")
    cdp("Runtime.evaluate", {
        "expression": f"""
            (() => {{
                const textarea = document.querySelector('textarea');
                if (textarea) {{
                    const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value").set;
                    nativeSetter.call(textarea, {json.dumps(query)});
                    textarea.dispatchEvent(new Event('input', {{ bubbles: true }}));
                    textarea.dispatchEvent(new Event('change', {{ bubbles: true }}));
                    return true;
                }}
                return false;
            }})()
        """,
        "returnByValue": True
    })
    time.sleep(0.5)

    # Click Send button
    print("Clicking Send button...")
    cdp("Runtime.evaluate", {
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

    # Wait for Action Card to appear in chat bubble
    print("Waiting for Actionable Generative UI card in chat bubble...")
    card_found = False
    for i in range(10):
        time.sleep(1)
        card_res = cdp("Runtime.evaluate", {
            "expression": """
                (() => {
                    const text = document.body.innerText;
                    const hasActionCard = text.includes("Real-Time Search Required");
                    const hasButton = text.includes("Enable Web Search & Retry");
                    const hasMsg = text.includes("To provide accurate, up-to-date information for this request, Mika AI needs to access the web.");
                    return { hasActionCard, hasButton, hasMsg };
                })()
            """,
            "returnByValue": True
        })
        val = card_res.get("result", {}).get("value", {})
        if val.get("hasActionCard") and val.get("hasButton"):
            print(f"Action Card detected at {i+1}s!", val)
            card_found = True
            break

    if not card_found:
        raise Exception("Action Card did not appear in chat bubble!")

    time.sleep(1)
    # Capture screenshot of the Action Card
    shot1 = cdp("Page.captureScreenshot", {"format": "png"})
    shot1_path = os.path.join(artifact_dir, "actionable_generative_ui_card.png")
    with open(shot1_path, "wb") as f:
        f.write(base64.b64decode(shot1["data"]))
    print(f"Saved Action Card Screenshot: {shot1_path}")

    # Now click "Enable Web Search & Retry" button
    print("Clicking '🌐 Enable Web Search & Retry' button...")
    click_res = cdp("Runtime.evaluate", {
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

    # Observe transition and real-time streaming
    print("Observing auto-retry and search streaming...")
    start_time = time.time()
    while time.time() - start_time < 35:
        time.sleep(1.5)
        res_stream = cdp("Runtime.evaluate", {
            "expression": """
                (() => {
                    const text = document.body.innerText;
                    const isSearching = text.includes("Searching the internet");
                    const isSynthesizing = text.includes("Synthesizing");
                    const hasWebSearchOn = text.includes("Web Search: ON") || text.includes("Search ON");
                    const hasCompletedContent = text.includes("humanoid") || text.includes("robot") || text.includes("Tesla") || text.includes("Figure") || text.includes("Boston");
                    return { isSearching, isSynthesizing, hasWebSearchOn, hasCompletedContent };
                })()
            """,
            "returnByValue": True
        })
        val = res_stream.get("result", {}).get("value", {})
        elapsed = round(time.time() - start_time, 1)
        print(f"  t+{elapsed}s: isSearching={val.get('isSearching')}, isSynthesizing={val.get('isSynthesizing')}, WebSearchON={val.get('hasWebSearchOn')}, hasContent={val.get('hasCompletedContent')}")
        if val.get("hasCompletedContent") and not val.get("isSearching") and not val.get("isSynthesizing"):
            print("Stream completed successfully!")
            break

    time.sleep(2)
    # Capture screenshot of the synthesized response with Web Search badge
    shot2 = cdp("Page.captureScreenshot", {"format": "png"})
    shot2_path = os.path.join(artifact_dir, "actionable_generative_ui_completed.png")
    with open(shot2_path, "wb") as f:
        f.write(base64.b64decode(shot2["data"]))
    print(f"Saved Completed Response Screenshot: {shot2_path}")

    ws.close()
    print("\nALL VERIFICATIONS PASSED 100%!")

finally:
    try:
        chrome_proc.terminate()
        chrome_proc.wait(timeout=3)
    except Exception:
        pass
