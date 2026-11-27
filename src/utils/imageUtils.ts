/**
 * Client-side canvas image center-cropper & compressor so profile pictures (DP)
 * and cover banners stay crisp and strictly within Firestore storage limits.
 */
export async function compressImageFileToDataUrl(
  file: File,
  options: {
    targetWidth: number;
    targetHeight: number;
    maxChars: number;
  }
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid PNG, JPG, or WebP image file.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('Could not decode image file.'));
      element.src = objectUrl;
    });

    const { targetWidth, targetHeight, maxChars } = options;
    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas image processing is unavailable.');
    }

    // Center-crop source image to exact target aspect ratio
    const srcRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
    const dstRatio = targetWidth / targetHeight;

    let sx = 0;
    let sy = 0;
    let sw = img.naturalWidth;
    let sh = img.naturalHeight;

    if (srcRatio > dstRatio) {
      sw = Math.round(img.naturalHeight * dstRatio);
      sx = Math.round((img.naturalWidth - sw) / 2);
    } else if (srcRatio < dstRatio) {
      sh = Math.round(img.naturalWidth / dstRatio);
      sy = Math.round((img.naturalHeight - sh) / 2);
    }

    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetWidth, targetHeight);

    const qualities = [0.85, 0.72, 0.58, 0.45, 0.34];
    for (const quality of qualities) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrl.length <= maxChars) {
        return dataUrl;
      }
    }

    // Final smaller scale pass if image had extreme detail
    const smallCanvas = document.createElement('canvas');
    smallCanvas.width = Math.max(128, Math.round(targetWidth * 0.65));
    smallCanvas.height = Math.max(96, Math.round(targetHeight * 0.65));
    const smallCtx = smallCanvas.getContext('2d');
    if (smallCtx) {
      smallCtx.drawImage(canvas, 0, 0, smallCanvas.width, smallCanvas.height);
      const fallbackUrl = smallCanvas.toDataURL('image/jpeg', 0.5);
      if (fallbackUrl.length <= maxChars) {
        return fallbackUrl;
      }
    }

    throw new Error('Image is still too large after compression. Please pick a smaller image.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function sanitizeExternalUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed.slice(0, 240);
  if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(trimmed)) {
    return `https://${trimmed}`.slice(0, 240);
  }
  return '';
}
