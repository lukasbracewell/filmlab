<script lang="ts">
  import { STAGE_META } from '../engine/defaults';
  import type { Lab } from '../state.svelte';
  import Choice from './Choice.svelte';
  import Group from './Group.svelte';
  import Plot from './Plot.svelte';
  import Slider from './Slider.svelte';
  import Switch from './Switch.svelte';
  import {
    CMY_COLORS,
    RGB_COLORS,
    characteristicSeries,
    couplerMatrix,
    dyeSeries,
    enlargerSeries,
    paperCurveSeries,
    sensitivitySeries,
    windowSeries,
  } from './plots.svelte';


  interface Props {
    lab: Lab;
    mobile?: boolean;
  }
  let { lab, mobile = false }: Props = $props();

  const meta = $derived(STAGE_META.find((s) => s.id === lab.activeStage)!);
  const p = $derived(lab.params);
  const film = $derived(lab.filmProfile);
  const paper = $derived(lab.paperProfile);
  const common = $derived(lab.common);

  const VISIBLE_TICKS = [400, 500, 600, 700];

  /** Every control funnels through here so one debounce covers them all. */
  const set = (mutate: () => void) => {
    mutate();
    lab.render();
  };

  const stockOptions = (entries: { stock: string; name: string }[]) =>
    entries.map((e) => ({ value: e.stock, label: e.name }));

  const illuminantOptions = $derived(
    lab.illuminants.map((name) => ({
      value: name,
      label:
        name === 'TH-KG3'
          ? 'Tungsten halogen + KG3 (enlarger)'
          : name === 'TH-KG3-L'
            ? 'Tungsten halogen + KG3 + lens'
            : name === 'T'
              ? 'Incandescent'
              : name === 'K75P'
                ? 'Kinoton 75P projector'
                : name.startsWith('BB')
                  ? `Blackbody ${name.slice(2)} K`
                  : name,
    })),
  );

  /** Set every component of a per-channel triple at once. */
  function triple(target: [number, number, number], value: number) {
    target[0] = value;
    target[1] = value;
    target[2] = value;
  }
</script>

