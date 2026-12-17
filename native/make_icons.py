# Makes the Android launcher icons and splash screens for MyMemo (same design as the web app icon in src/build.py).
# Run from the repo root:  python native/make_icons.py   (needs Pillow)
import os
from PIL import Image, ImageDraw
RES = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'android', 'app', 'src', 'main', 'res')
GREEN, PAGE = '#a9cdb0', '#eef5ef'

def art(S, k, bg=None, shape=None):
    """Paper sheet + pen, drawn on an S x S canvas; k = share of the canvas the drawing spans."""
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    if shape == 'square': d.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * .215), fill=bg)
    elif shape == 'circle': d.ellipse([0, 0, S - 1, S - 1], fill=bg)
    elif bg: d.rectangle([0, 0, S, S], fill=bg)
    u = S / 1024; o = (1 - k) * S / 2; f = lambda v: o + v * k * u
    d.rounded_rectangle([f(250), f(170), f(730), f(830)], radius=int(60 * k * u), fill='#ffffff')
    for i, y in enumerate([330, 430, 530]):
        d.rounded_rectangle([f(330), f(y - 14), f(650 if i < 2 else 520), f(y + 14)], radius=int(14 * k * u), fill='#cfe3d4')
    d.polygon([(f(560), f(780)), (f(830), f(510)), (f(900), f(580)), (f(630), f(850)), (f(540), f(870))], fill='#2f6b45')
    d.polygon([(f(560), f(780)), (f(630), f(850)), (f(540), f(870))], fill='#e8775b')
    return im

def big(fn, size, **kw):  # draw at 1024 and scale down for clean edges
    return fn(1024, **kw).resize((size, size), Image.LANCZOS)

for dpi, m in {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}.items():
    dirp = os.path.join(RES, 'mipmap-' + dpi)
    big(art, int(48 * m), k=.86, bg=GREEN, shape='square').save(os.path.join(dirp, 'ic_launcher.png'))
    big(art, int(48 * m), k=.78, bg=GREEN, shape='circle').save(os.path.join(dirp, 'ic_launcher_round.png'))
    # adaptive icon: 108dp layer; launchers show roughly the middle 66%, so the drawing spans ~48%
    big(art, int(108 * m), k=.50).save(os.path.join(dirp, 'ic_launcher_foreground.png'))

with open(os.path.join(RES, 'values', 'ic_launcher_background.xml'), 'w') as fh:
    fh.write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">%s</color>\n</resources>\n' % GREEN)

# splash screens: page colour with the icon in the middle, same pixel sizes as Capacitor's placeholders
for root, _, files in os.walk(RES):
    if 'splash.png' in files:
        p = os.path.join(root, 'splash.png'); w, h = Image.open(p).size
        sp = Image.new('RGB', (w, h), PAGE); n = int(min(w, h) * .28)
        ic = big(art, n, k=.86, bg=GREEN, shape='square'); sp.paste(ic, ((w - n) // 2, (h - n) // 2), ic); sp.save(p)
print('icons and splash screens written')
