# filmlab

A browser port of [spektrafilm](https://github.com/andreavolpato/spektrafilm), Andrea
Volpato's physically-based analog photography pipeline — the same engine
[vkdt's `filmsim` module](https://jo.dreggn.org/vkdt/src/pipe/modules/filmsim/readme.html)
uses. It runs entirely on the client: no server, no upload, no WASM.

![](./media/demo0.png)

The point is not "a film look". It is to make the *chain* inspectable. Every stage
between the scene and the finished print renders on its own, with the measured data
behind it plotted next to the controls that change it, so you can watch a photograph
turn into an orange-mask negative, then into paper exposure under an enlarger, then
back into a positive.

```
scene light → spectra → film layer exposures → silver + dye densities
            → enlarger light through the negative → paper layer exposures
            → paper dye densities → light to the eye → XYZ → sRGB
```

## Running it

```sh
npm install
npm run dev
```

The baked data (`public/data`) and the sample images (`public/samples`) are checked in,
so a fresh clone runs without touching Python.

## The seven stages

| # | Stage | What happens |
|---|-------|--------------|
| 1 | Original scene | The image, decoded to linear light. Everything downstream treats it as radiance on the film plane. |
| 2 | Camera | Center-weighted metering onto the emulsion's 0.184 midgray; optional lens blur. |
| 3 | Film exposure | Each pixel becomes a smooth reflectance spectrum (Hanatos 2025 upsampling) integrated against the stock's measured spectral sensitivities. Halation and in-emulsion scatter spread bright light sideways. |
| 4 | Film development | D-logE curves map exposure to cyan/magenta/yellow dye densities; DIR couplers diffuse inhibitor between layers and sideways; grain. The preview is the developed negative. |
| 5 | Enlarger | Tungsten-halogen light through a dichroic C/M/Y head, through the negative's dyes, onto the paper's own spectral sensitivities. |
| 6 | Paper development | The paper's fitted sub-layer CDFs turn the low-contrast negative back into a positive. |
| 7 | Viewing the print | Transmittance under a viewing illuminant, integrated against the CIE 1931 observer, converted to sRGB with veiling glare and OkLch gamut compression. |

Keyboard: <kbd>1</kbd>–<kbd>7</kbd> jump between stages, <kbd>c</kbd> toggles the split
comparison against the previous stage. Scroll to zoom, drag to pan; past 2× the viewer
switches to nearest-neighbour so you can pixel-peep grain and the couplers' edge effects.

## Things worth trying

- **Turn DIR couplers off** (stage 4). Most of colour negative's saturation and edge
  crispness comes from that one mechanism; without it the print goes flat and hazy.
- **Push the magenta filter ±20cc** (stage 5) and watch the printing light's spectrum
  change shape in the plot as the print goes green or magenta.
- **Compare stage 3 against stage 2.** They look nearly identical — that is the honest
  answer. The film's spectral response is doing subtle work, not dramatic work.
- **Raise the working resolution and drop the film format** (stages 1 and 2) until the
  grain shows. Grain is sized in micrometres; it only appears once enough pixels cover
  the frame, exactly as it only appears in a big enough enlargement.
- **Load the lab chart** and zoom into the blown highlights to see halation, or the
  zone plate to see what the couplers do to fine detail.

## How faithful is it?

The port is checked numerically against upstream. `tools/reference.py` runs spektrafilm
on a fixed 48-patch chart (grey ramp, primaries and secondaries at three exposures, skin
/ foliage / sky), `tools/validate.ts` runs the same chart through this engine, and the
two are diffed in linear sRGB with spatial and stochastic effects disabled:

```
kodak_portra_400  -> kodak_portra_endura               max 1.20e-4  mean 1.6e-5
kodak_ektar_100   -> kodak_supra_endura                max 1.25e-4  mean 1.7e-5
fujifilm_c200     -> fujifilm_crystal_archive_typeii   max 1.29e-4  mean 1.8e-5
kodak_vision3_500t-> kodak_2383                        max 1.21e-4  mean 1.7e-5
kodak_gold_200    -> kodak_endura_premier              max 1.22e-4  mean 2.0e-5
```

Max error is about 1/30 of an 8-bit level — float32 accumulation, not a modelling
difference.

### Where it deliberately differs

- **Gaussian blurs** use the three-box-pass approximation instead of a true kernel, so
  halation, coupler diffusion and grain blur are O(1) per pixel regardless of radius.
- **Grain** draws from the Gaussian limit of the compound Poisson-binomial rather than
  sampling each distribution. Thinning a Poisson by a Binomial is exactly Poisson, and
  at any working resolution the rate is in the thousands, where the limit is
  indistinguishable. Multi-sublayer grain and micro-structure clumping are not ported.
- **Output gamut compression** uses upstream's `oklch` algorithm rather than its
  `cam16ucs` default — same Reinhard knee and lightness roll-off, cheaper per pixel.
- **Diffusion filters** (Black Pro-Mist and friends), preflash, and the scanner's
  black/white level correction are not ported.

Everything else — the spectral upsampling and its input gamut compression, the erf4
bandpass, DIR couplers including the pre-coupler curve inversion, the enlarger's
dichroic wedges and midgray normalisation, the print curve morph, glare — follows
upstream's math.

## Layout

```
src/lib/engine/     the simulation, framework-free and worker-safe
  spectral.ts       chromaticity -> spectrum -> layer exposure, as a 2D LUT
  curves.ts         D-logE interpolation
  couplers.ts       DIR couplers: matrix, pre-coupler curves, diffusion
  grain.ts          silver-halide grain
  morph.ts          print curves as fitted sub-layer CDFs
  gamut.ts          input (spectral locus) and output (OkLch) compression
  lut3d.ts          the two spectral stages, baked into cubes
  pipeline.ts       stage orchestration + per-stage previews
src/lib/worker/     off-thread driver
src/lib/ui/         Svelte components
tools/              asset baking and the validation harness
public/data/        baked profiles, spectra, illuminants
```

## Regenerating the data

Needs a checkout of spektrafilm in `tmp/spektrafilm` and a virtualenv with
`colour-science`:

```sh
git clone --depth 1 https://github.com/andreavolpato/spektrafilm.git tmp/spektrafilm
python3 -m venv tmp/venv && tmp/venv/bin/pip install colour-science numpy scipy pillow
npm run bake                       # public/data
tmp/venv/bin/python tools/bake_samples.py   # public/samples
```

To re-run the validation you also need spektrafilm itself, which requires Python 3.13:

```sh
uv venv --python 3.13 tmp/venv313
VIRTUAL_ENV=tmp/venv313 uv pip install -e tmp/spektrafilm
npm run validate > tmp/js.json
tmp/venv313/bin/python tools/reference.py > tmp/py.json
```

`public/data/spectra-lut.f16` is the 192×192×81 irradiance-spectrum LUT, shipped as
raw float16 (5.7 MB). Per-film response LUTs are collapsed out of it in the browser at
load time, which keeps every profile's sensitivity curve live and editable.

## Credits and licence

The physics, the profiles and the spectral LUT are Andrea Volpato's work; the profiles
are CC BY-SA 4.0 and carry their own attribution in `public/data/profiles`. The
spectral upsampling LUT comes from Johannes Hanika. See
[spektrafilm](https://github.com/andreavolpato/spektrafilm) for the original, which is
where any real work on the model should go.

Sample images: `astronaut` and `rocket` are public domain (NASA / SpaceX), `coffee` and
`chelsea` are scikit-image sample data, and the lab chart is generated by
`tools/bake_samples.py`.
