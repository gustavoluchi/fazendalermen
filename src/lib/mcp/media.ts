import dns from 'node:dns/promises'
import net from 'node:net'
import path from 'node:path'
import { APIError, type File as PayloadFile } from 'payload'

import { ALLOWED_MEDIA_MIME_TYPES } from '@/collections/Media'

export type AllowedMediaMimeType = (typeof ALLOWED_MEDIA_MIME_TYPES)[number]

export const MAX_DEFAULT_FILE_BYTES = 15 * 1024 * 1024 // 15 MiB
export const MAX_VIDEO_FILE_BYTES = 50 * 1024 * 1024 // 50 MiB
export const MEDIA_FETCH_TIMEOUT_MS = 15_000
export const MAX_MEDIA_REDIRECTS = 3

const MIME_EXTENSIONS: Record<AllowedMediaMimeType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'application/pdf': 'pdf',
}

const ALLOWED_MIME_SET = new Set<string>(ALLOWED_MEDIA_MIME_TYPES)
const BASE64_PATTERN = /^[A-Za-z0-9+/]*={0,2}$/
const DATA_URI_PATTERN = /^data:([^;,]+);base64,([\s\S]*)$/i

function maxBytesForMime(mimeType: AllowedMediaMimeType): number {
  return mimeType.startsWith('video/') ? MAX_VIDEO_FILE_BYTES : MAX_DEFAULT_FILE_BYTES
}

function isAllowedMimeType(value: string): value is AllowedMediaMimeType {
  return ALLOWED_MIME_SET.has(value)
}

export function sniffAllowedMimeType(buffer: Buffer): AllowedMediaMimeType | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg'
  }

  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png'
  }

  if (buffer.length >= 6) {
    const header6 = buffer.subarray(0, 6).toString('ascii')
    if (header6 === 'GIF87a' || header6 === 'GIF89a') {
      return 'image/gif'
    }
  }

  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp'
  }

  if (buffer.length >= 12 && buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    const boxSize = buffer.readUInt32BE(0)
    const end = Math.min(buffer.length, boxSize >= 12 && boxSize <= 64 ? boxSize : 32)
    const brands: string[] = []
    for (let offset = 8; offset + 4 <= end; offset += 4) {
      // Skip minor_version at offset 12..15
      if (offset === 12) continue
      brands.push(buffer.subarray(offset, offset + 4).toString('ascii'))
    }
    if (brands.includes('avif') || brands.includes('avis')) {
      return 'image/avif'
    }
    return 'video/mp4'
  }

  if (
    buffer.length >= 4 &&
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  ) {
    return 'video/webm'
  }

  if (buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'application/pdf'
  }

  return null
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((segment) => Number.parseInt(segment, 10))
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true
  }
  const [a, b, c] = parts
  if (a === 0) return true // 0.0.0.0/8
  if (a === 10) return true // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true // 100.64.0.0/10
  if (a === 127) return true // 127.0.0.0/8
  if (a === 169 && b === 254) return true // 169.254.0.0/16
  if (a === 172 && b >= 16 && b <= 31) return true // 172.16.0.0/12
  if (a === 192 && b === 0 && c === 0) return true // 192.0.0.0/24
  if (a === 192 && b === 0 && c === 2) return true // 192.0.2.0/24
  if (a === 192 && b === 168) return true // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true // 198.18.0.0/15
  if (a === 198 && b === 51 && c === 100) return true // 198.51.100.0/24
  if (a === 203 && b === 0 && c === 113) return true // 203.0.113.0/24
  if (a >= 224) return true // 224.0.0.0/4 multicast & 240.0.0.0/4 reserved
  return false
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().replace(/^\[|\]$/g, '').split('%')[0] ?? ''
  const version = net.isIP(ip)
  if (version === 4) {
    return isPrivateOrReservedIpv4(ip)
  }
  if (version !== 6) {
    return true
  }

  const lower = ip.toLowerCase()
  if (lower === '::' || lower === '::1') return true

  // IPv4-mapped IPv6 dotted form: ::ffff:a.b.c.d
  const dottedMapped = lower.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/)
  if (dottedMapped?.[1]) {
    return isPrivateOrReservedIpv4(dottedMapped[1])
  }

  // IPv4-mapped IPv6 hex form: ::ffff:xxxx:xxxx
  const hexMapped = lower.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/)
  if (hexMapped?.[1] && hexMapped[2]) {
    const high = Number.parseInt(hexMapped[1], 16)
    const low = Number.parseInt(hexMapped[2], 16)
    const v4 = `${(high >> 8) & 0xff}.${high & 0xff}.${(low >> 8) & 0xff}.${low & 0xff}`
    return isPrivateOrReservedIpv4(v4)
  }

  // Expand to full 8 hextets to check prefixes safely
  const [leftRaw, rightRaw] = lower.split('::')
  const left = leftRaw ? leftRaw.split(':').filter(Boolean) : []
  const right = rightRaw !== undefined && rightRaw.length > 0 ? rightRaw.split(':').filter(Boolean) : []
  const missing = 8 - (left.length + right.length)
  if (missing < 0) return true
  const groups =
    rightRaw !== undefined ? [...left, ...Array<string>(missing).fill('0'), ...right] : left
  if (groups.length !== 8) return true

  const first = Number.parseInt(groups[0] ?? '0', 16)
  const second = Number.parseInt(groups[1] ?? '0', 16)
  const isAllZeroPrefix = groups.slice(0, 7).every((g) => Number.parseInt(g, 16) === 0)
  const last = Number.parseInt(groups[7] ?? '0', 16)
  if (isAllZeroPrefix && (last === 0 || last === 1)) return true

  if ((first & 0xfe00) === 0xfc00) return true // fc00::/7 ULA
  if ((first & 0xffc0) === 0xfe80) return true // fe80::/10 link-local
  if ((first & 0xff00) === 0xff00) return true // ff00::/8 multicast
  if (first === 0x2001 && second === 0x0db8) return true // 2001:db8::/32 docs

  return false
}

