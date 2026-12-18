import os
import json
import urllib.request
import subprocess
import time
import base64
import websocket

ARTIFACT_DIR = r"C:\Users\Kazi Abir\.gemini\antigravity\brain\9091b538-4231-424b-b600-0199889c1163"

chrome_paths = [
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    os.path.expanduser(r"~\AppData\Local\Google\Chrome\Application\chrome.exe")
]
chrome_bin = next((p for p in chrome_paths if os.path.exists(p)), None)

if not chrome_bin:
    print("Chrome not found!")
    exit(1)

port = 9228
user_data = os.path.abspath("chrome_test_profile_dl")
cmd = [
    chrome_bin,
    f"--remote-debugging-port={port}",
    "--remote-allow-origins=*",
    f"--user-data-dir={user_data}",
    "--headless=new",
    "--disable-gpu",
    "--window-size=1400,950",
    "http://127.0.0.1:5000"
]

proc = subprocess.Popen(cmd)
time.sleep(2.5)

try:
    res = urllib.request.urlopen(f"http://127.0.0.1:{port}/json")
    tabs = json.loads(res.read())
    ws_url = tabs[0]["webSocketDebuggerUrl"]
    ws = websocket.create_connection(ws_url, timeout=30)

    msg_id = 1
    def send(method, params=None):
        global msg_id
        m_id = msg_id
        msg_id += 1
        ws.send(json.dumps({"id": m_id, "method": method, "params": params or {}}))
        while True:
            resp = ws.recv()
            data = json.loads(resp)
            if data.get("id") == m_id:
                return data.get("result", {})

    def capture_screenshot(filename):
        res = send("Page.captureScreenshot", {"format": "png"})
        img_data = base64.b64decode(res["data"])
        out_path = os.path.join(ARTIFACT_DIR, filename)
        with open(out_path, "wb") as f:
            f.write(img_data)
        print(f"📸 Saved screenshot: {out_path}")
        return out_path

    send("Page.enable")
    send("DOM.enable")
    send("Runtime.enable")

    time.sleep(2)

    # 1. Switch to Image Mode
    send("Runtime.evaluate", {
        "expression": """
            const buttons = Array.from(document.querySelectorAll('button'));
            const artBtn = buttons.find(b => b.textContent.includes('Create Art'));
            if (artBtn) artBtn.click();
        """
    })
    time.sleep(1)

    # 2. Open Settings Modal
    send("Runtime.evaluate", {
        "expression": """
            const buttons = Array.from(document.querySelectorAll('button'));
            const settingsBtn = buttons.find(b => b.textContent.includes('Settings') || b.querySelector('span.material-symbols-rounded')?.textContent.includes('tune'));
            if (settingsBtn) settingsBtn.click();
        """
    })
    time.sleep(1)

    # 3. Switch to Model Manager Tab
    send("Runtime.evaluate", {
        "expression": """
            const buttons = Array.from(document.querySelectorAll('button'));
            const modelTab = buttons.find(b => b.textContent.includes('Model Manager'));
            if (modelTab) modelTab.click();
        """
    })
    time.sleep(1.5)

    capture_screenshot("model_catalog_audit_resolved.png")

    # 4. Find GLM-Image Download button and click it
    send("Runtime.evaluate", {
        "expression": """
            const modelCards = Array.from(document.querySelectorAll('div, li')).filter(el => el.textContent.includes('GLM-Image'));
            // Look for Download button specifically inside GLM-Image section
            let dlBtn = null;
            for (const card of modelCards) {
                const btn = Array.from(card.querySelectorAll('button')).find(b => b.textContent.includes('Download'));
                if (btn) {
                    dlBtn = btn;
                    break;
                }
            }
            if (dlBtn) {
                dlBtn.click();
                console.log("Clicked GLM-Image Download!");
            }
        """
    })

    # Wait for stream to connect and display progress speed
    time.sleep(3)
    capture_screenshot("download_glm_streaming_active.png")

    # 5. Cancel download
    send("Runtime.evaluate", {
        "expression": """
            const cancelBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Cancel'));
            if (cancelBtn) cancelBtn.click();
        """
    })
    time.sleep(1.5)
    capture_screenshot("download_glm_canceled_clean.png")

    print("CDP visual verification completed successfully!")

finally:
    try:
        ws.close()
    except Exception:
        pass
    proc.terminate()
    try:
        proc.wait(timeout=3)
    except Exception:
        proc.kill()
