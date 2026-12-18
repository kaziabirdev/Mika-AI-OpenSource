"""Self-contained zero-CDN Interactive HTML5 Slide Deck compiler."""

import html
from typing import Any, Dict, List

_THEME_CSS = {
    'midnight': {'bg': '#0f172a', 'card': '#1e293b', 'fg': '#f8fafc', 'muted': '#94a3b8', 'accent': '#38bdf8'},
    'editorial': {'bg': '#faf7f2', 'card': '#ffffff', 'fg': '#1c1917', 'muted': '#78716c', 'accent': '#d97706'},
    'corporate_light': {'bg': '#f8fafc', 'card': '#ffffff', 'fg': '#0f172a', 'muted': '#64748b', 'accent': '#2563eb'},
    'emerald': {'bg': '#062019', 'card': '#0b3026', 'fg': '#ecfdf5', 'muted': '#6ee7b7', 'accent': '#10b981'},
}


def _esc(val: Any) -> str:
    return html.escape(str(val or ''))


def _render_slide_body(s: Dict[str, Any]) -> str:
    layout = s.get('layout', 'bullets')
    if layout == 'two_column':
        left = ''.join(f'<li>{_esc(x)}</li>' for x in (s.get('left_column') or []))
        right = ''.join(f'<li>{_esc(x)}</li>' for x in (s.get('right_column') or []))
        return f'<div class="cols"><div class="col"><ul>{left}</ul></div><div class="col"><ul>{right}</ul></div></div>'
    if layout == 'metrics':
        cards = ''.join(
            f'<div class="metric"><div class="mval">{_esc(m.get("value"))}</div><div class="mlbl">{_esc(m.get("label"))}</div></div>'
            for m in (s.get('metrics') or [])
        )
        return f'<div class="metrics">{cards}</div>'
    if layout == 'quote':
        return f'<blockquote>{_esc(s.get("subheading") or s.get("heading"))}</blockquote>'
    bullets = ''.join(f'<li>{_esc(b)}</li>' for b in (s.get('bullets') or []))
    return f'<ul class="bullets">{bullets}</ul>' if bullets else ''


def compile_html_slides(deck: Dict[str, Any]) -> str:
    t = _THEME_CSS.get(deck.get('theme', 'midnight'), _THEME_CSS['midnight'])
    slides: List[Dict[str, Any]] = deck.get('slides') or []
    slide_divs: List[str] = []
    for idx, s in enumerate(slides):
        cls = 'slide active' if idx == 0 else 'slide'
        sub = f'<p class="sub">{_esc(s.get("subheading"))}</p>' if s.get('subheading') else ''
        notes = _esc(s.get('speaker_notes') or 'No speaker notes for this slide.')
        slide_divs.append(
            f'<section class="{cls}" data-notes="{notes}">'
            f'<div class="accent-bar"></div>'
            f'<h1>{_esc(s.get("heading"))}</h1>{sub}'
            f'{_render_slide_body(s)}'
            f'</section>'
        )

    return f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>{_esc(deck.get("title"))}</title>
<style>
  * {{ box-sizing: border-box; }}
  body {{ margin: 0; font-family: system-ui, -apple-system, sans-serif; background: {t['bg']}; color: {t['fg']}; height: 100vh; display: flex; flex-direction: column; }}
  .stage {{ flex: 1; display: flex; align-items: center; justify-content: center; padding: 28px; overflow: hidden; }}
  .slide {{ display: none; width: 100%; max-width: 920px; min-height: 460px; background: {t['card']}; border-radius: 18px; padding: 42px 48px; box-shadow: 0 20px 50px rgba(0,0,0,0.25); flex-direction: column; justify-content: center; }}
  .slide.active {{ display: flex; }}
  .accent-bar {{ width: 56px; height: 5px; border-radius: 99px; background: {t['accent']}; margin-bottom: 18px; }}
  h1 {{ margin: 0 0 10px; font-size: 32px; line-height: 1.2; }}
  .sub {{ margin: 0 0 22px; font-size: 17px; color: {t['muted']}; }}
  ul {{ margin: 0; padding-left: 22px; font-size: 18px; line-height: 1.65; }}
  .cols {{ display: grid; grid-template-columns: 1fr 1fr; gap: 24px; }}
  .col {{ background: rgba(128,128,128,0.08); padding: 18px; border-radius: 12px; }}
  .metrics {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 16px; }}
  .metric {{ background: rgba(128,128,128,0.08); padding: 20px; border-radius: 12px; text-align: center; }}
  .mval {{ font-size: 30px; font-weight: 700; color: {t['accent']}; }}
  .mlbl {{ font-size: 13px; color: {t['muted']}; margin-top: 4px; }}
  blockquote {{ font-size: 24px; font-style: italic; border-left: 4px solid {t['accent']}; padding-left: 18px; margin: 12px 0; }}
  .controls {{ display: flex; align-items: center; justify-content: space-between; padding: 10px 20px; border-top: 1px solid rgba(128,128,128,0.2); font-size: 13px; }}
  button {{ background: rgba(128,128,128,0.16); color: {t['fg']}; border: 0; padding: 6px 12px; border-radius: 8px; cursor: pointer; font-size: 12px; }}
  #notes-box {{ display: none; padding: 10px 20px; background: rgba(0,0,0,0.22); font-size: 13px; color: {t['muted']}; }}
  @media print {{ .controls, #notes-box {{ display: none !important; }} .slide {{ display: flex !important; page-break-after: always; box-shadow: none; }} }}
</style>
</head>
<body>
  <div class="stage">{''.join(slide_divs)}</div>
  <div id="notes-box"></div>
  <div class="controls">
    <div><button onclick="prev()">Prev</button> <span id="counter">1 / {len(slides)}</span> <button onclick="next()">Next</button></div>
    <div><button onclick="toggleNotes()">Notes</button> <button onclick="document.documentElement.requestFullscreen?.()">Fullscreen</button></div>
  </div>
  <script>
    var idx = 0, slides = document.querySelectorAll('.slide'), showNotes = false;
    function render() {{
      slides.forEach(function(s, i) {{ s.classList.toggle('active', i === idx); }});
      document.getElementById('counter').textContent = (idx + 1) + ' / ' + slides.length;
      document.getElementById('notes-box').textContent = 'Speaker Notes: ' + (slides[idx]?.dataset?.notes || '');
    }}
    function next() {{ if (idx < slides.length - 1) {{ idx++; render(); }} }}
    function prev() {{ if (idx > 0) {{ idx--; render(); }} }}
    function toggleNotes() {{ showNotes = !showNotes; document.getElementById('notes-box').style.display = showNotes ? 'block' : 'none'; render(); }}
    document.addEventListener('keydown', function(e) {{
      if (e.key === 'ArrowRight' || e.key === ' ') {{ e.preventDefault(); next(); }}
      if (e.key === 'ArrowLeft') {{ e.preventDefault(); prev(); }}
    }});
    render();
  </script>
</body>
</html>'''
