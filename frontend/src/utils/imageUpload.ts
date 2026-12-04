const MAX_IMAGE_WIDTH = 1440;
const MAX_IMAGE_HEIGHT = 960;
const WEBP_QUALITY = 0.82;
const DEFAULT_TARGET_MAX_BYTES = 450 * 1024;
const ALLOWED_IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i;

export interface UploadedImageResult {
  url: string;
  width: number;
  height: number;
  originalSize: number;
  webpSize: number;
}

export interface ConvertedWebPResult {
  blob: Blob;
  width: number;
  height: number;
  originalSize: number;
  webpSize: number;
}

export function formatFileBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export interface UploadImageOptions {
  authToken?: string;
  maxWidth?: number;
  maxHeight?: number;
  exactWidth?: number;
  exactHeight?: number;
  requireExactSourceDimensions?: boolean;
  quality?: number;
  targetMaxBytes?: number;
  enforceTargetMaxBytes?: boolean;
}

function isSupportedImageInput(file: File): boolean {
  return file.type.startsWith('image/') || ALLOWED_IMAGE_EXT_RE.test(file.name);
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Gagal membaca hasil konversi gambar.'));
      }
    };
    reader.onerror = () => reject(new Error('Gagal mengonversi gambar ke Data URL.'));
    reader.readAsDataURL(blob);
  });
}

async function isValidWebPBlob(blob: Blob): Promise<boolean> {
  if (blob.type !== 'image/webp' || blob.size < 12) return false;
  const header = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  const riff =
    header[0] === 0x52 && header[1] === 0x49 && header[2] === 0x46 && header[3] === 0x46;
  const webp =
    header[8] === 0x57 && header[9] === 0x45 && header[10] === 0x42 && header[11] === 0x50;
  return riff && webp;
}

function loadImageElementFromFile(file: File): Promise<{ img: HTMLImageElement; release: () => void }> {
  const objectUrl = URL.createObjectURL(file);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      if (!img.naturalWidth || !img.naturalHeight) {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('Dimensi gambar tidak valid (0×0).'));
        return;
      }
      resolve({ img, release: () => URL.revokeObjectURL(objectUrl) });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('File gambar tidak dapat dibaca atau rusak.'));
    };
    img.src = objectUrl;
  });
}

async function encodeImageToWebP(
  img: HTMLImageElement,
  maxWidth: number,
  maxHeight: number,
  quality: number,
  exactWidth?: number,
  exactHeight?: number
): Promise<{ blob: Blob; width: number; height: number }> {
  let width: number;
  let height: number;
  if (exactWidth && exactHeight) {
    width = exactWidth;
    height = exactHeight;
  } else {
    const scale = Math.min(
      1,
      maxWidth / img.naturalWidth,
      maxHeight / img.naturalHeight
    );
    width = Math.max(1, Math.round(img.naturalWidth * scale));
    height = Math.max(1, Math.round(img.naturalHeight * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas tidak tersedia untuk konversi gambar.');
  }
  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (!result) {
          reject(new Error('Browser gagal mengonversi gambar ke WebP.'));
          return;
        }
        resolve(result);
      },
      'image/webp',
      quality
    );
  });
  if (!(await isValidWebPBlob(blob))) {
    throw new Error(
      'Browser Anda tidak mendukung konversi WebP secara native. Gunakan Chrome, Edge, Firefox, atau Safari terbaru.'
    );
  }

  return { blob, width, height };
}

export async function fileFromDataUrl(dataUrl: string, baseName = 'image'): Promise<File> {
  const res = await fetch(dataUrl);
  const rawBlob = await res.blob();
  const mime = rawBlob.type || 'image/png';
  const ext = mime.split('/')[1]?.split('+')[0] || 'png';
  return new File([rawBlob], `${baseName}.${ext}`, { type: mime });
}

