import * as THREE from 'three';
import JSZip from 'jszip';
import { TGALoader } from 'three/examples/jsm/loaders/TGALoader.js';
import { saveCachedAsset } from './AssetCache';

export interface ImportedBundleResult {
  modelFile?: { name: string; buffer: ArrayBuffer; textures: Map<string, THREE.Texture>; cacheId: string };
  modelFiles: { name: string; buffer: ArrayBuffer; textures: Map<string, THREE.Texture>; cacheId: string }[];
  vmdFiles: { name: string; buffer: ArrayBuffer; cacheId: string }[];
  vpdFiles: { name: string; buffer: ArrayBuffer }[];
  audioFiles: { name: string; buffer: ArrayBuffer; mimeType: string; cacheId: string }[];
  summary: string;
}

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tga']);
const AUDIO_EXTS = new Set(['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac']);

function extOf(name: string): string {
  return name.split('.').pop()?.toLowerCase() || '';
}

function guessAudioMime(ext: string): string {
  if (ext === 'wav') return 'audio/wav';
  if (ext === 'ogg') return 'audio/ogg';
  if (ext === 'm4a') return 'audio/mp4';
  return 'audio/mpeg';
}

function guessImageMime(ext: string): string {
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'bmp') return 'image/bmp';
  if (ext === 'gif') return 'image/gif';
  return 'image/jpeg';
}

function getMaxTextureDim(): number {
  const isMobile = typeof window !== 'undefined' && (window.innerWidth < 820 || /Android|Mobile/i.test(navigator.userAgent));
  // 1024px on mobile GPUs (Helio G96 / Mali-G57) cuts VRAM usage by up to 16x vs 4K textures with crisp look
  return isMobile ? 1024 : 2048;
}

function downscaleImageIfNeeded(img: HTMLImageElement, maxDim: number): HTMLImageElement | HTMLCanvasElement {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (w <= maxDim && h <= maxDim) return img;
  const scale = maxDim / Math.max(w, h);
  const nw = Math.max(1, Math.round(w * scale));
  const nh = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement('canvas');
  canvas.width = nw;
  canvas.height = nh;
  const ctx = canvas.getContext('2d');
  if (!ctx) return img;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, nw, nh);
  return canvas;
}

