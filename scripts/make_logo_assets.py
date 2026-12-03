"""
Derive Canopy's logo files from the designed artwork (app/assets/images/logo-source.png).

    python3 scripts/make_logo_assets.py

- logo-lockup.png  calendar-tree icon + "Canopy" wordmark, trimmed, transparent (header, sign-in)
- logo-mark.png    the icon alone, square, transparent
- favicon.png      48 px mark (web tab)
- icon.png         1024 px mark on white (app icon; stores need an opaque square)
- splash-icon.png  mark for the splash screen
"""
from pathlib import Path
from PIL import Image

DIR = Path(__file__).resolve().parent.parent / "app/assets/images"
src = Image.open(DIR / "logo-source.png").convert("RGBA")

def ink_box(im: Image.Image):
    """Bounding box of the red artwork (ignores faint anti-alias haze)."""
    alpha = im.split()[3].point(lambda a: 255 if a > 40 else 0)
    return alpha.getbbox()

def square(im: Image.Image, pad: float) -> Image.Image:
    w, h = im.size
    side = int(max(w, h) * (1 + 2 * pad))
    out = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    out.paste(im, ((side - w) // 2, (side - h) // 2), im)
    return out

lockup = src.crop(ink_box(src))
# The icon ends where the gap before the wordmark starts (first fully empty column run).
alpha = lockup.split()[3].load()
W, H = lockup.size
empty = [all(alpha[x, y] <= 40 for y in range(H)) for x in range(W)]
gap = next(x for x in range(W // 10, W) if all(empty[x : x + 12]))
mark = lockup.crop((0, 0, gap, H))
mark = mark.crop(ink_box(mark))

lockup.resize((round(W * 200 / H), 200), Image.LANCZOS).save(DIR / "logo-lockup.png")
sq = square(mark, 0.04)
sq.resize((512, 512), Image.LANCZOS).save(DIR / "logo-mark.png")
sq.resize((48, 48), Image.LANCZOS).save(DIR / "favicon.png")
sq.resize((240, 240), Image.LANCZOS).save(DIR / "splash-icon.png")
app = Image.new("RGBA", (1024, 1024), (255, 255, 255, 255))
m = square(mark, 0.0).resize((660, 660), Image.LANCZOS)
app.paste(m, ((1024 - 660) // 2, (1024 - 660) // 2), m)
app.save(DIR / "icon.png")
print("lockup", lockup.size, "-> logo-lockup.png", round(W * 200 / H), "x 200; mark", mark.size)
