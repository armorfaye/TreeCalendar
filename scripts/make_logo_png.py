"""
Draw Canopy's logo (same geometry as app/src/components/logo.tsx, 32-unit grid) into PNG assets.

    python3 scripts/make_logo_png.py
"""
from pathlib import Path
from PIL import Image, ImageDraw

CARDINAL = (140, 21, 21, 255)
WHITE = (255, 255, 255, 255)
CROWN = [(10.5, 14.5, 5.5), (16, 10.5, 7), (21.5, 14.5, 5.5), (16, 15.5, 6)]
OUT = Path(__file__).resolve().parent.parent / "app/assets/images"

def draw(px: int, rounded: bool, pad: float = 0.0) -> Image.Image:
    ss = 8  # supersample, then downscale for smooth edges
    S = px * ss
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    inner = S * (1 - 2 * pad)
    o = S * pad
    u = inner / 32  # one grid unit
    P = lambda x, y: (o + x * u, o + y * u)
    if rounded:
        d.rounded_rectangle([P(0, 0), P(32, 32)], radius=8 * u, fill=CARDINAL)
    else:
        d.rectangle([(0, 0), (S, S)], fill=CARDINAL)
    # crown: four overlapping circles (rounded underneath, so it reads as a tree, not a cloud)
    for cx, cy, r in CROWN:
        d.ellipse([P(cx - r, cy - r), P(cx + r, cy + r)], fill=WHITE)
    # trunk and ground
    d.rounded_rectangle([P(14.7, 17), P(17.3, 26)], radius=1 * u, fill=WHITE)
    d.rounded_rectangle([P(9, 25.4), P(23, 27)], radius=0.8 * u, fill=WHITE)
    return img.resize((px, px), Image.LANCZOS)

draw(48, rounded=True).save(OUT / "favicon.png")
draw(1024, rounded=False).save(OUT / "icon.png")
draw(228, rounded=True).save(OUT / "splash-icon.png")
draw(512, rounded=True).save(OUT / "logo.png")
print("wrote favicon.png, icon.png, splash-icon.png, logo.png")
