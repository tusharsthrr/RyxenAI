import { useState } from 'react'
import Markdown from 'react-markdown'
import gfm from 'remark-gfm'
import math from 'remark-math'
import katex from 'rehype-katex'
import 'katex/dist/katex.min.css'
import Highlight from 'react-syntax-highlighter/dist/esm/light'
import javascript from 'react-syntax-highlighter/dist/esm/languages/hljs/javascript'
import typescript from 'react-syntax-highlighter/dist/esm/languages/hljs/typescript'
import python from 'react-syntax-highlighter/dist/esm/languages/hljs/python'
import json from 'react-syntax-highlighter/dist/esm/languages/hljs/json'
import bash from 'react-syntax-highlighter/dist/esm/languages/hljs/bash'
for (const [name, grammar] of Object.entries({ javascript, typescript, python, json, bash }))
  Highlight.registerLanguage(name, grammar)

function Block({ value, language }: { value: string; language: string }) {
  const [label, set] = useState('Copy code')
  return (
    <div className="code">
      <button
        onClick={() =>
          navigator.clipboard
            .writeText(value)
            .then(() => set('Copied'))
            .catch(() => set('Copy failed'))
        }
      >
        {label}
      </button>
      <Highlight language={language} useInlineStyles={false}>
        {value}
      </Highlight>
    </div>
  )
}

export default function ResponseText({ text }: { text: string }) {
  return (
    <Markdown
      remarkPlugins={[gfm, math]}
      rehypePlugins={[[katex, { trust: false, maxExpand: 500, maxSize: 10 }]]}
      components={{
        img: ({ alt }) => <span>{alt}</span>,
        pre: ({ node, children }) => {
          const el = node?.children[0]
          if (el?.type !== 'element' || el.tagName !== 'code' || el.children[0]?.type !== 'text')
            return <pre>{children}</pre>
          const language = /language-([\w-]+)/.exec(String(el.properties.className))?.[1] || 'text'
          return <Block value={el.children[0].value} language={language} />
        },
      }}
    >
      {text}
    </Markdown>
  )
}
