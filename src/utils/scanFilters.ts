import type { ScanFilterMode } from '../types';

export async function applyDocumentScanFilter(
  rawDataUrl: string,
  mode: ScanFilterMode
): Promise<{ filteredDataUrl: string; width: number; height: number }> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed loading captured scan frame.'));
    el.src = rawDataUrl;
  });

  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  ctx.drawImage(img, 0, 0, width, height);

  if (mode === 'original') {
    return { filteredDataUrl: canvas.toDataURL('image/jpeg', 0.92), width, height };
  }

  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;

  if (mode === 'grayscale') {
    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      // Boost contrast slightly for crisp document legibility
      const boosted = Math.max(0, Math.min(255, (lum - 128) * 1.25 + 132));
      data[i] = boosted;
      data[i + 1] = boosted;
      data[i + 2] = boosted;
    }
  } else if (mode === 'magic') {
    // High-contrast color document enhancement (lifts paper background toward white, deepens ink)
    for (let i = 0; i < data.length; i += 4) {
      for (let c = 0; c < 3; c++) {
        const v = data[i + c];
        const stretched = ((v - 32) / (230 - 32)) * 255;
        data[i + c] = Math.max(0, Math.min(255, stretched));
      }
    }
  } else if (mode === 'bw') {
    // Compute mean luminance for adaptive threshold document scan
    let sum = 0;
    const totalPixels = width * height;
    const lumArr = new Uint8Array(totalPixels);
    for (let p = 0, i = 0; p < totalPixels; p++, i += 4) {
      const lum = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
      lumArr[p] = lum;
      sum += lum;
    }
    const mean = sum / Math.max(1, totalPixels);
    const threshold = Math.max(95, Math.min(185, mean * 0.88));

    for (let p = 0, i = 0; p < totalPixels; p++, i += 4) {
      const lum = lumArr[p];
      // Soft S-curve around threshold for crisp anti-aliased document ink
      let out = 255;
      if (lum < threshold - 18) out = 12;
      else if (lum < threshold + 18) {
        const t = (lum - (threshold - 18)) / 36;
        out = Math.round(12 + t * 243);
      }
      data[i] = out;
      data[i + 1] = out;
      data[i + 2] = out;
    }
  }

  ctx.putImageData(imageData, 0, 0);
  return {
    filteredDataUrl: canvas.toDataURL('image/jpeg', 0.92),
    width,
    height,
  };
}
