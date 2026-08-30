"""Run upstream spektrafilm on the same test chart as tools/validate.ts.

Emits linear sRGB so the two can be diffed without the transfer function in
the way. Requires tmp/venv313 (python 3.13 + spektrafilm installed).
"""
from __future__ import annotations

import json
import sys

import numpy as np

from spektrafilm.runtime.params_builder import digest_params, init_params
from spektrafilm.runtime.process import Simulator
from spektrafilm.utils.gamut_compression import OutputGamutCompressSpec

RAMP = [0.002, 0.01, 0.03, 0.07, 0.12, 0.184, 0.28, 0.45, 0.7, 1.0, 1.6, 3.0]
HUES = [
    (1, 0, 0), (0, 1, 0), (0, 0, 1), (1, 1, 0), (0, 1, 1), (1, 0, 1),
    (0.8, 0.35, 0.25), (0.35, 0.5, 0.2), (0.15, 0.25, 0.6),
    (0.9, 0.75, 0.5), (0.05, 0.08, 0.12), (0.6, 0.05, 0.02),
]
SCALES = [0.05, 0.184, 0.7]


def test_chart() -> np.ndarray:
    image = np.zeros((4, len(RAMP), 3))
    image[0, :, :] = np.array(RAMP)[:, None]
    for row, scale in enumerate(SCALES, start=1):
        for x, hue in enumerate(HUES):
            image[row, x, :] = np.array(hue) / max(hue) * scale
    return image


def build_params(film: str, paper: str):
    params = init_params(film_profile=film, print_profile=paper)
    params.io.input_color_space = "sRGB"
    params.io.input_cctf_decoding = False
    params.io.output_color_space = "sRGB"
    params.io.output_cctf_encoding = False
    params.io.output_gamut_compress = OutputGamutCompressSpec(algorithm="oklch")
    params.camera.auto_exposure = False
    params.camera.film_format_mm = 35.0
    params.debug.deactivate_spatial_effects = True
    params.debug.deactivate_stochastic_effects = True
    params.settings.use_enlarger_lut = False
    params.settings.use_scanner_lut = False
    return digest_params(params)


if __name__ == "__main__":
    film = sys.argv[1] if len(sys.argv) > 1 else "kodak_portra_400"
    paper = sys.argv[2] if len(sys.argv) > 2 else "kodak_portra_endura"
    params = build_params(film, paper)
    out = Simulator(params).process(test_chart())
    print(json.dumps({
        "width": out.shape[1],
        "height": out.shape[0],
        "neutral": [
            params.enlarger.c_filter_neutral,
            params.enlarger.m_filter_neutral,
            params.enlarger.y_filter_neutral,
        ],
        "rgb": np.round(out.reshape(-1), 6).tolist(),
    }))


def taps(film: str = "kodak_portra_400", paper: str = "kodak_portra_endura") -> dict:
    """Same chart, collected at each internal tap."""
    from spektrafilm.runtime.pipeline import SimulationPipeline
    params = build_params(film, paper)
    image = test_chart()
    out = {}
    for name in ("log_e_film", "cmy_film", "log_e_print", "cmy_print"):
        pipeline = SimulationPipeline(params)
        out[name] = np.round(
            np.asarray(pipeline.process(image, collect=name)).reshape(-1), 6
        ).tolist()
    return out
