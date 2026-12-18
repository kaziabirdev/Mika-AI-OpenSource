"""PowerPoint (.pptx) exporter with python-pptx primary and stdlib OOXML ZIP fallback."""

import importlib.util
import os
import uuid
import zipfile
from typing import Any, Dict, List
from xml.sax.saxutils import escape


def _slide_body_lines(s: Dict[str, Any]) -> List[str]:
    lines: List[str] = []
    if s.get('subheading'):
        lines.append(str(s['subheading']))
    for b in s.get('bullets') or []:
        lines.append(f'• {b}')
    for lc in s.get('left_column') or []:
        lines.append(f'• [Left] {lc}')
    for rc in s.get('right_column') or []:
        lines.append(f'• [Right] {rc}')
    for m in s.get('metrics') or []:
        lines.append(f"{m.get('label')}: {m.get('value')}")
    return lines


def _export_stdlib_ooxml(deck: Dict[str, Any], out_path: str) -> None:
    slides = deck.get('slides') or []
    n = len(slides)

    content_types = [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
        '<Default Extension="xml" ContentType="application/xml"/>',
        '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>',
    ]
    for i in range(1, n + 1):
        content_types.append(
            f'<Override PartName="/ppt/slides/slide{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>'
        )
    content_types.append('</Types>')

    root_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>'
        '</Relationships>'
    )

    pres_rels = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">']
    sld_ids = []
    for i in range(1, n + 1):
        pres_rels.append(
            f'<Relationship Id="rId{i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide{i}.xml"/>'
        )
        sld_ids.append(f'<p:sldId id="{255 + i}" r:id="rId{i}"/>')
    pres_rels.append('</Relationships>')

    presentation_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        f'<p:sldIdLst>{"".join(sld_ids)}</p:sldIdLst>'
        '<p:sldSz cx="9144000" cy="5143500" type="screen16x9"/>'
        '</p:presentation>'
    )

    with zipfile.ZipFile(out_path, 'w', compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr('[Content_Types].xml', ''.join(content_types))
        zf.writestr('_rels/.rels', root_rels)
        zf.writestr('ppt/_rels/presentation.xml.rels', ''.join(pres_rels))
        zf.writestr('ppt/presentation.xml', presentation_xml)

        for i, s in enumerate(slides, start=1):
            heading = escape(str(s.get('heading') or f'Slide {i}'))
            body_paras = ''.join(
                f'<a:p><a:r><a:rPr lang="en-US" sz="1800"/><a:t>{escape(line)}</a:t></a:r></a:p>'
                for line in _slide_body_lines(s)
            ) or '<a:p><a:r><a:t></a:t></a:r></a:p>'
            slide_xml = (
                '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                '<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" '
                'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">'
                '<p:cSld><p:spTree>'
                '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>'
                '<p:grpSpPr/>'
                '<p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>'
                '<p:spPr><a:xfrm><a:off x="457200" y="365760"/><a:ext cx="8229600" cy="914400"/></a:xfrm></p:spPr>'
                f'<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="3200" b="1"/><a:t>{heading}</a:t></a:r></a:p></p:txBody></p:sp>'
                '<p:sp><p:nvSpPr><p:cNvPr id="3" name="Body"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>'
                '<p:spPr><a:xfrm><a:off x="457200" y="1463040"/><a:ext cx="8229600" cy="3200400"/></a:xfrm></p:spPr>'
                f'<p:txBody><a:bodyPr/><a:lstStyle/>{body_paras}</p:txBody></p:sp>'
                '</p:spTree></p:cSld></p:sld>'
            )
            zf.writestr(f'ppt/slides/slide{i}.xml', slide_xml)


def export_deck_to_pptx(deck: Dict[str, Any], output_dir: str) -> Dict[str, Any]:
    os.makedirs(output_dir, exist_ok=True)
    fname = f'deck_{uuid.uuid4().hex[:12]}.pptx'
    out_path = os.path.join(output_dir, fname)

    if importlib.util.find_spec('pptx') is not None:
        from pptx import Presentation  # type: ignore
        from pptx.util import Inches, Pt  # type: ignore

        prs = Presentation()
        if deck.get('aspect_ratio') == '16:9':
            prs.slide_width = Inches(13.333)
            prs.slide_height = Inches(7.5)
        blank = prs.slide_layouts[6]
        for s in deck.get('slides') or []:
            slide = prs.slides.add_slide(blank)
            tb_title = slide.shapes.add_textbox(Inches(0.8), Inches(0.6), Inches(11.5), Inches(1.2))
            p_t = tb_title.text_frame.paragraphs[0]
            p_t.text = str(s.get('heading') or '')
            p_t.font.size = Pt(30)
            p_t.font.bold = True

            tb_body = slide.shapes.add_textbox(Inches(0.8), Inches(2.0), Inches(11.5), Inches(4.8))
            tf = tb_body.text_frame
            tf.word_wrap = True
            for idx, line in enumerate(_slide_body_lines(s)):
                p = tf.paragraphs[0] if idx == 0 else tf.add_paragraph()
                p.text = line
                p.font.size = Pt(18)

            if s.get('speaker_notes'):
                slide.notes_slide.notes_text_frame.text = str(s['speaker_notes'])
        prs.save(out_path)
        engine = 'python_pptx'
    else:
        _export_stdlib_ooxml(deck, out_path)
        engine = 'stdlib_ooxml'

    return {
        'filename': fname,
        'path': out_path,
        'engine': engine,
        'size_bytes': os.path.getsize(out_path),
    }