async function decodeTexture(name: string, buffer: ArrayBuffer): Promise<THREE.Texture | null> {
  const ext = extOf(name);
  if (ext === 'tga') {
    try {
      const loader = new TGALoader();
      const parsed = loader.parse(buffer);
      const tex = new THREE.DataTexture(
        parsed.data,
        parsed.width,
        parsed.height,
        THREE.RGBAFormat
      );
      tex.flipY = true;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      return tex;
    } catch {
      return null;
    }
  }

  const maxDim = getMaxTextureDim();

  return new Promise((resolve) => {
    const blob = new Blob([buffer], { type: guessImageMime(ext) });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const source = downscaleImageIfNeeded(img, maxDim);
      const tex = new THREE.Texture(source);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      URL.revokeObjectURL(url);
      resolve(tex);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

async function decodeTexturesBatched(
  rawImages: { path: string; buffer: ArrayBuffer }[],
  batchSize = 4
): Promise<Map<string, THREE.Texture>> {
  const textures = new Map<string, THREE.Texture>();
  for (let i = 0; i < rawImages.length; i += batchSize) {
    const batch = rawImages.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async (img) => {
        const tex = await decodeTexture(img.path, img.buffer);
        if (tex) {
          textures.set(img.path, tex);
          const base = img.path.split('/').pop();
          if (base && !textures.has(base)) textures.set(base, tex);
        }
      })
    );
  }
  return textures;
}

export async function processImportedFiles(fileList: FileList | File[]): Promise<ImportedBundleResult> {
  const files = Array.from(fileList);
  const rawImages: { path: string; buffer: ArrayBuffer; mimeType: string }[] = [];
  const rawModels: { name: string; buffer: ArrayBuffer }[] = [];
  const rawVmds: { name: string; buffer: ArrayBuffer }[] = [];
  const rawVpds: { name: string; buffer: ArrayBuffer }[] = [];
  const rawAudios: { name: string; buffer: ArrayBuffer; mimeType: string }[] = [];

  for (const file of files) {
    const ext = extOf(file.name);

    if (ext === 'zip') {
      const zip = await JSZip.loadAsync(await file.arrayBuffer());
      const entries = Object.values(zip.files).filter((entry) => !entry.dir);
      for (const entry of entries) {
        const eExt = extOf(entry.name);
        if (eExt === 'pmx' || eExt === 'pmd' || eExt === 'vrm') {
          rawModels.push({ name: entry.name.split('/').pop() || entry.name, buffer: await entry.async('arraybuffer') });
        } else if (eExt === 'vmd') {
          rawVmds.push({ name: entry.name.split('/').pop() || entry.name, buffer: await entry.async('arraybuffer') });
        } else if (eExt === 'vpd') {
          rawVpds.push({ name: entry.name.split('/').pop() || entry.name, buffer: await entry.async('arraybuffer') });
        } else if (IMAGE_EXTS.has(eExt)) {
          rawImages.push({
            path: entry.name.replace(/\\/g, '/').toLowerCase(),
            buffer: await entry.async('arraybuffer'),
            mimeType: guessImageMime(eExt),
          });
        } else if (AUDIO_EXTS.has(eExt)) {
          rawAudios.push({
            name: entry.name.split('/').pop() || entry.name,
            buffer: await entry.async('arraybuffer'),
            mimeType: guessAudioMime(eExt),
          });
        }
      }
    } else if (ext === 'pmx' || ext === 'pmd' || ext === 'vrm') {
      rawModels.push({ name: file.name, buffer: await file.arrayBuffer() });
    } else if (ext === 'vmd') {
      rawVmds.push({ name: file.name, buffer: await file.arrayBuffer() });
    } else if (ext === 'vpd') {
      rawVpds.push({ name: file.name, buffer: await file.arrayBuffer() });
    } else if (IMAGE_EXTS.has(ext)) {
      const relPath = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      rawImages.push({
        path: relPath.replace(/\\/g, '/').toLowerCase(),
        buffer: await file.arrayBuffer(),
        mimeType: guessImageMime(ext),
      });
    } else if (AUDIO_EXTS.has(ext)) {
      rawAudios.push({
        name: file.name,
        buffer: await file.arrayBuffer(),
        mimeType: file.type || guessAudioMime(ext),
      });
    }
  }

  // Batched texture decode + mobile VRAM size cap to prevent OOM reloads on low-RAM phones
  const textures = await decodeTexturesBatched(rawImages, 4);

  // Cache imported assets in IndexedDB for offline library
  const modelFiles: ImportedBundleResult['modelFiles'] = [];
  for (const mod of rawModels) {
    const cacheId = `model_${mod.name}_${mod.buffer.byteLength}`;
    modelFiles.push({ name: mod.name, buffer: mod.buffer, textures, cacheId });
    await saveCachedAsset({
      id: cacheId,
      name: mod.name,
      kind: 'model',
      mimeType: 'application/octet-stream',
      buffer: mod.buffer,
      textures: rawImages,
      createdAt: Date.now(),
    });
  }

  const vmdFiles: ImportedBundleResult['vmdFiles'] = [];
  for (const vmd of rawVmds) {
    const cacheId = `vmd_${vmd.name}_${vmd.buffer.byteLength}`;
    vmdFiles.push({ name: vmd.name, buffer: vmd.buffer, cacheId });
    await saveCachedAsset({
      id: cacheId,
      name: vmd.name,
      kind: 'motion',
      mimeType: 'application/octet-stream',
      buffer: vmd.buffer,
      createdAt: Date.now(),
    });
  }

  const audioFiles: ImportedBundleResult['audioFiles'] = [];
  for (const audio of rawAudios) {
    const cacheId = `audio_${audio.name}_${audio.buffer.byteLength}`;
    audioFiles.push({ name: audio.name, buffer: audio.buffer, mimeType: audio.mimeType, cacheId });
    await saveCachedAsset({
      id: cacheId,
      name: audio.name,
      kind: 'audio',
      mimeType: audio.mimeType,
      buffer: audio.buffer,
      createdAt: Date.now(),
    });
  }

  const modelFile = modelFiles[0];
  const summaryParts: string[] = [];
  if (modelFiles.length > 0) {
    summaryParts.push(`Model: ${modelFiles.map((m) => m.name).join(', ')} (${textures.size} tex)`);
  }
  if (vmdFiles.length > 0) summaryParts.push(`Motion: ${vmdFiles.map((v) => v.name).join(', ')}`);
  if (rawVpds.length > 0) summaryParts.push(`Pose: ${rawVpds.map((p) => p.name).join(', ')}`);
  if (audioFiles.length > 0) summaryParts.push(`Audio: ${audioFiles.map((a) => a.name).join(', ')}`);

  return {
    modelFile,
    modelFiles,
    vmdFiles,
    vpdFiles: rawVpds,
    audioFiles,
    summary: summaryParts.length > 0 ? summaryParts.join(' · ') : 'No supported PMX/PMD/VRM, VMD/VPD, or audio files detected.',
  };
}

export async function decodeTexturesFromCache(
  rawImages: { path: string; buffer: ArrayBuffer }[]
): Promise<Map<string, THREE.Texture>> {
  return decodeTexturesBatched(rawImages, 4);
}
