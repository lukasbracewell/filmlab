"""Import a photo as the app's default sample.

    tmp/venv313/bin/python tools/import_photo.py "~/Downloads/IMG_1285.JPG"

Resizes to 2400 px on the long edge — enough to pixel-peep grain and
halation without shipping a 3 MB asset — and honours the EXIF orientation.
"""
from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image, ImageOps

OUT = Path(__file__).resolve().parent.parent / "public" / "samples" / "photo.jpg"

if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    source = Path(sys.argv[1]).expanduser()
    image = ImageOps.exif_transpose(Image.open(source)).convert("RGB")
    image.thumbnail((2400, 2400), Image.LANCZOS)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    image.save(OUT, quality=92, subsampling=1)
    print(f"{source} -> {OUT} {image.size}")
