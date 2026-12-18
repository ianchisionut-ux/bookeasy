'use client'

import { COMPRESS_SKIP_BYTES } from './photo-limits'

// Shrinks a photo in the browser before upload: longest side at most `maxSide`,
// saved as WebP (or JPEG where the browser cannot write WebP, such as older
// Safari). Phone photos of 3–14 MB usually end up at 150–500 KB. Returns the
// original file when compressing would not make it meaningfully smaller.
export async function compressImage(file: Blob, maxSide: number, name = 'photo'): Promise<File> {
  const original = file instanceof File ? file : new File([file], name, { type: file.type })
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    return original
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  if (scale === 1 && file.size <= COMPRESS_SKIP_BYTES) {
    bitmap.close()
    return original
  }

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) {
    bitmap.close()
    return original
  }
  context.imageSmoothingQuality = 'high'
  context.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()

  const encode = (type: string, quality: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality))
  let blob = await encode('image/webp', 0.82)
  if (!blob || blob.type !== 'image/webp') blob = await encode('image/jpeg', 0.85)
  canvas.width = 0
  canvas.height = 0
  if (!blob || blob.size >= file.size * 0.9) return original

  const extension = blob.type === 'image/webp' ? 'webp' : 'jpg'
  const base = (name || 'photo').replace(/\.[^.]+$/, '') || 'photo'
  return new File([blob], `${base}.${extension}`, { type: blob.type })
}
