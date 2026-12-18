'use client'
import { Highlight, themes } from 'prism-react-renderer'
import type React from 'react'
import { CopyButton } from './CopyButton'

type Props = {
  code: string
  language?: string
}

export const Code: React.FC<Props> = ({ code, language = '' }) => {
  if (!code) return null

  return (
    <Highlight code={code} language={language} theme={themes.vsDark}>
      {({ getLineProps, getTokenProps, tokens }) => (
        <pre className="border-border overflow-x-auto rounded border bg-black p-4 text-xs">
          {tokens.map((line, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: Static syntax-highlighted code lines have no stable ID
            <div key={i} {...getLineProps({ className: 'table-row', line })}>
              <span className="table-cell text-right text-white/25 select-none">{i + 1}</span>
              <span className="table-cell pl-4">
                {line.map((token, key) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: Static syntax-highlighted tokens have no stable ID
                  <span key={key} {...getTokenProps({ token })} />
                ))}
              </span>
            </div>
          ))}
          <CopyButton code={code} />
        </pre>
      )}
    </Highlight>
  )
}
