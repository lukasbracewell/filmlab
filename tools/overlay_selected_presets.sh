#!/usr/bin/env bash
set -euo pipefail
mkdir -p src/lib
cp /tmp/filmlab-base/src/lib/presets.ts src/lib/presets.ts
python3 - <<'PY'
from pathlib import Path
app = Path("src/App.svelte")
s = app.read_text()
if "from './lib/presets'" not in s:
    s = s.replace(
        " import Viewer from './lib/ui/Viewer.svelte';",
        " import Viewer from './lib/ui/Viewer.svelte';\n import { bundledPresets } from './lib/presets';"
    )
old = "let presets = $state<{name:string,params:typeof lab.params}[]>(JSON.parse(localStorage.getItem('alt2-presets') or '[]'));"
new = "let presets = $state<{name:string,params:typeof lab.params}[]>([...bundledPresets(), ...JSON.parse(localStorage.getItem('alt2-presets') || '[]')]);"
if old in s:
    s = s.replace(old, new)
app.write_text(s)
state = Path("src/lib/state.svelte.ts")
s = state.read_text()
old = "const sample = this.samples.find((s) => s.id === 'photo') ?? this.samples[0];\n    if (sample) await this.openSample(sample);"
if old in s:
    s = s.replace(old, "    // ALT2 opens without automatically loading a sample photograph.")
state.write_text(s)
PY
