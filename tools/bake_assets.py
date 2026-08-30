"""Bake spektrafilm data into static assets for the browser app.

Reads the upstream spektrafilm checkout (tmp/spektrafilm) and writes
compact JSON + binary blobs into public/data/.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import scipy.interpolate
import scipy.special
import colour

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "tmp" / "spektrafilm" / "src" / "spektrafilm"
OUT = ROOT / "public" / "data"

SHAPE = colour.SpectralShape(380, 780, 5)
WL = SHAPE.wavelengths  # 81 samples

# Film stocks we expose in the demo (film first, then print papers).
FILM_STOCKS = [
    "kodak_portra_400",
    "kodak_portra_160",
    "kodak_portra_800",
    "kodak_gold_200",
    "kodak_ektar_100",
    "kodak_ultramax_400",
    "kodak_vision3_250d",
    "kodak_vision3_500t",
    "fujifilm_c200",
    "fujifilm_pro_400h",
    "fujifilm_xtra_400",
    "kodak_portra_endura",
    "kodak_supra_endura",
    "kodak_endura_premier",
    "kodak_ultra_endura",
    "kodak_ektacolor_edge",
    "fujifilm_crystal_archive_typeii",
    "kodak_2383",
]


def r(a, nd=6):
    """Round nested float data for compact JSON."""
    return np.round(np.asarray(a, dtype=float), nd).tolist()


# ---------------------------------------------------------------- illuminants

def blackbody(temp: float) -> np.ndarray:
    v = colour.colorimetry.blackbody_spectral_radiance(WL * 1e-9, temp)
    return np.asarray(v, dtype=float)


def load_csv_filter(path: Path, percent=False) -> np.ndarray:
    data = np.loadtxt(path, delimiter=",")
    idx = np.unique(data[:, 0], return_index=True)[1]
    data = data[idx, :]
    scale = 100.0 if percent else 1.0
    return scipy.interpolate.Akima1DInterpolator(data[:, 0], data[:, 1] / scale)(WL)


def normalize(sd: np.ndarray) -> np.ndarray:
    return sd / (np.sum(sd) / WL.size)


def standard_illuminant(name: str) -> np.ndarray:
    kg3 = load_csv_filter(SRC / "data/filters/heat_absorbing/schott/KG3.csv")
    if name == "TH-KG3":
        v = blackbody(3400.0) * np.nan_to_num(kg3)
    elif name == "TH-KG3-L":
        lens = load_csv_filter(
            SRC / "data/filters/lens_transmission/canon/canon_24_f28_is.csv", percent=True
        )
        v = blackbody(3400.0) * np.nan_to_num(kg3) * np.nan_to_num(lens)
    elif name.startswith("BB"):
        v = blackbody(float(name[2:]))
    elif name in ("T", "K75P"):
        source = {"T": "Incandescent", "K75P": "Kinoton 75P"}[name]
        v = np.asarray(colour.SDS_LIGHT_SOURCES[source].copy().align(SHAPE).values, dtype=float)
    else:
        v = np.asarray(colour.SDS_ILLUMINANTS[name].copy().align(SHAPE).values, dtype=float)
    return normalize(v)


def custom_dichroics(edges=(516, 500, 610, 607), transitions=(12, 8, 8, 8)) -> np.ndarray:
    """model.color_filters.create_combined_dichroic_filter — CMY columns."""
    d = np.zeros((WL.size, 3))
    d[:, 2] = scipy.special.erf((WL - edges[0]) / transitions[0])
    lo = WL <= 550
    d[lo, 1] = -scipy.special.erf((WL[lo] - edges[1]) / transitions[1])
    d[~lo, 1] = scipy.special.erf((WL[~lo] - edges[2]) / transitions[2])
    d[:, 0] = -scipy.special.erf((WL - edges[3]) / transitions[3])
    return d / 2 + 0.5


# ---------------------------------------------------------------- main bake

def bake_common():
    cmfs = colour.MSDS_CMFS["CIE 1931 2 Degree Standard Observer"].copy().align(SHAPE)
    # Every illuminant a profile or the enlarger head can name, plus a few
    # blackbodies for the viewing-light control.
    names = ("D50", "D55", "D65", "D75", "TH-KG3", "TH-KG3-L", "T", "K75P",
             "BB2700", "BB3400", "BB5000")
    illuminants = {n: standard_illuminant(n) for n in names}
    # xy chromaticity of each illuminant under the 2-deg observer, exactly as
    # spectral_upsampling._illuminant_to_xy computes it.
    illu_xy = {}
    for n, sd in illuminants.items():
        xyz = np.array([np.sum(sd * cmfs.values[:, i]) for i in range(3)])
        illu_xy[n] = (xyz[:2] / xyz.sum()).tolist()

    common = {
        "wavelengths": r(WL, 1),
        "cmfs": r(cmfs.values, 8),
        "illuminants": {n: r(v, 6) for n, v in illuminants.items()},
        "illuminantXy": {n: r(v, 8) for n, v in illu_xy.items()},
        "dichroics": r(custom_dichroics(), 8),
    }
    (OUT / "common.json").write_text(json.dumps(common))
    return common


def bake_spectra_lut():
    lut = np.load(SRC / "data/luts/spectral_upsampling/irradiance_xy_tc.npy")
    assert lut.dtype == np.float16 and lut.shape[2] == WL.size, lut.shape
    (OUT / "spectra-lut.f16").write_bytes(lut.tobytes())
    return lut.shape


def bake_profiles():
    index = []
    (OUT / "profiles").mkdir(parents=True, exist_ok=True)
    for stock in FILM_STOCKS:
        raw = json.loads((SRC / "data/profiles" / f"{stock}.json").read_text())
        info, data = raw["info"], raw["data"]

        # Upstream leaves NaN in the spectral density tables outside the
        # measured window; `density_to_light` turns the resulting NaN into
        # zero transmitted light. Encode that as an opaque base density so
        # the browser never has to carry NaN through the hot path.
        channel_density = np.asarray(data["channel_density"], dtype=float)
        base_density = np.asarray(data["base_density"], dtype=float)
        dead_band = np.isnan(channel_density).any(axis=1) | np.isnan(base_density)
        channel_density = np.nan_to_num(channel_density, nan=0.0)
        base_density = np.nan_to_num(base_density, nan=0.0)
        base_density[dead_band] = 1000.0
        out = {
            "info": {
                "stock": info["stock"],
                "name": info["name"],
                "type": info["type"],
                "stage": info["stage"],
                "antihalation": info.get("antihalation", "no"),
                "use": info.get("use", "still"),
                "targetPrint": info.get("target_print"),
                "referenceIlluminant": info["reference_illuminant"],
                "viewingIlluminant": info["viewing_illuminant"],
            },
            "data": {
                "logSensitivity": r(np.nan_to_num(data["log_sensitivity"], nan=-30.0), 5),
                "channelDensity": r(channel_density, 6),
                "baseDensity": r(base_density, 6),
                "logExposure": r(data["log_exposure"], 5),
                "densityCurves": r(data["density_curves"], 5),
                "hanatosWindowParams": r(data["hanatos2025_adaptation_window_params"], 6),
                # The fitted sum-of-normal-CDFs the print stage develops
                # against (spektrafilm evaluates the model, not the table).
                "densityCurvesModel": {
                    "centers": r(data["density_curves_model"]["centers"], 8),
                    "amplitudes": r(data["density_curves_model"]["amplitudes"], 8),
                    "sigmas": r(data["density_curves_model"]["sigmas"], 8),
                },
            },
        }
        text = json.dumps(out)
        if "NaN" in text or "Infinity" in text:
            raise ValueError(f"{stock}: non-finite value survived the bake")
        (OUT / "profiles" / f"{stock}.json").write_text(text)
        index.append({
            "stock": info["stock"],
            "name": info["name"],
            "stage": info["stage"],
            "type": info["type"],
            "targetPrint": info.get("target_print"),
        })
    (OUT / "profiles" / "index.json").write_text(json.dumps(index))
    return index


def bake_neutral_filters():
    src = json.loads((SRC / "data/filters/neutral_print_filters.json").read_text())
    (OUT / "neutral-filters.json").write_text(json.dumps(src))


if __name__ == "__main__":
    if not SRC.exists():
        sys.exit(f"spektrafilm checkout not found at {SRC}")
    OUT.mkdir(parents=True, exist_ok=True)
    bake_common()
    print("spectra lut", bake_spectra_lut())
    idx = bake_profiles()
    bake_neutral_filters()
    print(f"baked {len(idx)} profiles ->", OUT)
