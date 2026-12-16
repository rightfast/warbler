"""Render the Paper artwork with the bundled typography, independent of host fonts."""
import re
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

def outline(match):
    attrs, text = match.groups()
    title = 'Fraunces' in attrs
    family = 'fraunces' if title else 'dm-sans'
    path = f'node_modules/@fontsource-variable/{family}/files/{family}-latin-wght-normal.woff2'
    font = instantiateVariableFont(TTFont(path), {'wght': 800 if title else 400})
    glyphs = font.getGlyphSet()
    scale = (42 if title else 18) / font['head'].unitsPerEm
    letters = [glyphs[font.getBestCmap()[ord(char)]] for char in text]
    advances = [g.width * scale - (1.4 if title else 0) for g in letters]
    x = 340 - sum(advances) / 2
    pen = SVGPathPen(glyphs, ntos=lambda n: str(round(n, 2)))
    for glyph, advance in zip(letters, advances):
        glyph.draw(TransformPen(pen, (scale, 0, 0, -scale, x, 75 if title else 109)))
        x += advance
    return f'<path d="{pen.getCommands()}"/>'

svg = Path('release/first-flight.svg').read_text()
Path('dist/flight.svg').write_text(re.sub(r'<text ([^>]+)>([^<]+)</text>', outline, svg))
