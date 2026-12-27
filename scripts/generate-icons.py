#!/usr/bin/env python3
"""Generate Moss Desktop Tauri icons, tray icon, and favicon from the master logo.

Source of truth: assets/moss-logo.png (or assets/moss logo.png).
Requires Pillow (PIL) for high-quality Lanczos resampling.
"""

from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ICONS_DIR = ROOT / "src-tauri" / "icons"
PUBLIC_DIR = ROOT / "public"

BG_COLOR = (0x0A, 0x0A, 0x0C, 0xFF)
BORDER_COLOR = (0x2A, 0x2A, 0x33, 0xFF)


def resolve_source_logo() -> Path:
    for candidate in ("moss-logo.png", "moss logo.png"):
        path = ROOT / "assets" / candidate
        if path.exists():
            return path
    raise FileNotFoundError("Could not find assets/moss-logo.png or assets/moss logo.png")


def trim_alpha(img: Image.Image, threshold: int = 16) -> Image.Image:
    alpha = img.getchannel("A")
    bbox = alpha.point(lambda v: 255 if v > threshold else 0).getbbox()
    if not bbox:
        return img
    return img.crop(bbox)


def make_app_icon(mark: Image.Image, size: int, fill_ratio: float, draw_border: bool) -> Image.Image:
    canvas = Image.new("RGBA", (size, size), BG_COLOR)
    if draw_border:
        draw = ImageDraw.Draw(canvas)
        border_w = max(1, size // 64)
        draw.rectangle(
            [border_w // 2, border_w // 2, size - 1 - border_w // 2, size - 1 - border_w // 2],
            outline=BORDER_COLOR,
            width=border_w,
        )

    target_w = max(1, int(round(size * fill_ratio)))
    aspect = mark.height / max(1, mark.width)
    target_h = max(1, int(round(target_w * aspect)))
    if target_h > int(round(size * fill_ratio)):
        target_h = max(1, int(round(size * fill_ratio)))
        target_w = max(1, int(round(target_h / aspect)))

    resized = mark.resize((target_w, target_h), Image.Resampling.LANCZOS)
    ox = (size - target_w) // 2
    oy = (size - target_h) // 2
    canvas.alpha_composite(resized, (ox, oy))
    return canvas


def make_tray_icon(full_logo: Image.Image, size: int = 32) -> Image.Image:
    # Tightly crop to the bold coral-red MOSS wordmark + inner wave crest so it stays crisp at 32px.
    w, h = full_logo.size
    crop_box = (
        int(round(w * 0.19)),
        int(round(h * 0.36)),
        int(round(w * 0.81)),
        int(round(h * 0.64)),
    )
    cropped = trim_alpha(full_logo.crop(crop_box), threshold=24)

    # Composite onto transparent RGBA canvas at full width with crisp Lanczos resampling.
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    target_w = size
    aspect = cropped.height / max(1, cropped.width)
    target_h = max(1, int(round(target_w * aspect)))
    if target_h > size:
        target_h = size
        target_w = max(1, int(round(target_h / aspect)))

    resized = cropped.resize((target_w, target_h), Image.Resampling.LANCZOS)
    ox = (size - target_w) // 2
    oy = (size - target_h) // 2
    canvas.alpha_composite(resized, (ox, oy))
    return canvas


def main() -> None:
    source_path = resolve_source_logo()
    full_logo = Image.open(source_path).convert("RGBA")
    mark = trim_alpha(full_logo, threshold=16)

    ICONS_DIR.mkdir(parents=True, exist_ok=True)
    PUBLIC_DIR.mkdir(parents=True, exist_ok=True)

    outputs: list[tuple[Path, Image.Image]] = [
        (ICONS_DIR / "icon.png", make_app_icon(mark, 512, fill_ratio=0.88, draw_border=True)),
        (ICONS_DIR / "128x128@2x.png", make_app_icon(mark, 256, fill_ratio=0.88, draw_border=True)),
        (ICONS_DIR / "128x128.png", make_app_icon(mark, 128, fill_ratio=0.88, draw_border=True)),
        (ICONS_DIR / "32x32.png", make_app_icon(mark, 32, fill_ratio=0.94, draw_border=False)),
        (ICONS_DIR / "tray.png", make_tray_icon(full_logo, size=32)),
        (PUBLIC_DIR / "favicon.png", make_app_icon(mark, 64, fill_ratio=0.92, draw_border=False)),
    ]

    for dest, img in outputs:
        assert img.mode == "RGBA", f"{dest} must be RGBA"
        img.save(dest, format="PNG", optimize=True)
        print(f"wrote {dest} ({img.width}x{img.height} {img.mode}, {dest.stat().st_size} bytes)")

    print(f"source: {source_path} ({full_logo.width}x{full_logo.height} {full_logo.mode})")


if __name__ == "__main__":
    main()
