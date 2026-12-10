import type { ChatSession, ImageAttachment } from '../types/app';

const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)$/i;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = async () => {
      try {
        if (typeof img.decode === 'function') {
          await img.decode().catch(() => undefined);
        }
      } catch {
        // ignore decode rejection if onload already succeeded
      }
      resolve(img);
    };
    img.onerror = () => reject(new Error('Invalid or unsupported image format.'));
    img.src = src;
  });
}

function isCanvasAllSolidBlack(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
  try {
    const sampleSize = 16;
    const stepX = Math.max(1, Math.floor(width / sampleSize));
    const stepY = Math.max(1, Math.floor(height / sampleSize));
    for (let y = 0; y < height; y += stepY) {
      for (let x = 0; x < width; x += stepX) {
        const px = ctx.getImageData(x, y, 1, 1).data;
        if (px[0] > 8 || px[1] > 8 || px[2] > 8) {
          return false;
        }
      }
    }
    return true;
  } catch {
    return false;
  }
}

export async function compressImageFile(file: File, maxDim = 1400): Promise<ImageAttachment> {
  const isImageType = file.type.startsWith('image/') || (!file.type && IMAGE_EXT_REGEX.test(file.name));
  if (!isImageType) {
    throw new Error('Please select a valid image file (PNG, JPG, WebP).');
  }

  const originalDataUrl = await readFileAsDataUrl(file);
  if (!originalDataUrl || !originalDataUrl.includes(',')) {
    throw new Error('Selected image file appears empty.');
  }

  const fallbackMime =
    originalDataUrl.match(/^data:([^;]+);base64,/)?.[1] || file.type || 'image/jpeg';

  let source: CanvasImageSource | null = null;
  let bitmap: ImageBitmap | null = null;
  let width = 0;
  let height = 0;

  try {
    if (typeof createImageBitmap === 'function') {
      bitmap = await createImageBitmap(file);
      width = bitmap.width;
      height = bitmap.height;
      source = bitmap;
    }
  } catch {
    bitmap = null;
  }

  if (!source || width <= 0 || height <= 0) {
    try {
      const img = await loadImageElement(originalDataUrl);
      width = img.naturalWidth || img.width;
      height = img.naturalHeight || img.height;
      source = img;
    } catch {
      if (file.size <= 8 * 1024 * 1024) {
        return { mimeType: fallbackMime, data: originalDataUrl, name: file.name };
      }
      throw new Error('Invalid or corrupted image file.');
    }
  }

  if (width <= 0 || height <= 0) {
    return { mimeType: fallbackMime, data: originalDataUrl, name: file.name };
  }

  let targetW = width;
  let targetH = height;
  if (targetW > maxDim || targetH > maxDim) {
    const ratio = Math.min(maxDim / targetW, maxDim / targetH);
    targetW = Math.max(1, Math.round(targetW * ratio));
    targetH = Math.max(1, Math.round(targetH * ratio));
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d', { alpha: false }) || canvas.getContext('2d');

  if (!ctx) {
    bitmap?.close();
    return { mimeType: fallbackMime, data: originalDataUrl, name: file.name };
  }

  // Paint solid white background first so transparent PNG/WebP/stickers never become black
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(source, 0, 0, targetW, targetH);
  bitmap?.close();

  // Guard against browser GPU/canvas draw glitches producing an all-black image
  if (isCanvasAllSolidBlack(ctx, targetW, targetH) && file.size > 2048 && file.size <= 8 * 1024 * 1024) {
    return {
      mimeType: fallbackMime,
      data: originalDataUrl,
      name: file.name,
    };
  }

  const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
  const actualMime = dataUrl.match(/^data:([^;]+);base64,/)?.[1] || 'image/jpeg';

  if (!dataUrl || dataUrl.length < 128) {
    return { mimeType: fallbackMime, data: originalDataUrl, name: file.name };
  }

  return {
    mimeType: actualMime,
    data: dataUrl,
    name: file.name,
  };
}

export function downloadChatSession(session: ChatSession, format: 'txt' | 'md' = 'txt') {
  const headerLines = [
    `FAIJ HELP AI — Chat Export`,
    `Title: ${session.title}`,
    `Mode: ${session.mode === 'student' ? 'Student Mode' : 'General Mode'}`,
    `Language: ${session.language.toUpperCase()}`,
    `Exported: ${new Date().toLocaleString()}`,
    '========================================',
    '',
  ];

  const bodyLines = session.messages.map((msg) => {
    const time = new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const sender = msg.role === 'user' ? 'You' : 'FAIJ HELP AI';
    const imgNote = msg.image ? `\n[Attached Photo: ${msg.image.name || 'image'}]` : '';
    if (format === 'md') {
      return `### ${sender} (${time})${imgNote}\n\n${msg.text}\n`;
    }
    return `[${time}] ${sender}:${imgNote}\n${msg.text}\n\n----------------------------------------\n`;
  });

  const content = '\uFEFF' + [...headerLines, ...bodyLines].join('\n');
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const safeName = (session.title || 'faij-help-ai-chat')
    .replace(/[^\p{L}\p{N}_-]+/gu, '-')
    .slice(0, 40);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName || 'chat'}.${format}`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
