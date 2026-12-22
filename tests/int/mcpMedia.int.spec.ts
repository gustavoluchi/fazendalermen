import { describe, expect, it, vi } from 'vitest'

import {
  decodeBase64Media,
  fetchRemoteMedia,
  isPrivateOrReservedIp,
  sanitizeMediaFilename,
  sniffAllowedMimeType,
} from '@/lib/mcp/media'
import { lexicalToPlainText, plainTextToLexical } from '@/lib/mcp/richText'

const VALID_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const VALID_PNG_BUFFER = Buffer.from(VALID_PNG_BASE64, 'base64')

describe('MCP media and richText helpers', () => {
  describe('sniffAllowedMimeType', () => {
    it('detects all supported binary signatures and rejects unknown bytes', () => {
      expect(sniffAllowedMimeType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg')
      expect(sniffAllowedMimeType(VALID_PNG_BUFFER)).toBe('image/png')
      expect(sniffAllowedMimeType(Buffer.from('GIF89a\x01\x00', 'ascii'))).toBe('image/gif')
      expect(sniffAllowedMimeType(Buffer.from('RIFF\x24\x00\x00\x00WEBP', 'ascii'))).toBe(
        'image/webp',
      )
      expect(sniffAllowedMimeType(Buffer.from('%PDF-1.7\n', 'ascii'))).toBe('application/pdf')
      expect(sniffAllowedMimeType(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01]))).toBe('video/webm')

      // MP4 ftyp isom
      const mp4 = Buffer.alloc(16)
      mp4.writeUInt32BE(16, 0)
      mp4.write('ftyp', 4, 'ascii')
      mp4.write('isom', 8, 'ascii')
      expect(sniffAllowedMimeType(mp4)).toBe('video/mp4')

      // AVIF ftyp avif
      const avif = Buffer.alloc(20)
      avif.writeUInt32BE(20, 0)
      avif.write('ftyp', 4, 'ascii')
      avif.write('mif1', 8, 'ascii')
      avif.write('avif', 16, 'ascii')
      expect(sniffAllowedMimeType(avif)).toBe('image/avif')

      // Unknown / executable / HTML
      expect(sniffAllowedMimeType(Buffer.from('<html><body>nope</body></html>'))).toBeNull()
    })
  })

  describe('sanitizeMediaFilename', () => {
    it('strips traversal paths, normalizes diacritics, and enforces sniffed extension', () => {
      expect(sanitizeMediaFilename('../../secret/Coração do Touro.jpeg', 'alt', 'image/png')).toBe(
        'Coracao-do-Touro.png',
      )
      expect(sanitizeMediaFilename('..\\evil\\photo.exe', 'Meu Lote', 'image/jpeg')).toBe(
        'photo.jpg',
      )
      expect(sanitizeMediaFilename(undefined, 'Touro Angus PO — FL 208', 'image/webp')).toBe(
        'Touro-Angus-PO-FL-208.webp',
      )
    })
  })

  describe('decodeBase64Media', () => {
    it('decodes raw base64 and data URIs with matching MIME type', () => {
      const raw = decodeBase64Media({
        base64: VALID_PNG_BASE64,
        mimeType: 'image/png',
        filename: 'teste.png',
        alt: 'Imagem teste',
      })
      expect(raw.mimeType).toBe('image/png')
      expect(raw.file.name).toBe('teste.png')
      expect(raw.file.size).toBe(VALID_PNG_BUFFER.byteLength)

      const dataUri = decodeBase64Media({
        base64: `data:image/png;base64,${VALID_PNG_BASE64}`,
        alt: 'Data URI',
      })
      expect(dataUri.mimeType).toBe('image/png')
      expect(dataUri.file.name).toBe('Data-URI.png')
    })

    it('rejects MIME mismatches and invalid base64 payloads', () => {
      expect(() =>
        decodeBase64Media({
          base64: VALID_PNG_BASE64,
          mimeType: 'image/jpeg',
          alt: 'Mismatch',
        }),
      ).toThrow(/does not match file signature/i)

      expect(() =>
        decodeBase64Media({
          base64: 'not!!!valid@@@base64',
          alt: 'Invalid',
        }),
      ).toThrow(/Invalid base64/i)

      expect(() =>
        decodeBase64Media({
          base64: Buffer.from('<script>alert(1)</script>').toString('base64'),
          alt: 'HTML disguised',
        }),
      ).toThrow(/Unsupported or unrecognized/i)
    })
  })

  describe('isPrivateOrReservedIp', () => {
    it('flags loopback, private, link-local, metadata, and IPv4-mapped addresses', () => {
      for (const ip of [
        '127.0.0.1',
        '10.0.0.1',
        '172.16.0.1',
        '192.168.1.1',
        '169.254.169.254',
        '0.0.0.0',
        '::1',
        'fc00::1',
        'fe80::1',
        '::ffff:127.0.0.1',
        '::ffff:7f00:1',
      ]) {
        expect(isPrivateOrReservedIp(ip)).toBe(true)
      }

      expect(isPrivateOrReservedIp('93.184.216.34')).toBe(false)
      expect(isPrivateOrReservedIp('2606:2800:220:1:248:1893:25c8:1946')).toBe(false)
    })
  })

  describe('fetchRemoteMedia SSRF protections', () => {
    it('rejects non-HTTPS, credentials, localhost, and private IPs before fetching', async () => {
      const fetchFn = vi.fn<typeof fetch>()
      const lookupPublic = vi.fn(async () => [{ address: '93.184.216.34' }])

      await expect(
        fetchRemoteMedia(
          { sourceUrl: 'http://example.com/photo.png', alt: 'HTTP' },
          { fetchFn, lookupFn: lookupPublic },
        ),
      ).rejects.toThrow(/HTTPS/i)

      await expect(
        fetchRemoteMedia(
          { sourceUrl: 'https://user:pass@example.com/photo.png', alt: 'Creds' },
          { fetchFn, lookupFn: lookupPublic },
        ),
      ).rejects.toThrow(/credentials/i)

      await expect(
        fetchRemoteMedia(
          { sourceUrl: 'https://localhost/photo.png', alt: 'Localhost' },
          { fetchFn, lookupFn: lookupPublic },
        ),
      ).rejects.toThrow(/disallowed host/i)

      await expect(
        fetchRemoteMedia(
          { sourceUrl: 'https://169.254.169.254/latest/meta-data', alt: 'Metadata' },
          { fetchFn, lookupFn: lookupPublic },
        ),
      ).rejects.toThrow(/private or reserved/i)

      await expect(
        fetchRemoteMedia(
          { sourceUrl: 'https://internal.example.com/photo.png', alt: 'Private DNS' },
          {
            fetchFn,
            lookupFn: async () => [{ address: '10.0.0.5' }],
          },
        ),
      ).rejects.toThrow(/private or reserved/i)

      expect(fetchFn).not.toHaveBeenCalled()
    })

    it('blocks redirects to private IPs and excessive redirect chains', async () => {
      const fetchRedirectPrivate = vi.fn<typeof fetch>().mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: { location: 'https://127.0.0.1/secret.png' },
        }),
      )
      await expect(
        fetchRemoteMedia(
          { sourceUrl: 'https://public.example.com/start.png', alt: 'Redirect SSRF' },
          {
            fetchFn: fetchRedirectPrivate,
            lookupFn: async () => [{ address: '93.184.216.34' }],
          },
        ),
      ).rejects.toThrow(/private or reserved/i)

      const fetchLoop = vi.fn<typeof fetch>().mockImplementation(
        async () =>
          new Response(null, {
            status: 302,
            headers: { location: 'https://public.example.com/next.png' },
          }),
      )
      await expect(
        fetchRemoteMedia(
          { sourceUrl: 'https://public.example.com/loop.png', alt: 'Too many redirects' },
          {
            fetchFn: fetchLoop,
            lookupFn: async () => [{ address: '93.184.216.34' }],
          },
        ),
      ).rejects.toThrow(/Too many redirects/i)
    })

    it('downloads and sniffs valid PNG from a public host', async () => {
      const fetchOk = vi.fn<typeof fetch>().mockResolvedValueOnce(
        new Response(VALID_PNG_BUFFER, {
          status: 200,
          headers: {
            'content-type': 'image/png',
            'content-length': String(VALID_PNG_BUFFER.byteLength),
          },
        }),
      )

      const result = await fetchRemoteMedia(
        { sourceUrl: 'https://public.example.com/photos/touro.png', alt: 'Touro Angus' },
        {
          fetchFn: fetchOk,
          lookupFn: async () => [{ address: '93.184.216.34' }],
        },
      )

      expect(result.mimeType).toBe('image/png')
      expect(result.file.name).toBe('touro.png')
      expect(result.file.size).toBe(VALID_PNG_BUFFER.byteLength)
    })
  })

  describe('plainTextToLexical / lexicalToPlainText', () => {
    it('round-trips multi-paragraph text and returns null for empty input', () => {
      expect(plainTextToLexical('   \n  ')).toBeNull()
      const lexical = plainTextToLexical('Primeiro parágrafo.\n\nSegundo parágrafo.')
      expect(lexical).not.toBeNull()
      expect(lexicalToPlainText(lexical)).toBe('Primeiro parágrafo.\n\nSegundo parágrafo.')
      expect(lexicalToPlainText(null)).toBeNull()
    })
  })
})