<aside class:mobile>
  <header>
    <h2>{meta.title}</h2>
    <p>{meta.blurb}</p>
  </header>

  <div class="scroll">
    {#if lab.activeStage === 'input'}
      {#if !mobile}<Group title="Source image">
        <div class="samples">
          {#each lab.samples as sample (sample.id)}
            <button
              class="sample"
              class:on={lab.sourceName === sample.title}
              onclick={() => lab.openSample(sample)}
              title={sample.credit}
            >
              {sample.title}
            </button>
          {/each}
        </div>
        <label class="upload">
          <input
            type="file"
            accept="image/*,.dng,.cr2,.cr3,.crw,.nef,.nrw,.arw,.sr2,.srf,.raf,.rw2,.rwl,.orf,.ori,.pef,.srw,.iiq,.3fr,.fff,.mrw,.x3f,.mos,.mef,.erf,.kdc,.dcr"
            onchange={(e) => {
              const file = e.currentTarget.files?.[0];
              if (file) lab.openFile(file);
            }}
          />
          Open a photo or RAW…
        </label>
      </Group>{/if}

      <Group title="Working resolution" note={mobile ? undefined : "The film's grain, halation and coupler diffusion are sized in micrometres, so they scale with how many pixels cover the 35 mm frame."}>
        <Slider
          label="Long edge"
          value={p.workingSize}
          min={320}
          max={2400}
          step={20}
          unit=" px"
          reset={1100}
          onchange={(v) => set(() => (p.workingSize = v))}
        />
        <Slider
          label="Spectral LUT grid"
          value={p.lutResolution}
          min={0}
          max={64}
          step={4}
          hint="0 evaluates all 81 wavelengths per pixel — exact, but slow."
          reset={40}
          onchange={(v) => set(() => (p.lutResolution = v))}
        />
      </Group>
    {/if}

    {#if lab.activeStage === 'camera'}
      <Group title="Exposure">
        <Switch
          label="Auto exposure"
          checked={p.camera.autoExposure}
          hint="Center-weighted metering onto the emulsion's 0.184 midgray."
          onchange={(v) => set(() => (p.camera.autoExposure = v))}
        />
        <Slider
          label="Exposure compensation"
          value={p.camera.exposureEv}
          min={-4}
          max={4}
          step={0.05}
          unit=" EV"
          reset={0}
          hint="Negative film holds highlights and blocks up in the shadows — push it either way and watch which end gives first."
          onchange={(v) => set(() => (p.camera.exposureEv = v))}
        />
      </Group>
      <Group title="Format and lens" note={mobile ? undefined : "Format sets how many micrometres one pixel covers, which drives every spatial effect downstream."}>
        <Slider
          label="Film format"
          value={p.camera.filmFormatMm}
          min={8}
          max={120}
          step={1}
          unit=" mm"
          reset={35}
          onchange={(v) => set(() => (p.camera.filmFormatMm = v))}
        />
        <Slider
          label="Lens blur"
          value={p.camera.lensBlurUm}
          min={0}
          max={40}
          step={0.5}
          unit=" µm"
          reset={0}
          onchange={(v) => set(() => (p.camera.lensBlurUm = v))}
        />
        <p class="readout mono">
          1 px = {lab.pixelSizeUm.toFixed(1)} µm on film
        </p>
      </Group>
    {/if}

    {#if lab.activeStage === 'filmExposure'}
      <Group title="Film stock">
        <Choice
          label="Emulsion"
          value={p.film.stock}
          options={stockOptions(lab.filmStocks)}
          onchange={(v) => lab.setFilm(v)}
        />
        {#if film && common}
          {#if !mobile}<Plot
            series={sensitivitySeries(film, common.wavelengths)}
            xLabel="wavelength (nm)"
            yLabel="log sensitivity"
            xTicks={VISIBLE_TICKS}
            xRange={[380, 720]}
            yRange={[-4, 0.5]}
            caption="What each silver-halide layer actually responds to. These overlap heavily — which is why the simulation has to work in spectra, not in RGB."
          />{/if}
          {#if !mobile}<div class="legend">
            <span style="--c:{RGB_COLORS[0]}">red layer</span>
            <span style="--c:{RGB_COLORS[1]}">green layer</span>
            <span style="--c:{RGB_COLORS[2]}">blue layer</span>
          </div>{/if}
        {/if}
      </Group>

      {#if film && common}
        {#if !mobile}<Group title="Bandpass window" open={false}>
          {#if !mobile}<Plot
            series={windowSeries(film, common.wavelengths)}
            xLabel="wavelength (nm)"
            yLabel="transmittance"
            xTicks={VISIBLE_TICKS}
            xRange={[380, 780]}
            yRange={[0, 1.05]}
            caption="A UV and an IR edge fitted per stock, folded into the sensitivities and renormalised so the film's white balance is untouched."
          />{/if}
        </Group>{/if}
      {/if}

      <Group
        title="Halation"
        note={mobile ? undefined : "Light that punches through the emulsion, bounces off the film base and comes back — reddest first, because the anti-halation layer absorbs it least."}
      >
        <Switch
          label="Active"
          checked={p.film.halation.active}
          onchange={(v) => set(() => (p.film.halation.active = v))}
        />
        <Slider
          label="Back-reflection amount"
          value={p.film.halation.halationAmount}
          min={0}
          max={8}
          step={0.05}
          reset={1}
          onchange={(v) => set(() => (p.film.halation.halationAmount = v))}
        />
        <Slider
          label="Back-reflection radius"
          value={p.film.halation.halationSpatialScale}
          min={0.1}
          max={6}
          step={0.05}
          reset={1}
          onchange={(v) => set(() => (p.film.halation.halationSpatialScale = v))}
        />
        <Slider
          label="Bounces"
          value={p.film.halation.halationNBounces}
          min={1}
          max={6}
          step={1}
          reset={3}
          onchange={(v) => set(() => (p.film.halation.halationNBounces = v))}
        />
        <Slider
          label="In-emulsion scatter"
          value={p.film.halation.scatterAmount}
          min={0}
          max={1}
          step={0.02}
          reset={1}
          onchange={(v) => set(() => (p.film.halation.scatterAmount = v))}
        />
        <Slider
          label="Scatter radius"
          value={p.film.halation.scatterSpatialScale}
          min={0.1}
          max={6}
          step={0.05}
          reset={1}
          onchange={(v) => set(() => (p.film.halation.scatterSpatialScale = v))}
        />
      </Group>

      <Group
        title="Highlight reconstruction"
        note={mobile ? undefined : "An 8-bit source has already clipped its highlights. This rebuilds plausible pre-clip irradiance so halation has something bright to bloom from."}
        open={false}
      >
        <Slider
          label="Boost"
          value={p.film.halation.boostEv}
          min={0}
          max={12}
          step={0.1}
          unit=" EV"
          reset={0}
          onchange={(v) => set(() => (p.film.halation.boostEv = v))}
        />
        <Slider
          label="Protect below"
          value={p.film.halation.protectEv}
          min={0}
          max={6}
          step={0.1}
          unit=" EV"
          reset={4}
          onchange={(v) => set(() => (p.film.halation.protectEv = v))}
        />
        <Slider
          label="Knee"
          value={p.film.halation.boostRange}
          min={0.02}
          max={1}
          step={0.02}
          reset={0.3}
          onchange={(v) => set(() => (p.film.halation.boostRange = v))}
        />
      </Group>
    {/if}

    {#if lab.activeStage === 'filmDevelop'}
      {#if !mobile}<Group
        title="Preview"
        note={mobile ? undefined : "A colour negative really is this low in contrast and this orange — the detail is all there, which the print stage proves. The inspect view divides out the mask and undoes the film's gamma, exactly as a film scanner does."}
      >
        <div class="segmented">
          {#each [['negative', 'As negative'], ['inverted', 'Inspect (inverted)']] as [value, text] (value)}
            <button
              class:on={p.film.preview === value}
              onclick={() => set(() => (p.film.preview = value as 'negative' | 'inverted'))}
            >
              {text}
            </button>
          {/each}
        </div>
      </Group>{/if}

      <Group title="Development" note={mobile ? undefined : "Dividing the log-exposure axis by gamma is a contrast change — the same thing a longer development time does."}>
        {#if film}
          {#if !mobile}<Plot
            series={characteristicSeries(film)}
            xLabel="log exposure"
            yLabel="density"
            xTicks={[-3, -1, 1, 3]}
            caption="The stock's measured D-logE curves. The long straight section is why negative film has so much latitude; the offset between channels is the orange mask."
          />{/if}
          {#if !mobile}<div class="legend">
            <span style="--c:{CMY_COLORS[0]}">cyan dye</span>
            <span style="--c:{CMY_COLORS[1]}">magenta</span>
            <span style="--c:{CMY_COLORS[2]}">yellow</span>
          </div>{/if}
        {/if}
        <Slider
          label="Contrast (all layers)"
          value={p.film.densityCurveGamma[0]}
          min={0.4}
          max={2.2}
          step={0.01}
          reset={1}
          onchange={(v) => set(() => triple(p.film.densityCurveGamma, v))}
        />
      </Group>

      <Group
        title="DIR couplers"
        note={mobile ? undefined : "Density forming in one layer releases inhibitor that suppresses development nearby and in the other layers. Turn it off to see how much of colour negative's saturation and edge crispness this one mechanism buys."}
      >
        <Switch
          label="Active"
          checked={p.film.dirCouplers.active}
          onchange={(v) => set(() => (p.film.dirCouplers.active = v))}
        />
        <Slider
          label="Overall amount"
          value={p.film.dirCouplers.amount}
          min={0}
          max={3}
          step={0.02}
          reset={1}
          onchange={(v) => set(() => (p.film.dirCouplers.amount = v))}
        />
        <Slider
          label="Same-layer (acutance)"
          value={p.film.dirCouplers.inhibitionSamelayer}
          min={0}
          max={3}
          step={0.02}
          reset={1}
          onchange={(v) => set(() => (p.film.dirCouplers.inhibitionSamelayer = v))}
        />
        <Slider
          label="Interlayer (saturation)"
          value={p.film.dirCouplers.inhibitionInterlayer}
          min={0}
          max={3}
          step={0.02}
          reset={1}
          onchange={(v) => set(() => (p.film.dirCouplers.inhibitionInterlayer = v))}
        />
        <Slider
          label="Diffusion radius"
          value={p.film.dirCouplers.diffusionSizeUm}
          min={0}
          max={120}
          step={1}
          unit=" µm"
          reset={20}
          onchange={(v) => set(() => (p.film.dirCouplers.diffusionSizeUm = v))}
        />
        <Slider
          label="Long tail radius"
          value={p.film.dirCouplers.diffusionTailUm}
          min={0}
          max={800}
          step={5}
          unit=" µm"
          reset={200}
          onchange={(v) => set(() => (p.film.dirCouplers.diffusionTailUm = v))}
        />
        <Slider
          label="Long tail weight"
          value={p.film.dirCouplers.diffusionTailWeight}
          min={0}
          max={0.5}
          step={0.005}
          digits={3}
          reset={0.06}
          onchange={(v) => set(() => (p.film.dirCouplers.diffusionTailWeight = v))}
        />
        {#if !mobile}<table class="matrix mono">
          <caption>inhibition: donor layer → receiving layer</caption>
          <thead>
            <tr><th></th><th>→R</th><th>→G</th><th>→B</th></tr>
          </thead>
          <tbody>
            {#each couplerMatrix(p.film.dirCouplers) as row, i (i)}
              <tr>
                <th style="color:{RGB_COLORS[i]}">{'RGB'[i]}</th>
                {#each row as value, j (j)}
                  <td class:diag={i === j}>{value.toFixed(3)}</td>
                {/each}
              </tr>
            {/each}
          </tbody>
        </table>{/if}
      </Group>

      <Group
        title="Grain"
        note={mobile ? undefined : "Grain is sized in micrometres, so a pixel that covers 30 µm of film already averages thousands of crystals. Raise the working resolution, shrink the format, or enlarge the particles to bring it into view."}
      >
        <Switch
          label="Active"
          checked={p.film.grain.active}
          onchange={(v) => set(() => (p.film.grain.active = v))}
        />
        <Slider
          label="Particle area"
          value={p.film.grain.particleAreaUm2}
          min={0.01}
          max={4}
          step={0.01}
          unit=" µm²"
          reset={0.2}
          hint="Bigger crystals, fewer per pixel, coarser noise — the difference between a 100 and a 3200 speed stock."
          onchange={(v) => set(() => (p.film.grain.particleAreaUm2 = v))}
        />
        <Slider
          label="Amount"
          value={p.film.grain.amount}
          min={0}
          max={4}
          step={0.05}
          reset={1}
          hint="Scales the fluctuation only; the mean density stays on the curve, so this never shifts exposure or colour."
          onchange={(v) => set(() => (p.film.grain.amount = v))}
        />
        <Slider
          label="Uniformity"
          value={p.film.grain.uniformity[0]}
          min={0.5}
          max={1}
          step={0.005}
          digits={3}
          reset={0.97}
          hint="How completely development saturates. Nearer 1 quietens the highlights and leaves the grain in the midtones."
          onchange={(v) => set(() => triple(p.film.grain.uniformity, v))}
        />
        <Slider
          label="Dye-cloud blur"
          value={p.film.grain.blur}
          min={0}
          max={3}
          step={0.05}
          unit=" px"
          reset={0.65}
          hint="Each developed crystal grows a dye cloud larger than itself; this is that spread."
          onchange={(v) => set(() => (p.film.grain.blur = v))}
        />
        <div class="seed">
          <span>seed {p.film.grain.seed}</span>
          <button onclick={() => set(() => (p.film.grain.seed = (p.film.grain.seed % 999) + 1))}>
            Reshuffle
          </button>
        </div>
      </Group>

      <Group title="Grain per layer" open={false} note={mobile ? undefined : "Blue-sensitive crystals are the largest and the fastest, so the yellow layer is always the grainiest. Fog is the density each layer carries before any exposure at all."}>
        {#each ['Red', 'Green', 'Blue'] as name, c (name)}
          <Slider
            label="{name} particle scale"
            value={p.film.grain.particleScale[c]}
            min={0.1}
            max={8}
            step={0.05}
            reset={[1.6, 1.6, 3.2][c]}
            onchange={(v) => set(() => (p.film.grain.particleScale[c] = v))}
          />
        {/each}
        {#each ['Red', 'Green', 'Blue'] as name, c (name)}
          <Slider
            label="{name} fog"
            value={p.film.grain.densityMin[c]}
            min={0}
            max={0.3}
            step={0.005}
            digits={3}
            reset={0.03}
            onchange={(v) => set(() => (p.film.grain.densityMin[c] = v))}
          />
        {/each}
      </Group>
    {/if}

    {#if lab.activeStage === 'printExposure'}
      <Group title="Paper">
        <Choice
          label="Print stock"
          value={p.enlarger.paperStock}
          options={stockOptions(lab.paperStocks)}
          onchange={(v) => lab.setPaper(v)}
        />
        <Choice
          label="Enlarger lamp"
          value={p.enlarger.illuminant}
          options={illuminantOptions}
          onchange={(v) => set(() => (p.enlarger.illuminant = v))}
        />
        {#if common}
          {#if !mobile}<Plot
            series={enlargerSeries(common, p.enlarger.illuminant, [
              lab.neutral[0],
              lab.neutral[1] + p.enlarger.mFilterShift,
              lab.neutral[2] + p.enlarger.yFilterShift,
            ])}
            xLabel="wavelength (nm)"
            yLabel="relative power"
            xTicks={VISIBLE_TICKS}
            xRange={[380, 780]}
            caption="Dashed: the bare lamp. Filled: what reaches the negative after the C/M/Y wedges. Move the shifts below and watch the printing light change shape."
          />{/if}
        {/if}
        {#if paper && common}
          {#if !mobile}<Plot
            series={sensitivitySeries(paper, common.wavelengths)}
            xLabel="wavelength (nm)"
            yLabel="paper log sensitivity"
            xTicks={VISIBLE_TICKS}
            xRange={[380, 720]}
            yRange={[-4, 0.5]}
            caption="Print paper's layers are far more narrowly separated than film's — it only ever has to see one negative under one lamp."
          />{/if}
        {/if}
        {#if film && common}
          {#if !mobile}<Plot
            series={dyeSeries(film, common.wavelengths)}
            xLabel="wavelength (nm)"
            yLabel="dye density"
            xTicks={VISIBLE_TICKS}
            xRange={[380, 720]}
            caption="The negative's imaging dyes and (dashed) its coloured support — the orange mask, which corrects the dyes' unwanted absorptions during printing."
          />{/if}
        {/if}
      </Group>

      <Group
        title="Filter pack"
        note={mobile ? undefined : "Kodak CC units on the dichroic head: 100 units is one density, a 90% cut. Auto uses spektrafilm's measured neutral pack for this film and paper."}
      >
        <Switch
          label="Auto neutral pack"
          checked={p.enlarger.autoNeutralFilters}
          onchange={(v) => set(() => (p.enlarger.autoNeutralFilters = v))}
        />
        <p class="readout mono">
          neutral C {lab.neutral[0].toFixed(1)} · M {lab.neutral[1].toFixed(1)} · Y
          {lab.neutral[2].toFixed(1)}
        </p>
        <Slider
          label="Magenta shift"
          value={p.enlarger.mFilterShift}
          min={-40}
          max={40}
          step={0.5}
          unit=" cc"
          reset={0}
          onchange={(v) => set(() => (p.enlarger.mFilterShift = v))}
        />
        <Slider
          label="Yellow shift"
          value={p.enlarger.yFilterShift}
          min={-40}
          max={40}
          step={0.5}
          unit=" cc"
          reset={0}
          onchange={(v) => set(() => (p.enlarger.yFilterShift = v))}
        />
        {#if !p.enlarger.autoNeutralFilters}
          <Slider
            label="Cyan (manual)"
            value={p.enlarger.cFilter}
            min={0}
            max={170}
            step={1}
            unit=" cc"
            reset={0}
            onchange={(v) => set(() => (p.enlarger.cFilter = v))}
          />
          <Slider
            label="Magenta (manual)"
            value={p.enlarger.mFilter}
            min={0}
            max={170}
            step={1}
            unit=" cc"
            reset={65}
            onchange={(v) => set(() => (p.enlarger.mFilter = v))}
          />
          <Slider
            label="Yellow (manual)"
            value={p.enlarger.yFilter}
            min={0}
            max={170}
            step={1}
            unit=" cc"
            reset={55}
            onchange={(v) => set(() => (p.enlarger.yFilter = v))}
          />
        {/if}
      </Group>

      <Group title="Print exposure">
        <Slider
          label="Exposure"
          value={p.enlarger.printExposure}
          min={0.15}
          max={4}
          step={0.01}
          reset={1}
          hint="Longer under the enlarger means a darker print — the paper is a negative material too."
          onchange={(v) => set(() => (p.enlarger.printExposure = v))}
        />
      </Group>
    {/if}

    {#if lab.activeStage === 'printDevelop'}
      <Group
        title="Paper contrast"
        note={mobile ? undefined : "The paper's curves are a fit of three sub-layer CDFs. Scaling a sub-layer's centre and width together is an exact contrast change that leaves its share of D-max alone."}
      >
        {#if paper}
          {#if !mobile}<Plot
            series={paperCurveSeries(paper, p.paper)}
            xLabel="log exposure"
            yLabel="density"
            xTicks={[-3, -1, 1, 3]}
            caption="Grey: the profile's fitted curves. Coloured: what the morph is developing against right now."
          />{/if}
        {/if}
        <Switch
          label="Morph active"
          checked={p.paper.active}
          hint="Off falls back to the profile's fitted curves untouched."
          onchange={(v) => set(() => (p.paper.active = v))}
        />
        <Slider
          label="Overall gamma"
          value={p.paper.gamma}
          min={0.5}
          max={2}
          step={0.01}
          reset={1}
          onchange={(v) => set(() => (p.paper.gamma = v))}
        />
        <Slider
          label="Fast sub-layer"
          value={p.paper.gammaFast}
          min={0.5}
          max={2}
          step={0.01}
          reset={1}
          hint="The layer that develops first — shapes the shadows."
          onchange={(v) => set(() => (p.paper.gammaFast = v))}
        />
        <Slider
          label="Slow sub-layers"
          value={p.paper.gammaSlow}
          min={0.5}
          max={2}
          step={0.01}
          reset={1}
          hint="Shapes the upper midtones and highlights."
          onchange={(v) => set(() => (p.paper.gammaSlow = v))}
        />
        <Slider
          label="Developer exhaustion"
          value={p.paper.developerExhaustion}
          min={0}
          max={1}
          step={0.02}
          reset={0}
          hint="Bends every sub-layer toward a Gumbel shape: less contrast where density is already high."
          onchange={(v) => set(() => (p.paper.developerExhaustion = v))}
        />
      </Group>

      <Group title="Colour balance" open={false}>
        <Slider
          label="Red gamma"
          value={p.paper.gammaRed}
          min={0.6}
          max={1.6}
          step={0.01}
          reset={1}
          onchange={(v) => set(() => (p.paper.gammaRed = v))}
        />
        <Slider
          label="Green gamma"
          value={p.paper.gammaGreen}
          min={0.6}
          max={1.6}
          step={0.01}
          reset={1}
          onchange={(v) => set(() => (p.paper.gammaGreen = v))}
        />
        <Slider
          label="Blue gamma"
          value={p.paper.gammaBlue}
          min={0.6}
          max={1.6}
          step={0.01}
          reset={1}
          onchange={(v) => set(() => (p.paper.gammaBlue = v))}
        />
      </Group>
    {/if}

    {#if lab.activeStage === 'scan'}
      <Group title="Viewing light">
        <Choice
          label="Illuminant"
          value={p.scanner.viewingIlluminant}
          options={illuminantOptions}
          hint="The profile's own viewing illuminant is used for the print's white balance; this drives the scanner's."
          onchange={(v) => set(() => (p.scanner.viewingIlluminant = v))}
        />
        {#if common}
          {#if !mobile}<Plot
            series={[
              {
                x: common.wavelengths,
                y: common.illuminants[p.scanner.viewingIlluminant] ?? [],
                color: '#e8a33d',
                fill: true,
              },
            ]}
            xLabel="wavelength (nm)"
            yLabel="relative power"
            xTicks={VISIBLE_TICKS}
            xRange={[380, 780]}
          />{/if}
        {/if}
        {#if paper && common}
          {#if !mobile}<Plot
            series={dyeSeries(paper, common.wavelengths)}
            xLabel="wavelength (nm)"
            yLabel="dye density"
            xTicks={VISIBLE_TICKS}
            xRange={[380, 720]}
            caption="The paper's own dye set. Its transmittance under the viewing light, integrated against the CIE observer, is the colour you finally see."
          />{/if}
        {/if}
      </Group>

      <Group title="Veiling glare" note={mobile ? undefined : "Light scattered off the print surface and inside the scanner. A small lift, but it is what keeps the deepest blacks from looking synthetic."}>
        <Switch
          label="Active"
          checked={p.scanner.glare.active}
          onchange={(v) => set(() => (p.scanner.glare.active = v))}
        />
        <Slider
          label="Amount"
          value={p.scanner.glare.percent}
          min={0}
          max={0.4}
          step={0.005}
          digits={3}
          unit=" %"
          reset={0.03}
          onchange={(v) => set(() => (p.scanner.glare.percent = v))}
        />
        <Slider
          label="Roughness"
          value={p.scanner.glare.roughness}
          min={0}
          max={2}
          step={0.05}
          reset={0.7}
          onchange={(v) => set(() => (p.scanner.glare.roughness = v))}
        />
      </Group>

      <Group title="Scanner optics">
        <Slider
          label="Lens blur"
          value={p.scanner.lensBlur}
          min={0}
          max={4}
          step={0.05}
          unit=" px"
          reset={0}
          onchange={(v) => set(() => (p.scanner.lensBlur = v))}
        />
        <Slider
          label="Unsharp radius"
          value={p.scanner.unsharpSigma}
          min={0}
          max={4}
          step={0.05}
          unit=" px"
          reset={0.7}
          onchange={(v) => set(() => (p.scanner.unsharpSigma = v))}
        />
        <Slider
          label="Unsharp amount"
          value={p.scanner.unsharpAmount}
          min={0}
          max={3}
          step={0.05}
          reset={0.7}
          onchange={(v) => set(() => (p.scanner.unsharpAmount = v))}
        />
      </Group>

      <Group title="Output" note={mobile ? undefined : "The dye set reaches colours sRGB cannot show. Compression reduces chroma at constant OkLab lightness and hue, and rolls off above diffuse white, so nothing has to be hard-clipped."}>
        <Switch
          label="Gamut compression"
          checked={p.scanner.gamutCompress}
          onchange={(v) => set(() => (p.scanner.gamutCompress = v))}
        />
      </Group>
    {/if}
  </div>
</aside>

<style>
  aside {
    display: grid;
    grid-template-rows: auto 1fr;
    min-height: 0;
    background: var(--panel);
    border-left: 1px solid var(--line);
  }
  header {
    padding: 14px 16px 12px;
    border-bottom: 1px solid var(--line);
  }
  h2 {
    margin: 0 0 6px;
    font-size: 14px;
    font-weight: 600;
  }
  header p {
    margin: 0;
    color: var(--dim);
    font-size: 11.5px;
    line-height: 1.55;
  }
  .scroll {
    overflow-y: auto;
    min-height: 0;
    padding: 0 16px 32px;
  }
  .readout {
    margin: 2px 0 8px;
    font-size: 11px;
    color: var(--dimmer);
  }
  .samples {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding-bottom: 8px;
  }
  .sample {
    padding: 4px 10px;
    border: 1px solid var(--line);
    border-radius: 999px;
    font-size: 12px;
    color: var(--dim);
  }
  .sample:hover {
    color: var(--text);
    border-color: var(--dimmer);
  }
  .sample.on {
    color: var(--accent);
    border-color: #e8a33d66;
    background: var(--accent-soft);
  }
  .upload {
    display: block;
    padding: 8px;
    border: 1px dashed var(--line);
    border-radius: 8px;
    text-align: center;
    color: var(--dim);
    cursor: pointer;
    font-size: 12px;
  }
  .upload:hover {
    color: var(--text);
    border-color: var(--dimmer);
  }
  .upload input {
    display: none;
  }
  .segmented {
    display: flex;
    gap: 4px;
    padding: 2px 0 6px;
  }
  .segmented button {
    flex: 1;
    padding: 5px 8px;
    border: 1px solid var(--line);
    border-radius: 6px;
    color: var(--dim);
    font-size: 12px;
  }
  .segmented button:hover {
    color: var(--text);
  }
  .segmented button.on {
    color: var(--accent);
    border-color: #e8a33d66;
    background: var(--accent-soft);
  }
  .seed {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 6px 0 2px;
    font-size: 11px;
    color: var(--dimmer);
    font-family: ui-monospace, monospace;
  }
  .seed button {
    padding: 3px 9px;
    border: 1px solid var(--line);
    border-radius: 5px;
    font-size: 11px;
    font-family: inherit;
    color: var(--dim);
  }
  .seed button:hover {
    color: var(--text);
    border-color: var(--dimmer);
  }
  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    padding-bottom: 8px;
    font-size: 10.5px;
    color: var(--dimmer);
  }
  .legend span::before {
    content: '';
    display: inline-block;
    width: 8px;
    height: 2px;
    margin-right: 4px;
    vertical-align: middle;
    background: var(--c);
  }
  .matrix {
    width: 100%;
    border-collapse: collapse;
    margin: 8px 0 2px;
    font-size: 10.5px;
    color: var(--dim);
  }
  .matrix caption {
    caption-side: top;
    text-align: left;
    padding-bottom: 4px;
    color: var(--dimmer);
    font-size: 10.5px;
  }
  .matrix th,
  .matrix td {
    padding: 2px 4px;
    text-align: right;
    font-weight: 400;
  }
  .matrix thead th {
    color: var(--dimmer);
  }
  .matrix tbody th {
    text-align: left;
  }
  .matrix td.diag {
    color: var(--text);
  }
</style>
