"""Generate PWA and Android mipmap/adaptive launcher icons from resources/icon-source.jpg."""
import pathlib
from PIL import Image, ImageDraw

SPECS = [
    ("mdpi", 48, 108),
    ("hdpi", 72, 162),
    ("xhdpi", 96, 216),
    ("xxhdpi", 144, 324),
    ("xxxhdpi", 192, 432),
]


def make_round(img: Image.Image) -> Image.Image:
    size = img.size[0]
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, size - 1, size - 1), fill=255)
    out = img.copy()
    out.putalpha(mask)
    return out


def main() -> None:
    src = Image.open("resources/icon-source.jpg").convert("RGBA")

    # PWA icons
    src.resize((192, 192), Image.Resampling.LANCZOS).save("public/icon-192.png")
    src.resize((512, 512), Image.Resampling.LANCZOS).save("public/icon-512.png")

    # Android mipmap + adaptive foreground icons
    for density, legacy_px, fg_px in SPECS:
        out_dir = pathlib.Path(f"resources/android/res/mipmap-{density}")
        out_dir.mkdir(parents=True, exist_ok=True)

        legacy = src.resize((legacy_px, legacy_px), Image.Resampling.LANCZOS)
        legacy.save(out_dir / "ic_launcher.png")
        make_round(legacy).save(out_dir / "ic_launcher_round.png")

        # Adaptive icon foreground (padded slightly so safe zone 66% keeps entire clef + bow centered)
        fg_canvas = Image.new("RGBA", (fg_px, fg_px), (24, 81, 63, 255))
        inner_px = round(fg_px * 0.84)
        inner = src.resize((inner_px, inner_px), Image.Resampling.LANCZOS)
        offset = (fg_px - inner_px) // 2
        fg_canvas.paste(inner, (offset, offset))
        fg_canvas.save(out_dir / "ic_launcher_foreground.png")

    print("Generated PWA and Android mipmap icons successfully.")


if __name__ == "__main__":
    main()
