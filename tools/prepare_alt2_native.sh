#!/usr/bin/env bash
set -euo pipefail
mkdir -p src/lib
curl -fsSL https://raw.githubusercontent.com/lukasbracewell/filmlab/6d14c6302c1b76d849e099206cfba2a46d3368eb/src/lib/presets.ts -o src/lib/presets.ts
python3 - <<'PY
from pathlib import Path
import re

app = Path("src/App.svelte")
s = app.read_text()

# Native builds must use the approved compact ALT2/mobile layout.
if "const mobile = isNative ||" not in s:
    s = s.replace("  const mobile = new URLSearchParams(location.search).has('alt2');", "  const mobile = isNative || new URLSearchParams(location.search).has('alt2');")

if "from './lib/native'" not in s:
    s = s.replace(
        "  import Viewer from './lib/ui/Viewer.svelte';",
        "  import Viewer from './lib/ui/Viewer.svelte';\n  import { isNative, pickFromPhotos, pickFromFiles, saveToPhotos, saveToFiles } from './lib/native';"
    )
if "from './lib/presets'" not in s:
    s = s.replace(
        "  import Viewer from './lib/ui/Viewer.svelte';",
        "  import Viewer from './lib/ui/Viewer.svelte';\n  import { bundledPresets } from './lib/presets';"
    )

native_export = """  async function exportPrint(destination:'files'|'photos'){exporting=true;try{const blob=await lab.exportFull();const file=new File([blob],'RCS-ALT2-print.jpg',{type:'image/jpeg'});exportFile=file;if(isNative){if(destination==='photos')await saveToPhotos(blob,file.name);else await saveToFiles(blob,file.name);menu='';}else if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:'RCS FILM LAB ALT2'});menu='';}else{download(blob,file.name);menu='';}}catch(e){if((e as Error).name!=='AbortError')lab.error=String(e);}finally{exporting=false;}}
  async function importNative(kind:'photos'|'files'){try{const file=kind==='photos'?await pickFromPhotos():await pickFromFiles();if(file)await lab.openFile(file);menu='';}catch(e){if((e as Error).name!=='AbortError')lab.error=String(e);}}
"""
s = re.sub(r"  async function exportPrint\(destination:'files'\|'photos'\)\{.*?\n", native_export, s, count=1, flags=re.S)

s = s.replace(
    "<button onclick={()=>photosInput.click()}>Camera roll</button><button onclick={()=>filesInput.click()}>Files</button>",
    "<button onclick={()=>isNative?importNative('photos'):photosInput.click()}>Camera roll</button><button onclick={()=>isNative?importNative('files'):filesInput.click()}>Files</button>"
)
# Merge the approved built-in presets with user presets already stored on-device.
import re
preset_line = re.compile(r"let presets\\s*=\\s*\\$state<[^;]+;")
s = preset_line.sub("let presets = $state<{name:string,params:typeof lab.params}[]>([...bundledPresets(), ...JSON.parse(localStorage.getItem('alt2-presets') || '[]')]);", s, count=1)
required = ["const mobile = isNative ||", "from './lib/presets'", "bundledPresets()", "saveToPhotos", "saveToFiles"]
missing = [item for item in required if item not in s]
if missing:
    raise SystemExit("ALT2 patch verification failed: " + ", ".join(missing))
app.write_text(s)

Path("src/lib/native.ts").write_text(r"""import { Capacitor } from '@capacitor/core';
import { FilePicker } from '@capawesome/capacitor-file-picker';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { Media } from '@capacitor-community/media';

export const isNative = Capacitor.isNativePlatform();

async function fileFromWebPath(webPath: string, name: string, mimeType?: string): Promise<File> {
  const response = await fetch(webPath);
  const blob = await response.blob();
  return new File([blob], name, { type: mimeType || blob.type || 'application/octet-stream' });
}

export async function pickFromPhotos(): Promise<File | null> {
  if (!isNative) return null;
  const result = await FilePicker.pickImages({ limit: 1, readData: false });
  const picked = result.files[0];
  return picked?.webPath ? fileFromWebPath(picked.webPath, picked.name, picked.mimeType) : null;
}

export async function pickFromFiles(): Promise<File | null> {
  if (!isNative) return null;
  const result = await FilePicker.pickFiles({ limit: 1, readData: false });
  const picked = result.files[0];
  return picked?.webPath ? fileFromWebPath(picked.webPath, picked.name, picked.mimeType) : null;
}

async function base64FromBlob(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  let binary = '';
  const bytes = new Uint8Array(buffer);
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(binary);
}

export async function saveToPhotos(blob: Blob, filename: string): Promise<void> {
  if (!isNative) return;
  const path = 'exports/' + Date.now() + '-' + filename;
  await Filesystem.writeFile({ path, data: await base64FromBlob(blob), directory: Directory.Cache });
  const { uri } = await Filesystem.getUri({ path, directory: Directory.Cache });
  await Media.savePhoto({ path: uri });
}

export async function saveToFiles(blob: Blob, filename: string): Promise<void> {
  if (!isNative) return;
  const path = 'exports/' + Date.now() + '-' + filename;
  await Filesystem.writeFile({ path, data: await base64FromBlob(blob), directory: Directory.Cache });
  const { uri } = await Filesystem.getUri({ path, directory: Directory.Cache });
  await Share.share({ files: [uri], title: filename });
}
""")

plist = Path("ios/App/App/Info.plist")
if plist.exists():
    s = plist.read_text()
    marker = " <key>CFBundleVersion</key>"
    insert = """ <key>NSPhotoLibraryUsageDescription</key>
 <string>RCS FILM LAB ALT2 needs access to import photographs, including RAW files, for offline processing.</string>
 <key>NSPhotoLibraryAddUsageDescription</key>
 <string>RCS FILM LAB ALT2 needs permission to save developed prints to Photos.</string>
"""
    if "NSPhotoLibraryUsageDescription" not in s:
        s = s.replace(marker, insert + marker)
        plist.write_text(s)
PY
