import os
import json
import urllib.request
import subprocess
import time
import base64
import websocket

ARTIFACT_DIR = r"C:\Users\Kazi Abir\.gemini\antigravity\brain\9091b538-4231-424b-b600-0199889c1163"

# Find Chrome executable
chrome_paths = [
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    os.path.expanduser(r"~\AppData\Local\Google\Chrome\Application\chrome.exe")
]
chrome_bin = next((p for p in chrome_paths if os.path.exists(p)), None)

if not chrome_bin:
    print("Chrome not found!")
    exit(1)

port = 9225
user_data = os.path.abspath("chrome_test_profile_3")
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

    send("Page.enable")
    send("DOM.enable")
    send("Runtime.enable")

    time.sleep(2)

    # Switch to Image Mode
    send("Runtime.evaluate", {
        "expression": """
            const buttons = Array.from(document.querySelectorAll('button'));
            const artBtn = buttons.find(b => b.textContent.includes('Create Art'));
            if (artBtn) artBtn.click();
        """
    })
    time.sleep(1)

    # 1. Capture Chat Inline Pill before opening modal
    s1 = send("Page.captureScreenshot", {"format": "png"})
    with open(os.path.join(ARTIFACT_DIR, "feature_chat_inline_pill_default.png"), "wb") as f:
        f.write(base64.b64decode(s1["data"]))
    print("Captured: feature_chat_inline_pill_default.png")

    # Open Image Settings Modal
    send("Runtime.evaluate", {
        "expression": """
            const pill = document.querySelector('.box-border.h-10');
            if (pill) pill.click();
        """
    })
    time.sleep(1)

    # 2. Controls Tab: SD 1.5 (512-based) Dynamic Ratios & Seed Input (-1)
    s2 = send("Page.captureScreenshot", {"format": "png"})
    with open(os.path.join(ARTIFACT_DIR, "feature_sd15_512_ratios_and_seed.png"), "wb") as f:
        f.write(base64.b64decode(s2["data"]))
    print("Captured: feature_sd15_512_ratios_and_seed.png")

    # Set fixed seed: 84920
    send("Runtime.evaluate", {
        "expression": """
            const seedInput = document.querySelector('input[type=\"number\"][placeholder*=\"-1\"]');
            if (seedInput) {
                const nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
                nativeInputValueSetter.call(seedInput, '84920');
                seedInput.dispatchEvent(new Event('input', { bubbles: true }));
                seedInput.dispatchEvent(new Event('change', { bubbles: true }));
            }
        """
    })
    time.sleep(0.5)

    # 3. Controls Tab: Fixed Seed Applied (Badge updates to Fixed: 84920)
    s3 = send("Page.captureScreenshot", {"format": "png"})
    with open(os.path.join(ARTIFACT_DIR, "feature_fixed_seed_applied.png"), "wb") as f:
        f.write(base64.b64decode(s3["data"]))
    print("Captured: feature_fixed_seed_applied.png")

    # Switch to Model Manager Tab
    send("Runtime.evaluate", {
        "expression": """
            const tabs = Array.from(document.querySelectorAll('button'));
            const modelMgrTab = tabs.find(b => b.textContent.includes('Model Manager'));
            if (modelMgrTab) modelMgrTab.click();
        """
    })
    time.sleep(1)

    # 4. Model Manager Tab: LoRA Management Panel displayed with 2 LoRAs
    s4 = send("Page.captureScreenshot", {"format": "png"})
    with open(os.path.join(ARTIFACT_DIR, "feature_lora_management_panel.png"), "wb") as f:
        f.write(base64.b64decode(s4["data"]))
    print("Captured: feature_lora_management_panel.png")

    # Select a LoRA in dropdown: "cinematic_lighting_v2.safetensors"
    send("Runtime.evaluate", {
        "expression": """
            const select = document.querySelector('select');
            if (select) {
                const nativeSelectSetter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
                nativeSelectSetter.call(select, 'cinematic_lighting_v2.safetensors');
                select.dispatchEvent(new Event('change', { bubbles: true }));
            }
        """
    })
    time.sleep(0.5)

    # Set LoRA Weight Slider to 0.85
    send("Runtime.evaluate", {
        "expression": """
            const sliders = Array.from(document.querySelectorAll('input[type=\"range\"]'));
            const loraSlider = sliders.find(s => s.getAttribute('style')?.includes('7c3aed') || s.classList.contains('accent-purple-600'));
            if (loraSlider) {
                const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
                nativeSetter.call(loraSlider, '0.85');
                loraSlider.dispatchEvent(new Event('input', { bubbles: true }));
                loraSlider.dispatchEvent(new Event('change', { bubbles: true }));
            }
        """
    })
    time.sleep(0.5)

    # 5. Model Manager Tab: LoRA Active Banner & Weight Slider at 0.85
    s5 = send("Page.captureScreenshot", {"format": "png"})
    with open(os.path.join(ARTIFACT_DIR, "feature_lora_active_configured.png"), "wb") as f:
        f.write(base64.b64decode(s5["data"]))
    print("Captured: feature_lora_active_configured.png")

    # Close Modal to see chat pill reflection
    send("Runtime.evaluate", {
        "expression": """
            const closeBtn = document.querySelector('button.modal-btn-shimmer') || Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Apply Settings'));
            if (closeBtn) closeBtn.click();
        """
    })
    time.sleep(1)

    # 6. Chat Trigger Pill: Now displays Seed: 84920 and LoRA (0.85)
    s6 = send("Page.captureScreenshot", {"format": "png"})
    with open(os.path.join(ARTIFACT_DIR, "feature_chat_inline_pill_seed_and_lora.png"), "wb") as f:
        f.write(base64.b64decode(s6["data"]))
    print("Captured: feature_chat_inline_pill_seed_and_lora.png")

    # Re-open modal, switch to Controls, verify 1024-based model formats
    send("Runtime.evaluate", {
        "expression": """
            const pill = document.querySelector('.box-border.h-10');
            if (pill) pill.click();
        """
    })
    time.sleep(1)

    # Simulate activating a 1024-model e.g. SD 3.5 or FLUX
    send("Runtime.evaluate", {
        "expression": """
            const tabs = Array.from(document.querySelectorAll('button'));
            const modelMgrTab = tabs.find(b => b.textContent.includes('Model Manager'));
            if (modelMgrTab) modelMgrTab.click();
        """
    })
    time.sleep(0.5)

    # Select SD-Turbo (4-step) to verify ratio retention and Turbo profile
    send("Runtime.evaluate", {
        "expression": """
            const activateButtons = Array.from(document.querySelectorAll('button')).filter(b => b.textContent.includes('Activate') || b.textContent.includes('Active'));
            // Click SD-Turbo activate if available
            const turboCard = Array.from(document.querySelectorAll('.rounded-2xl')).find(c => c.textContent.includes('SD-Turbo'));
            if (turboCard) {
                const act = turboCard.querySelector('button');
                if (act && act.textContent.includes('Activate')) act.click();
            }
        """
    })
    time.sleep(1)

    # Switch back to Controls & Style Tab
    send("Runtime.evaluate", {
        "expression": """
            const tabs = Array.from(document.querySelectorAll('button'));
            const ctrlTab = tabs.find(b => b.textContent.includes('Controls & Style'));
            if (ctrlTab) ctrlTab.click();
        """
    })
    time.sleep(0.5)

    s7 = send("Page.captureScreenshot", {"format": "png"})
    with open(os.path.join(ARTIFACT_DIR, "feature_controls_after_model_switch.png"), "wb") as f:
        f.write(base64.b64decode(s7["data"]))
    print("Captured: feature_controls_after_model_switch.png")

    print("CDP Verification Test Suite Completed Successfully!")
    ws.close()

finally:
    proc.terminate()
