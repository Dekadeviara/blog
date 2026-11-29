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

    const formData = new FormData();
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'banner';
    formData.append('file', blob, `${baseName}.webp`);

    const res = await fetch('/api/uploads/image', {
      method: 'POST',
      headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
      body: formData,
    });
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json.error || 'Gagal mengunggah gambar banner');
    }

    return {
      url: json.url || json.data?.url || '',
      width,
      height,
      originalSize: file.size,
      webpSize: blob.size,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
