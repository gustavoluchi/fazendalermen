type LexicalTextNode = {
  type: 'text'
  detail: 0
  format: 0
  mode: 'normal'
  style: ''
  text: string
  version: 1
}

type LexicalParagraphNode = {
  type: 'paragraph'
  children: LexicalTextNode[]
  direction: 'ltr'
  format: ''
  indent: 0
  textFormat: 0
  version: 1
}

export type LexicalRichText = {
  root: {
    type: 'root'
    children: LexicalParagraphNode[]
    direction: 'ltr'
    format: ''
    indent: 0
    version: 1
  }
}

export function plainTextToLexical(text: string): LexicalRichText | null {
  const lines = text
    .replace(/\r\n/g, '\n')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)

  if (lines.length === 0) {
    return null
  }

  return {
    root: {
      type: 'root',
      children: lines.map((line) => ({
        type: 'paragraph',
        children: [
          {
            type: 'text',
            detail: 0,
            format: 0,
            mode: 'normal',
            style: '',
            text: line,
            version: 1,
          },
        ],
        direction: 'ltr',
        format: '',
        indent: 0,
        textFormat: 0,
        version: 1,
      })),
      direction: 'ltr',
      format: '',
      indent: 0,
      version: 1,
    },
  }
}

function collectNodeText(node: unknown): string {
  if (!node || typeof node !== 'object') return ''
  const record = node as Record<string, unknown>
  if (typeof record.text === 'string') {
    return record.text
  }
  if (record.type === 'linebreak') {
    return '\n'
  }
  if (Array.isArray(record.children)) {
    return record.children.map(collectNodeText).join('')
  }
  return ''
}

export function lexicalToPlainText(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null
  const root = (value as Record<string, unknown>).root
  if (!root || typeof root !== 'object') return null
  const children = (root as Record<string, unknown>).children
  if (!Array.isArray(children) || children.length === 0) return null

  const blocks = children
    .map((child) => collectNodeText(child).trim())
    .filter((text) => text.length > 0)

  return blocks.length > 0 ? blocks.join('\n\n') : null
}
