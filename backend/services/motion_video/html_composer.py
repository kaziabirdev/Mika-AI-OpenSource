"""Self-contained zero-CDN Hyperframes-style HTML5/CSS/SVG motion compiler."""

import html
import json
from typing import Any, Dict

from services.motion_video.scene_schema import ASPECT_DIMENSIONS, THEMES


def compile_scene_plan_to_html(scene_plan: Dict[str, Any]) -> str:
    """
    Compiles a validated Scene Plan into a standalone HTML5 motion-graphics document
    exposing `window.__mikaSeek(seconds)` for deterministic frame capture and smooth
    real-time browser preview.
    """
    theme_key = scene_plan.get('theme', 'midnight')
    palette = THEMES.get(theme_key, THEMES['midnight'])
    ratio = scene_plan.get('aspect_ratio', '16:9')
    width, height = ASPECT_DIMENSIONS.get(ratio, (960, 540))
    title = html.escape(str(scene_plan.get('title') or 'Mika Motion Video'))
    plan_json = json.dumps(scene_plan)

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>{title}</title>
<style>
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  html, body {{
    width: 100%; height: 100%; overflow: hidden;
    background: linear-gradient(135deg, {palette['bg_top']}, {palette['bg_bottom']});
    color: {palette['text']};
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
    display: flex; align-items: center; justify-content: center;
  }}
  #stage {{
    position: relative;
    width: 100vw; height: 100vh;
    max-width: {width}px; max-height: {height}px;
    aspect-ratio: {width} / {height};
    overflow: hidden;
    padding: 7% 8%;
    display: flex; flex-direction: column; justify-content: center;
  }}
  .orb {{
    position: absolute; border-radius: 999px; filter: blur(60px); opacity: 0.28; pointer-events: none;
  }}
  .orb-1 {{ width: 42%; height: 42%; top: -10%; right: -8%; background: {palette['accent']}; }}
  .orb-2 {{ width: 38%; height: 38%; bottom: -12%; left: -8%; background: {palette['accent_2']}; }}
  #badge {{
    display: inline-flex; align-self: flex-start;
    padding: 6px 14px; border-radius: 999px;
    font-size: 12px; font-weight: 700; letter-spacing: 0.12em;
    background: {palette['card']}; color: {palette['accent']};
    border: 1px solid {palette['accent']}44;
    margin-bottom: 18px;
  }}
  #heading {{
    font-size: clamp(26px, 4.6vw, 48px);
    font-weight: 800; line-height: 1.12; letter-spacing: -0.02em;
    margin-bottom: 14px;
  }}
  #subheading {{
    font-size: clamp(14px, 2vw, 20px);
    color: {palette['muted']}; line-height: 1.45; max-width: 85%;
  }}
  #items {{
    display: grid; gap: 10px; margin-top: 18px; width: 100%;
  }}
  .card-item {{
    padding: 12px 16px; border-radius: 14px;
    background: {palette['card']};
    border-left: 4px solid {palette['accent']};
    font-size: clamp(13px, 1.8vw, 17px); font-weight: 600;
    box-shadow: 0 8px 24px rgba(0,0,0,0.18);
  }}
  #progress-track {{
    position: absolute; left: 8%; right: 8%; bottom: 6%;
    height: 4px; border-radius: 999px; background: {palette['muted']}33; overflow: hidden;
  }}
  #progress-fill {{
    height: 100%; width: 0%;
    background: linear-gradient(90deg, {palette['accent']}, {palette['accent_2']});
  }}
</style>
</head>
<body>
  <div id="stage">
    <div class="orb orb-1"></div>
    <div class="orb orb-2"></div>
    <div id="badge"></div>
    <h1 id="heading"></h1>
    <p id="subheading"></p>
    <div id="items"></div>
    <div id="progress-track"><div id="progress-fill"></div></div>
  </div>
  <script>
    (function() {{
      const PLAN = {plan_json};
      const scenes = PLAN.scenes || [];
      const totalDur = Math.max(1, PLAN.duration_sec || 6);
      const badgeEl = document.getElementById('badge');
      const headEl = document.getElementById('heading');
      const subEl = document.getElementById('subheading');
      const itemsEl = document.getElementById('items');
      const fillEl = document.getElementById('progress-fill');

      function easeOutCubic(t) {{
        const x = Math.max(0, Math.min(1, t));
        return 1 - Math.pow(1 - x, 3);
      }}

      window.__mikaSeek = function(sec) {{
        const t = Math.max(0, Math.min(totalDur, Number(sec) || 0));
        fillEl.style.width = ((t / totalDur) * 100).toFixed(2) + '%';

        let cursor = 0;
        let active = scenes[scenes.length - 1] || {{}};
        let localT = 0;
        for (let i = 0; i < scenes.length; i++) {{
          const d = Math.max(0.5, scenes[i].duration_sec || 2);
          if (t <= cursor + d || i === scenes.length - 1) {{
            active = scenes[i];
            localT = t - cursor;
            break;
          }}
          cursor += d;
        }}

        const enter = easeOutCubic(localT / 0.55);
        badgeEl.textContent = active.badge || '';
        headEl.textContent = active.heading || '';
        subEl.textContent = active.subheading || '';
        subEl.style.display = active.subheading ? 'block' : 'none';

        const yOffset = (1 - enter) * 24;
        headEl.style.opacity = String(enter);
        headEl.style.transform = 'translateY(' + yOffset.toFixed(1) + 'px)';
        subEl.style.opacity = String(easeOutCubic((localT - 0.12) / 0.55));

        itemsEl.innerHTML = '';
        const list = active.items || [];
        for (let j = 0; j < list.length; j++) {{
          const card = document.createElement('div');
          card.className = 'card-item';
          card.textContent = list[j];
          const itemEnter = easeOutCubic((localT - 0.2 - j * 0.18) / 0.45);
          card.style.opacity = String(itemEnter);
          card.style.transform = 'translateX(' + ((1 - itemEnter) * 28).toFixed(1) + 'px)';
          itemsEl.appendChild(card);
        }}
      }};

      let startMs = null;
      function loop(ts) {{
        if (startMs === null) startMs = ts;
        const elapsed = ((ts - startMs) / 1000) % totalDur;
        window.__mikaSeek(elapsed);
        requestAnimationFrame(loop);
      }}
      window.__mikaSeek(0);
      requestAnimationFrame(loop);
    }})();
  </script>
</body>
</html>"""