function sanitizeStem(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '')
}

export function sanitizeMediaFilename(
  rawName: string | undefined,
  fallbackBase: string,
  mimeType: AllowedMediaMimeType,
): string {
  const ext = MIME_EXTENSIONS[mimeType]
  let stem = ''

  if (rawName && rawName.trim().length > 0) {
    const normalizedPath = rawName.replace(/\\/g, '/')
    const base = path.posix.basename(normalizedPath)
    const dotIndex = base.lastIndexOf('.')
    const withoutExt = dotIndex > 0 ? base.slice(0, dotIndex) : base
    stem = sanitizeStem(withoutExt)
  }

  if (!stem) {
    stem = sanitizeStem(fallbackBase)
  }

  if (!stem) {
    stem = 'media'
  }

  return `${stem}.${ext}`
}

function validateDeclaredAndSniffedMime(
  buffer: Buffer,
  declaredMime?: string,
  dataUriMime?: string,
): AllowedMediaMimeType {
  const sniffed = sniffAllowedMimeType(buffer)
  if (!sniffed) {
    throw new APIError(
      'Unsupported or unrecognized file format. Allowed types: JPEG, PNG, WebP, AVIF, GIF, MP4, WebM, PDF.',
      400,
    )
  }

  const normalizedDeclared = declaredMime?.trim().toLowerCase()
  if (normalizedDeclared) {
    if (!isAllowedMimeType(normalizedDeclared)) {
      throw new APIError(`Unsupported MIME type "${declaredMime}".`, 400)
    }
    if (normalizedDeclared !== sniffed) {
      throw new APIError(
        `Declared MIME type "${normalizedDeclared}" does not match file signature "${sniffed}".`,
        400,
      )
    }
  }

  const normalizedDataUri = dataUriMime?.trim().toLowerCase()
  if (normalizedDataUri) {
    if (!isAllowedMimeType(normalizedDataUri)) {
      throw new APIError(`Unsupported data URI MIME type "${dataUriMime}".`, 400)
    }
    if (normalizedDataUri !== sniffed) {
      throw new APIError(
        `Data URI MIME type "${normalizedDataUri}" does not match file signature "${sniffed}".`,
        400,
      )
    }
  }

  const maxBytes = maxBytesForMime(sniffed)
  if (buffer.byteLength > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024))
    throw new APIError(`File exceeds the maximum allowed size of ${maxMb} MB.`, 400)
  }

  return sniffed
}

export function decodeBase64Media(input: {
  base64: string
  mimeType?: string
  filename?: string
  alt: string
}): { file: PayloadFile; mimeType: AllowedMediaMimeType } {
  const trimmed = input.base64.trim()
  if (!trimmed) {
    throw new APIError('Base64 media payload is empty.', 400)
  }

  let dataUriMime: string | undefined
  let rawPayload = trimmed
  const dataUriMatch = trimmed.match(DATA_URI_PATTERN)
  if (dataUriMatch) {
    dataUriMime = dataUriMatch[1]
    rawPayload = dataUriMatch[2] ?? ''
  }

  const compact = rawPayload.replace(/\s+/g, '')
  if (!compact || !BASE64_PATTERN.test(compact)) {
    throw new APIError('Invalid base64 media payload.', 400)
  }

  // Avoid allocating an excessively large buffer before validating decoded size.
  const maxEncodedLength = Math.ceil((MAX_VIDEO_FILE_BYTES * 4) / 3) + 4
  if (compact.length > maxEncodedLength) {
    throw new APIError('Encoded media payload exceeds maximum allowed size.', 400)
  }

  const buffer = Buffer.from(compact, 'base64')
  if (buffer.byteLength === 0) {
    throw new APIError('Decoded media payload is empty.', 400)
  }

  const verifiedMime = validateDeclaredAndSniffedMime(buffer, input.mimeType, dataUriMime)
  const name = sanitizeMediaFilename(input.filename, input.alt, verifiedMime)

  return {
    mimeType: verifiedMime,
    file: {
      name,
      data: buffer,
      mimetype: verifiedMime,
      size: buffer.byteLength,
    },
  }
}

