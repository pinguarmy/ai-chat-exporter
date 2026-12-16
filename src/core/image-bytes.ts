/**
 * Raster image bytes for export-time asset embedding.
 *
 * Providers can serve images as `application/octet-stream`, so the type is
 * decided by magic bytes, never by a header or file name. Only PNG, JPEG,
 * WebP and GIF are accepted; anything else (SVG included) is rejected.
 */

export type RasterImageMime = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif'

const EXTENSIONS: Record<RasterImageMime, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif'
}

const startsWith = (bytes: Uint8Array, signature: number[], offset = 0) =>
  bytes.length >= offset + signature.length &&
  signature.every((value, index) => bytes[offset + index] === value)

/** The raster type the bytes really are, or undefined. */
export function sniffRasterImage(bytes: Uint8Array): RasterImageMime | undefined {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png'
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (startsWith(bytes, [0x47, 0x49, 0x46, 0x38]) && (bytes[4] === 0x37 || bytes[4] === 0x39))
    return 'image/gif'
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8))
    return 'image/webp'
  return undefined
}

export function rasterImageExtension(mime: RasterImageMime): string {
  return EXTENSIONS[mime]
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk)
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  return btoa(binary)
}

/** A data URL for sniffed raster bytes; undefined when they are not a supported image. */
export function rasterImageDataUrl(bytes: Uint8Array): string | undefined {
  const mime = sniffRasterImage(bytes)
  return mime ? `data:${mime};base64,${bytesToBase64(bytes)}` : undefined
}

const DATA_URL = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/

/** Approximate decoded size of a base64 data URL without decoding it. */
export function dataUrlByteLength(url: string): number {
  const comma = url.indexOf(',')
  const payload = comma >= 0 ? url.length - comma - 1 : 0
  return Math.floor((payload * 3) / 4)
}

/**
 * Decode a raster data URL whose declared type matches its magic bytes.
 * Returns undefined for anything else, so callers never trust the label alone.
 */
export function decodeRasterDataUrl(
  url: string
): { mime: RasterImageMime; bytes: Uint8Array } | undefined {
  const match = DATA_URL.exec(url)
  if (!match) return undefined
  let binary: string
  try {
    binary = atob(match[2])
  } catch {
    return undefined
  }
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  const mime = sniffRasterImage(bytes)
  return mime && mime === match[1] ? { mime, bytes } : undefined
}

/**
 * Cheap check that a data URL is a supported raster image: the declared type
 * must match the magic bytes at the start of the payload.
 */
export function isRasterDataUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false
  const header = /^data:(image\/(?:png|jpeg|webp|gif));base64,/.exec(url)
  if (!header) return false
  const head = url.slice(header[0].length, header[0].length + 24)
  let binary: string
  try {
    binary = atob(head)
  } catch {
    return false
  }
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0))
  return sniffRasterImage(bytes) === header[1]
}
