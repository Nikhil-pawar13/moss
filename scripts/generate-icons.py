#!/usr/bin/env python3
"""Generate crisp pixel-art PNG icons for Moss Desktop (stdlib only)."""

from pathlib import Path
import struct
import zlib

# Palette matching Moss design tokens
BG = (0x0A, 0x0A, 0x0C, 0xFF)
SURFACE = (0x14, 0x14, 0x18, 0xFF)
BORDER = (0x3A, 0x3A, 0x46, 0xFF)
CORAL = (0xFF, 0x4E, 0x6B, 0xFF)
RED = (0xFA, 0x24, 0x3C, 0xFF)
LIGHT = (0xF2, 0xF0, 0xEC, 0xFF)
TRANSPARENT = (0x00, 0x00, 0x00, 0x00)

# 16x16 pixel-art Moss monolith / audio bar glyph
# '.' = background/transparent, 's' = surface, 'b' = border, 'c' = coral, 'r' = red, 'w' = highlight
APP_GRID = [
    "..bbbbbbbbbbbb..",
    ".bssssssssssssb.",
    "bssssssssssssssb",
    "bss..........ssb",
    "bss...w..w...ssb",
    "bss...c..c...ssb",
    "bss...cwwc...ssb",
    "bss.w.cccc.w.ssb",
    "bss.c.cccc.c.ssb",
    "bss.c.crrc.c.ssb",
    "bss.r.rrrr.r.ssb",
    "bss.r.rrrr.r.ssb",
    "bss.r.rrrr.r.ssb",
    "bssssssssssssssb",
    ".bssssssssssssb.",
    "..bbbbbbbbbbbb..",
]

# High-contrast transparent 16x16 glyph for Linux tray/panel bars
TRAY_GRID = [
    "................",
    "................",
    ".....w....w.....",
    ".....c....c.....",
    ".....c.ww.c.....",
    ".....c.cc.c.....",
    "...w.c.cc.c.w...",
    "...c.c.cc.c.c...",
    "...c.r.cc.r.c...",
    "...c.r.cr.r.c...",
    "...r.r.rr.r.r...",
    "...r.r.rr.r.r...",
    "...r.r.rr.r.r...",
    "...bbbbbbbbbb...",
    "................",
    "................",
]


def png_chunk(chunk_type: bytes, data: bytes) -> bytes:
    crc = zlib.crc32(chunk_type + data) & 0xFFFFFFFF
    return struct.pack(">I", len(data)) + chunk_type + data + struct.pack(">I", crc)


def write_rgba_png(path: Path, size: int, grid: list[str], opaque_bg: bool) -> None:
    scale = size // 16
    assert size % 16 == 0, f"Expected multiple of 16, got {size}"
    palette = {
        ".": BG if opaque_bg else TRANSPARENT,
        "s": SURFACE if opaque_bg else TRANSPARENT,
        "b": BORDER if opaque_bg else LIGHT,
        "c": CORAL,
        "r": RED,
        "w": LIGHT,
    }

    raw = bytearray()
    for gy in range(16):
        row = bytearray([0])  # filter type 0 (None)
        for gx in range(16):
            ch = grid[gy][gx]
            rgba = palette[ch]
            # Subtle inner corner pixel accents for larger app icons
            if opaque_bg and ch == "s" and (gx in (2, 13) and gy in (2, 13)):
                rgba = BORDER
            row.extend(rgba * scale)
        for _ in range(scale):
            raw.extend(row)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw), level=9)
    png = b"\x89PNG\r\n\x1a\n" + png_chunk(b"IHDR", ihdr) + png_chunk(b"IDAT", idat) + png_chunk(b"IEND", b"")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(png)


def main() -> None:
    out_dir = Path(__file__).resolve().parent.parent / "src-tauri" / "icons"
    specs = [
        ("32x32.png", 32, APP_GRID, True),
        ("128x128.png", 128, APP_GRID, True),
        ("128x128@2x.png", 256, APP_GRID, True),
        ("icon.png", 512, APP_GRID, True),
        ("tray.png", 32, TRAY_GRID, False),
    ]
    for name, size, grid, opaque in specs:
        dest = out_dir / name
        write_rgba_png(dest, size, grid, opaque)
        print(f"wrote {dest} ({size}x{size})")


if __name__ == "__main__":
    main()
