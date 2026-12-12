import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONT_PATH = os.path.join(ROOT, "public", "VonwaonBitmap-16px.ttf")
OUT_DIR = os.path.join(ROOT, "public", "fonts")

FONT_SIZE = 16
CELL = 20
COLS = 32
PAD = 2

CUSTOM_GLYPHS = {
    0x00B7: (["####", "####"], 4, 6, 8),
    0x2014: (["############", "############"], 2, 7, 16),
    0x2212: (["########", "########"], 4, 7, 16),
    0x2726: (["...#...", "...#...", "..###..", "#######", "..###..", "...#...", "...#..."], 5, 4, 16),
}


def extract_charset():
    chars = set()
    sources = []
    for directory, _, files in os.walk(os.path.join(ROOT, "src")):
        for name in files:
            if name.endswith((".ts", ".js")):
                sources.append(os.path.join(directory, name))
    sources.append(os.path.join(ROOT, "index.html"))
    for path in sources:
        with open(path, encoding="utf-8") as f:
            for ch in f.read():
                code = ord(ch)
                if 0x20 <= code <= 0x7E or code >= 0xA0:
                    chars.add(ch)
    return sorted(chars, key=ord)


def is_missing(font, ch, notdef):
    probe = Image.new("L", (24, 24), 0)
    ImageDraw.Draw(probe).text((2, 2), ch, font=font, fill=255)
    return probe.tobytes() == notdef


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    chars = extract_charset()

    font = ImageFont.truetype(FONT_PATH, FONT_SIZE)
    ascent, descent = font.getmetrics()
    line_height = ascent + descent

    notdef_probe = Image.new("L", (24, 24), 0)
    ImageDraw.Draw(notdef_probe).text((2, 2), chr(0x10FFFF), font=font, fill=255)
    notdef = notdef_probe.tobytes()

    rows = (len(chars) + COLS - 1) // COLS
    atlas_w = COLS * CELL + PAD * 2
    atlas_h = rows * CELL + PAD * 2
    atlas = Image.new("RGBA", (atlas_w, atlas_h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(atlas)

    glyphs = {}
    fixed = []
    for i, ch in enumerate(chars):
        col, row = i % COLS, i // COLS
        ox = PAD + col * CELL
        oy = PAD + row * CELL
        code = ord(ch)

        if is_missing(font, ch, notdef):
            custom = CUSTOM_GLYPHS.get(code)
            if custom is None:
                fixed.append(f"U+{code:04X}")
                continue
            bitmap, xoffset, yoffset, advance = custom
            for y, line in enumerate(bitmap):
                for x, pixel in enumerate(line):
                    if pixel == "#":
                        draw.point((ox + xoffset + x, oy + yoffset + y), fill=(255, 255, 255, 255))
            gw, gh = len(bitmap[0]), len(bitmap)
            glyphs[str(code)] = {
                "x": ox + xoffset, "y": oy + yoffset,
                "width": gw, "height": gh,
                "xoffset": xoffset, "yoffset": yoffset,
                "xadvance": advance, "page": 0, "chnl": 0,
            }
            continue

        bbox = font.getbbox(ch)
        draw.text((ox, oy), ch, font=font, fill=(255, 255, 255, 255))

        gw = max(1, bbox[2] - bbox[0])
        gh = max(1, bbox[3] - bbox[1])
        advance = int(round(font.getlength(ch)))
        glyphs[str(code)] = {
            "x": ox + bbox[0], "y": oy + bbox[1],
            "width": gw, "height": gh,
            "xoffset": bbox[0], "yoffset": bbox[1],
            "xadvance": advance, "page": 0, "chnl": 0,
        }

    atlas_path = os.path.join(OUT_DIR, "vonwaon.png")
    fnt_path = os.path.join(OUT_DIR, "vonwaon.fnt")
    atlas.save(atlas_path)

    lines = [
        '<?xml version="1.0"?>',
        '<font>',
        f'  <info face="Vonwaon" size="{FONT_SIZE}" bold="0" italic="0" charset="" unicode="1" stretchH="100" smooth="0" aa="0" padding="0,0,0,0" spacing="0,0" />',
        f'  <common lineHeight="{line_height}" base="{ascent}" scaleW="{atlas_w}" scaleH="{atlas_h}" pages="1" packed="0" alphaChnl="0" redChnl="4" greenChnl="4" blueChnl="4" />',
        '  <pages><page id="0" file="vonwaon.png" /></pages>',
        f'  <chars count="{len(glyphs)}">',
    ]
    for code, g in glyphs.items():
        lines.append(
            f'    <char id="{code}" x="{g["x"]}" y="{g["y"]}" width="{g["width"]}" height="{g["height"]}" '
            f'xoffset="{g["xoffset"]}" yoffset="{g["yoffset"]}" xadvance="{g["xadvance"]}" page="0" chnl="0" />'
        )
    lines += ['  </chars>', '</font>']
    with open(fnt_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))

    if fixed:
        print("no glyph (skipped):", " ".join(fixed))
    print(f"baked {len(glyphs)} glyphs -> {atlas_w}x{atlas_h}")
    print(f"  {atlas_path}")
    print(f"  {fnt_path}")


if __name__ == "__main__":
    main()
