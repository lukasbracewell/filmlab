"""Export the demo images shipped with the app.

The photographs come from scikit-image's sample data (public domain / CC0).
The lab chart is generated here at a high resolution so grain, halation and
the enlarger's edge effects are visible when zoomed in.
"""
from __future__ import annotations

from pathlib import Path

import numpy as np
import skimage.data as sample_data
from PIL import Image

OUT = Path(__file__).resolve().parent.parent / "public" / "samples"

PHOTOS = {
    "astronaut": ("Astronaut", "NASA, public domain (scikit-image)"),
    "coffee": ("Coffee", "scikit-image sample data, public domain"),
    "rocket": ("Rocket", "SpaceX, public domain (scikit-image)"),
    "chelsea": ("Cat", "scikit-image sample data, CC0"),
}


def srgb_to_linear(x):
    x = np.asarray(x, dtype=float)
    return np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4)


def linear_to_srgb(x):
    x = np.clip(np.asarray(x, dtype=float), 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - 0.055)


# The 24 ColorChecker patches, sRGB 8-bit (Babel Average values).
CHECKER = [
    (115, 82, 68), (194, 150, 130), (98, 122, 157), (87, 108, 67),
    (133, 128, 177), (103, 189, 170), (214, 126, 44), (80, 91, 166),
    (193, 90, 99), (94, 60, 108), (157, 188, 64), (224, 163, 46),
    (56, 61, 150), (70, 148, 73), (175, 54, 60), (231, 199, 31),
    (187, 86, 149), (8, 133, 161), (243, 243, 242), (200, 200, 200),
    (160, 160, 160), (122, 122, 121), (85, 85, 85), (52, 52, 52),
]


def lab_chart(width=2400, height=1600) -> np.ndarray:
    """A synthetic bench scene: colour patches, a grey wedge, fine detail and
    two blown-out sources for halation to bloom around."""
    y, x = np.mgrid[0:height, 0:width]
    u = x / width
    v = y / height

    # Backdrop: a soft vertical gradient in linear light.
    img = np.zeros((height, width, 3))
    img[..., 0] = 0.05 + 0.10 * v
    img[..., 1] = 0.055 + 0.11 * v
    img[..., 2] = 0.07 + 0.13 * v

    # ColorChecker, 6 x 4, upper left.
    px, py = int(width * 0.06), int(height * 0.10)
    cell = int(width * 0.072)
    gap = int(cell * 0.10)
    for i, rgb in enumerate(CHECKER):
        r, c = divmod(i, 6)
        x0 = px + c * (cell + gap)
        y0 = py + r * (cell + gap)
        img[y0:y0 + cell, x0:x0 + cell] = srgb_to_linear(np.array(rgb) / 255)

    # A 12-step grey wedge running well past diffuse white.
    wy0 = int(height * 0.72)
    wy1 = int(height * 0.84)
    steps = 12
    for i in range(steps):
        x0 = px + int(i * (width * 0.5 - px) / steps)
        x1 = px + int((i + 1) * (width * 0.5 - px) / steps)
        img[wy0:wy1, x0:x1] = 0.002 * (3.0 / 0.002) ** (i / (steps - 1))

    # Fine radial zone plate — shows what grain and the couplers do to detail.
    cx, cy = width * 0.78, height * 0.72
    rr = np.hypot(x - cx, y - cy)
    ring = 0.5 + 0.5 * np.cos(rr * rr * 0.0008)
    mask = rr < width * 0.14
    img[mask] = (0.18 * ring[mask])[:, None]

    # Two clipped highlights: a warm practical and a cool one.
    for cx, cy, radius, tint, gain in (
        (width * 0.74, height * 0.24, width * 0.030, (1.0, 0.78, 0.45), 60.0),
        (width * 0.90, height * 0.38, width * 0.018, (0.7, 0.85, 1.0), 25.0),
    ):
        d2 = ((x - cx) ** 2 + (y - cy) ** 2) / radius**2
        falloff = np.exp(-d2 * 1.4)
        img += gain * falloff[..., None] * np.array(tint)

    return linear_to_srgb(img)


USER_PHOTO = {"id": "photo", "title": "Forest", "credit": "user photo",
              "file": "photo.jpg"}


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    manifest = []
    # Kept as-is if it is already in place; regenerate it with
    # tools/import_photo.py if the source ever changes.
    if (OUT / USER_PHOTO["file"]).exists():
        manifest.append(USER_PHOTO)
    for key, (title, credit) in PHOTOS.items():
        array = getattr(sample_data, key)()[..., :3]
        Image.fromarray(array).save(OUT / f"{key}.jpg", quality=94)
        manifest.append({"id": key, "title": title, "credit": credit,
                         "file": f"{key}.jpg"})

    chart = (lab_chart() * 255 + 0.5).astype(np.uint8)
    Image.fromarray(chart).save(OUT / "labchart.jpg", quality=92)
    manifest.insert(0, {"id": "labchart", "title": "Lab chart",
                        "credit": "generated — ColorChecker, grey wedge, zone plate, blown highlights",
                        "file": "labchart.jpg"})

    (OUT / "index.json").write_text(__import__("json").dumps(manifest))
    print("samples ->", OUT)
