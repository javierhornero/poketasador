// Preparación de la foto antes de mandarla a Claude: recortar a la carta y
// reducir el tamaño. Una imagen más pequeña viaja antes y cuesta menos tokens
// (≈ ancho × alto / 750 tokens), pero tiene que seguir leyéndose el número de abajo.

/**
 * Lado largo de la imagen enviada. El número y el código de la expansión son
 * letra muy pequeña: 1568 px es lo máximo que Claude usa sin reducir la imagen.
 */
const MAX_SIDE = 1568;
const JPEG_QUALITY = 0.85;

export interface PreparedPhoto {
  /** JPEG en base64, sin el prefijo "data:". */
  base64: string;
  /** URL para enseñar la foto en pantalla mientras se reconoce. */
  previewUrl: string;
}

/** Rectángulo en píxeles de la imagen de origen. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Dibuja `source` (o el trozo `crop`) reducido en un canvas y lo saca como JPEG. */
async function toJpeg(source: CanvasImageSource, srcWidth: number, srcHeight: number, crop?: Rect): Promise<PreparedPhoto> {
  const area = crop ?? { x: 0, y: 0, width: srcWidth, height: srcHeight };
  const scale = Math.min(1, MAX_SIDE / Math.max(area.width, area.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(area.width * scale);
  canvas.height = Math.round(area.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('El navegador no permite procesar la imagen.');
  ctx.drawImage(source, area.x, area.y, area.width, area.height, 0, 0, canvas.width, canvas.height);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
  if (!blob) throw new Error('No se ha podido generar la imagen.');
  return { base64: await blobToBase64(blob), previewUrl: URL.createObjectURL(blob) };
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Fotograma actual del vídeo de la cámara, recortado al marco guía. */
export function photoFromVideo(video: HTMLVideoElement, crop: Rect): Promise<PreparedPhoto> {
  return toJpeg(video, video.videoWidth, video.videoHeight, crop);
}

/** Foto elegida o hecha con el selector de archivos (alternativa a la cámara en directo). */
export async function photoFromFile(file: File): Promise<PreparedPhoto> {
  // createImageBitmap aplica la orientación EXIF: las fotos del iPhone salen derechas.
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    return await toJpeg(bitmap, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}

/**
 * Convierte el marco guía (en píxeles de pantalla) a píxeles del vídeo.
 * El vídeo se pinta con object-fit: cover, así que está escalado y centrado,
 * y puede sobresalir por los lados: hay que deshacer ese escalado y desplazamiento.
 * Se añade un pequeño margen por si la carta no está perfectamente encuadrada.
 */
export function guideToVideoRect(video: HTMLVideoElement, guide: DOMRect, container: DOMRect, margin = 0.06): Rect {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const scale = Math.max(container.width / vw, container.height / vh);
  const offsetX = (container.width - vw * scale) / 2;
  const offsetY = (container.height - vh * scale) / 2;

  const gx = guide.left - container.left;
  const gy = guide.top - container.top;
  const mx = guide.width * margin;
  const my = guide.height * margin;

  const x = Math.max(0, (gx - mx - offsetX) / scale);
  const y = Math.max(0, (gy - my - offsetY) / scale);
  const right = Math.min(vw, (gx + guide.width + mx - offsetX) / scale);
  const bottom = Math.min(vh, (gy + guide.height + my - offsetY) / scale);
  return { x, y, width: right - x, height: bottom - y };
}