export type FetchRemoteMediaDeps = {
  lookupFn?: (hostname: string, options: { all: true }) => Promise<Array<{ address: string }>>
  fetchFn?: typeof fetch
}

function assertSafeRemoteUrl(rawUrl: string): URL {
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    throw new APIError('Invalid sourceUrl.', 400)
  }

  if (parsed.protocol !== 'https:') {
    throw new APIError('sourceUrl must use HTTPS.', 400)
  }

  if (parsed.username || parsed.password) {
    throw new APIError('sourceUrl must not contain embedded credentials.', 400)
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new APIError('sourceUrl points to a disallowed host.', 400)
  }

  return parsed
}

async function assertPublicHost(
  parsed: URL,
  lookupFn: (hostname: string, options: { all: true }) => Promise<Array<{ address: string }>>,
): Promise<void> {
  const hostname = parsed.hostname.replace(/^\[|\]$/g, '')
  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new APIError('sourceUrl points to a private or reserved IP address.', 400)
    }
    return
  }

  let records: Array<{ address: string }>
  try {
    records = await lookupFn(hostname, { all: true })
  } catch {
    throw new APIError('Could not resolve sourceUrl hostname.', 400)
  }

  if (!records || records.length === 0) {
    throw new APIError('sourceUrl hostname did not resolve to any address.', 400)
  }

  for (const record of records) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new APIError('sourceUrl resolves to a private or reserved IP address.', 400)
    }
  }
}

async function readResponseWithLimit(response: Response, limitBytes: number): Promise<Buffer> {
  const contentLengthHeader = response.headers.get('content-length')
  if (contentLengthHeader) {
    const contentLength = Number.parseInt(contentLengthHeader, 10)
    if (Number.isFinite(contentLength) && contentLength > limitBytes) {
      const maxMb = Math.round(limitBytes / (1024 * 1024))
      throw new APIError(`Remote file exceeds the maximum allowed size of ${maxMb} MB.`, 400)
    }
  }

  if (!response.body) {
    const arrayBuffer = await response.arrayBuffer()
    if (arrayBuffer.byteLength > limitBytes) {
      const maxMb = Math.round(limitBytes / (1024 * 1024))
      throw new APIError(`Remote file exceeds the maximum allowed size of ${maxMb} MB.`, 400)
    }
    return Buffer.from(arrayBuffer)
  }

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let totalBytes = 0

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (!value) continue
    totalBytes += value.byteLength
    if (totalBytes > limitBytes) {
      await reader.cancel().catch(() => {})
      const maxMb = Math.round(limitBytes / (1024 * 1024))
      throw new APIError(`Remote file exceeds the maximum allowed size of ${maxMb} MB.`, 400)
    }
    chunks.push(value)
  }

  return Buffer.concat(chunks, totalBytes)
}

export async function fetchRemoteMedia(
  input: {
    sourceUrl: string
    mimeType?: string
    filename?: string
    alt: string
  },
  deps: FetchRemoteMediaDeps = {},
): Promise<{ file: PayloadFile; mimeType: AllowedMediaMimeType }> {
  const lookupFn = deps.lookupFn ?? ((hostname, options) => dns.lookup(hostname, options))
  const fetchFn = deps.fetchFn ?? fetch

  let currentUrl = assertSafeRemoteUrl(input.sourceUrl)

  for (let redirectCount = 0; redirectCount <= MAX_MEDIA_REDIRECTS; redirectCount++) {
    await assertPublicHost(currentUrl, lookupFn)

    const response = await fetchFn(currentUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(MEDIA_FETCH_TIMEOUT_MS),
    })

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location')
      if (!location) {
        throw new APIError('Remote server returned a redirect without a Location header.', 400)
      }
      if (redirectCount >= MAX_MEDIA_REDIRECTS) {
        throw new APIError('Too many redirects while fetching sourceUrl.', 400)
      }
      currentUrl = assertSafeRemoteUrl(new URL(location, currentUrl).toString())
      continue
    }

    if (!response.ok) {
      throw new APIError(`Failed to fetch sourceUrl (HTTP ${response.status}).`, 400)
    }

    const buffer = await readResponseWithLimit(response, MAX_VIDEO_FILE_BYTES)
    if (buffer.byteLength === 0) {
      throw new APIError('Remote media file is empty.', 400)
    }

    const verifiedMime = validateDeclaredAndSniffedMime(buffer, input.mimeType)
    const inferredName =
      input.filename?.trim() || path.posix.basename(currentUrl.pathname || '') || undefined
    const name = sanitizeMediaFilename(inferredName, input.alt, verifiedMime)

    return {
      mimeType: verifiedMime,
      file: {
        name,
        data: buffer,
        mimetype: verifiedMime,
        size: buffer.byteLength,
      },
    }
  }

  throw new APIError('Too many redirects while fetching sourceUrl.', 400)
}
