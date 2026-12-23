import { describe, expect, it } from 'vitest'
import { parseVideoEmbedUrl } from '@/lib/videoEmbed'

describe('parseVideoEmbedUrl', () => {
  it('parses standard YouTube watch URLs', () => {
    expect(parseVideoEmbedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toStrictEqual({
      provider: 'youtube',
      embedUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    })
  })

  it('parses youtu.be short URLs', () => {
    expect(parseVideoEmbedUrl('https://youtu.be/dQw4w9WgXcQ?t=42')).toStrictEqual({
      provider: 'youtube',
      embedUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    })
  })

  it('parses YouTube shorts and embed URLs', () => {
    expect(parseVideoEmbedUrl('https://youtube.com/shorts/abc123XYZ')).toStrictEqual({
      provider: 'youtube',
      embedUrl: 'https://www.youtube-nocookie.com/embed/abc123XYZ',
    })
    expect(parseVideoEmbedUrl('https://www.youtube-nocookie.com/embed/abc123XYZ')).toStrictEqual({
      provider: 'youtube',
      embedUrl: 'https://www.youtube-nocookie.com/embed/abc123XYZ',
    })
  })

  it('parses Vimeo URLs', () => {
    expect(parseVideoEmbedUrl('https://vimeo.com/123456789')).toStrictEqual({
      provider: 'vimeo',
      embedUrl: 'https://player.vimeo.com/video/123456789',
    })
    expect(parseVideoEmbedUrl('https://player.vimeo.com/video/987654321')).toStrictEqual({
      provider: 'vimeo',
      embedUrl: 'https://player.vimeo.com/video/987654321',
    })
  })

  it('rejects unsupported hosts, non-http protocols, and malformed IDs', () => {
    expect(parseVideoEmbedUrl('javascript:alert(1)')).toBeNull()
    expect(parseVideoEmbedUrl('https://example.com/watch?v=dQw4w9WgXcQ')).toBeNull()
    expect(parseVideoEmbedUrl('https://www.youtube.com/watch?v=bad/id')).toBeNull()
    expect(parseVideoEmbedUrl('https://vimeo.com/not-a-number')).toBeNull()
    expect(parseVideoEmbedUrl('not a url')).toBeNull()
  })
})
