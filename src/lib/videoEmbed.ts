export type VideoEmbed = {
  provider: 'youtube' | 'vimeo'
  embedUrl: string
}

const YOUTUBE_ID_PATTERN = /^[a-zA-Z0-9_-]{6,20}$/
const VIMEO_ID_PATTERN = /^\d{1,15}$/

export function parseVideoEmbedUrl(rawUrl: string): VideoEmbed | null {
  let url: URL
  try {
    url = new URL(rawUrl.trim())
  } catch {
    return null
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return null
  }

  const host = url.hostname.toLowerCase().replace(/^www\./, '')
  const segments = url.pathname.split('/').filter(Boolean)

  if (host === 'youtu.be') {
    const id = segments[0]
    if (id && YOUTUBE_ID_PATTERN.test(id)) {
      return {
        provider: 'youtube',
        embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
      }
    }
    return null
  }

  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
    if (url.pathname === '/watch') {
      const id = url.searchParams.get('v')
      if (id && YOUTUBE_ID_PATTERN.test(id)) {
        return {
          provider: 'youtube',
          embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
        }
      }
      return null
    }
    if ((segments[0] === 'embed' || segments[0] === 'shorts') && segments[1]) {
      const id = segments[1]
      if (YOUTUBE_ID_PATTERN.test(id)) {
        return {
          provider: 'youtube',
          embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
        }
      }
    }
    return null
  }

  if (host === 'vimeo.com') {
    const id = segments[0]
    if (id && VIMEO_ID_PATTERN.test(id)) {
      return {
        provider: 'vimeo',
        embedUrl: `https://player.vimeo.com/video/${id}`,
      }
    }
    return null
  }

  if (host === 'player.vimeo.com' && segments[0] === 'video' && segments[1]) {
    const id = segments[1]
    if (VIMEO_ID_PATTERN.test(id)) {
      return {
        provider: 'vimeo',
        embedUrl: `https://player.vimeo.com/video/${id}`,
      }
    }
  }

  return null
}