export async function convertImageFileToWebP(
  file: File,
  options?: UploadImageOptions
): Promise<ConvertedWebPResult> {
  const opts = options || {};
  const maxWidth = opts.maxWidth ?? MAX_IMAGE_WIDTH;
  const maxHeight = opts.maxHeight ?? MAX_IMAGE_HEIGHT;
  const initialQuality = opts.quality ?? WEBP_QUALITY;
  const targetMaxBytes = opts.targetMaxBytes ?? DEFAULT_TARGET_MAX_BYTES;
  const exactWidth = opts.exactWidth;
  const exactHeight = opts.exactHeight;

  if (!isSupportedImageInput(file)) {
    throw new Error('File harus berupa gambar (PNG, JPG, WebP, dll).');
  }
  if (file.size <= 0) {
    throw new Error('File gambar kosong.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Ukuran file mentah maksimal 15 MB.');
  }

  const { img, release } = await loadImageElementFromFile(file);
  try {
    if (
      exactWidth &&
      exactHeight &&
      opts.requireExactSourceDimensions &&
      (img.naturalWidth !== exactWidth || img.naturalHeight !== exactHeight)
    ) {
      throw new Error(
        `File ${img.naturalWidth} × ${img.naturalHeight} px. Perlu tepat ${exactWidth} × ${exactHeight} px.`
      );
    }

    let best = await encodeImageToWebP(
      img,
      maxWidth,
      maxHeight,
      initialQuality,
      exactWidth,
      exactHeight
    );

    if (best.blob.size > targetMaxBytes) {
      for (const q of [0.76, 0.68, 0.58, 0.48, 0.38, 0.3]) {
        if (q >= initialQuality) continue;
        const next = await encodeImageToWebP(
          img,
          maxWidth,
          maxHeight,
          q,
          exactWidth,
          exactHeight
        );
        if (next.blob.size < best.blob.size) {
          best = next;
        }
        if (best.blob.size <= targetMaxBytes) break;
      }
    }

    if (best.blob.size > targetMaxBytes && !(exactWidth && exactHeight)) {
      const fallbackSteps: Array<[number, number, number]> = [
        [Math.min(maxWidth, 1080), Math.min(maxHeight, 720), 0.68],
        [Math.min(maxWidth, 800), Math.min(maxHeight, 600), 0.58],
        [Math.min(maxWidth, 640), Math.min(maxHeight, 480), 0.48],
      ];
      for (const [wCap, hCap, q] of fallbackSteps) {
        const next = await encodeImageToWebP(img, wCap, hCap, q);
        if (next.blob.size < best.blob.size) {
          best = next;
        }
        if (best.blob.size <= targetMaxBytes) break;
      }
    }

    if (opts.enforceTargetMaxBytes && best.blob.size > targetMaxBytes) {
      throw new Error(
        `Ukuran WebP (${formatFileBytes(best.blob.size)}) masih melebihi batas ${formatFileBytes(targetMaxBytes)}.`
      );
    }

    return {
      blob: best.blob,
      width: best.width,
      height: best.height,
      originalSize: file.size,
      webpSize: best.blob.size,
    };
  } finally {
    release();
  }
}

export async function uploadImageAsWebP(
  file: File,
  authOrOptions?: string | UploadImageOptions
): Promise<UploadedImageResult> {
  const opts: UploadImageOptions =
    typeof authOrOptions === 'string'
      ? { authToken: authOrOptions }
      : authOrOptions || {};
  const authToken = opts.authToken;

  const { blob, width, height } = await convertImageFileToWebP(file, opts);

  if (authToken) {
    const formData = new FormData();
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'banner';
    formData.append('file', blob, `${baseName}.webp`);

    try {
      const res = await fetch('/api/uploads/image', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
        body: formData,
      });
      const json = await res.json().catch(() => null);
      if (res.ok && (json?.url || json?.data?.url)) {
        return {
          url: json.url || json.data?.url || '',
          width,
          height,
          originalSize: file.size,
          webpSize: blob.size,
        };
      }
    } catch {
      // Fallback to inline WebP Data URL when server filesystem is read-only (e.g. Vercel)
    }
  }

  const dataUrl = await blobToDataUrl(blob);
  return {
    url: dataUrl,
    width,
    height,
    originalSize: file.size,
    webpSize: blob.size,
  };
}
