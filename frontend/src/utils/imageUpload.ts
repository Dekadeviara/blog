const MAX_IMAGE_WIDTH = 1440;
const MAX_IMAGE_HEIGHT = 960;
const WEBP_QUALITY = 0.82;

export interface UploadedImageResult {
  url: string;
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
  quality?: number;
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

async function encodeImageToWebP(
  img: HTMLImageElement,
  maxWidth: number,
  maxHeight: number,
  quality: number
): Promise<{ blob: Blob; width: number; height: number }> {
  const scale = Math.min(
    1,
    maxWidth / img.naturalWidth,
    maxHeight / img.naturalHeight
  );
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas tidak tersedia untuk konversi gambar.');
  }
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

  return { blob, width, height };
}

export async function uploadImageAsWebP(
  file: File,
  authOrOptions?: string | UploadImageOptions
): Promise<UploadedImageResult> {
  const opts: UploadImageOptions =
    typeof authOrOptions === 'string'
      ? { authToken: authOrOptions }
      : authOrOptions || {};
  const maxWidth = opts.maxWidth ?? MAX_IMAGE_WIDTH;
  const maxHeight = opts.maxHeight ?? MAX_IMAGE_HEIGHT;
  const quality = opts.quality ?? WEBP_QUALITY;
  const authToken = opts.authToken;

  if (!file.type.startsWith('image/')) {
    throw new Error('File harus berupa gambar (PNG, JPG, WebP, dll).');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Ukuran file mentah maksimal 15 MB.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal membaca file gambar.'));
      el.src = objectUrl;
    });

    let { blob, width, height } = await encodeImageToWebP(
      img,
      maxWidth,
      maxHeight,
      quality
    );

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

    if (blob.size > 450 * 1024) {
      const compact = await encodeImageToWebP(
        img,
        Math.min(maxWidth, 1080),
        Math.min(maxHeight, 720),
        0.72
      );
      blob = compact.blob;
      width = compact.width;
      height = compact.height;
    }

    const dataUrl = await blobToDataUrl(blob);
    return {
      url: dataUrl,
      width,
      height,
      originalSize: file.size,
      webpSize: blob.size,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
