"""Render the LinkedIn banner (1584x396) in the portfolio's chart style.

Usage: python scripts/make-linkedin-banner.py <font-work-dir>
Needs grotesk500.ttf / grotesk400.ttf (Space Grotesk, converted from the
@fontsource woff2 files) in <font-work-dir>; JetBrains Mono is read from the
system. Writes docs/brand/linkedin/banner.png.

Safe zone: the profile photo covers the bottom-left (~x<420, y>200), so the
text starts at x=440 and only the logo sits on the left, above the photo.
"""
import math
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

repo = Path(__file__).resolve().parent.parent
work = Path(sys.argv[1])
out = repo / 'docs/brand/linkedin'
out.mkdir(parents=True, exist_ok=True)

g500, g400 = str(work / 'grotesk500.ttf'), str(work / 'grotesk400.ttf')
mono = '/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Medium.ttf'

PAPER, INK, MUTED = (241, 234, 219), (20, 35, 58), (72, 84, 102)
ACCENT, SKY, CONTOUR = (31, 86, 168), (157, 188, 240), (143, 166, 176)

W, H, k = 1584, 396, 2
img = Image.new('RGB', (W * k, H * k), PAPER)
d = ImageDraw.Draw(img)
F = lambda p, s: ImageFont.truetype(p, s * k)

# bathymetric contours along the bottom
for j in range(7):
    pts = [(x * k, (300 + j * 18 + 22 * math.sin(x / 190 + j * 0.6) + 9 * math.sin(x / 71 + j)) * k)
           for x in range(0, W + 20, 8)]
    d.line(pts, fill=CONTOUR, width=k)

# depth gauge on the right edge (mirrors the cover's left ruler)
d.rectangle([(W - 40) * k, 0, W * k, H * k], fill=INK)
for i, y in enumerate(range(24, H - 10, 16)):
    d.line([((W - 40) * k, y * k), ((W - 40 + (18 if i % 5 == 0 else 8)) * k, y * k)], fill=(198, 207, 220), width=k)

# logo tile with the three waves
x0, y0, s = 150, 56, 112
d.rounded_rectangle([x0 * k, y0 * k, (x0 + s) * k, (y0 + s) * k], radius=22 * k, fill=INK)
r = 4.5 * k
for i, col in enumerate([PAPER, SKY, ACCENT]):
    for t in range(401):
        u = t / 400
        x = (x0 + 20 + u * 72) * k
        y = (y0 + 34 + i * 20 - 0.55 * 0.18 * 72 * math.sin(u * 2 * math.pi * 0.8)) * k
        d.ellipse([x - r, y - r, x + r, y + r], fill=col)

X = 440
d.text((X * k, 52 * k), 'BEMESKO · DEVOPS & PLATFORM ENGINEER', font=F(mono, 17), fill=MUTED)
d.text((X * k, 92 * k), 'I build the boring parts of shipping software,', font=F(g500, 44), fill=INK)
d.text((X * k, 148 * k), 'so teams can spend their time on the fun ones.', font=F(g500, 44), fill=ACCENT)
d.text((X * k, 236 * k), 'Kubernetes · GitOps · Terraform · Azure · Observability', font=F(mono, 19), fill=INK)
d.text((X * k, 270 * k), 'bemesko.github.io', font=F(mono, 19), fill=ACCENT)

img.resize((W, H), Image.LANCZOS).save(out / 'banner.png', optimize=True)
print('wrote', out / 'banner.png')
