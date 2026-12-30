import { mock } from 'node:test'
import assert from 'node:assert/strict'
let inputs = [],
  output
mock.module('@netlify/database', {
  namedExports: { getDatabase: () => ({ sql: async () => [{ username: 'qa', used: 1 }] }) },
})
mock.module('openai', {
  defaultExport: class {
    chat = {
      completions: {
        create: async (params) => {
          inputs.push(params)
          if (!params.stream) return { choices: [{ message: { content: output } }] }
          return {
            controller: new AbortController(),
            async *[Symbol.asyncIterator]() {
              for (const delta of [output.slice(0, 8), output.slice(8)])
                yield { choices: [{ delta: { content: delta } }] }
              yield { choices: [{ delta: {}, finish_reason: 'stop' }] }
            },
          }
        },
      },
    }
  },
})
const { default: api } = await import('../netlify/functions/api.mts')
for (const guest of [true, false])
  for (const stream of [true, false])
    for (const lang of ['english', 'hindi', 'hinglish']) {
      const ask = async (value) => {
        output = value
        return api(
          new Request('https://example.invalid/api/' + (guest ? 'guest/' : '') + 'chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Ultron-Account': 'qa' },
            body: JSON.stringify({
              conversationId: crypto.randomUUID(),
              stream,
              language: lang,
              messages: [{ role: 'user', content: 'Hello' }],
            }),
          }),
          { cookies: { get: () => '' }, ip: '127.0.0.1' },
        )
      }
      const res = await ask('Hello there')
      assert.equal(res.status, 200)
      assert.match(await res.text(), /Hello there/)
      const { messages } = inputs.at(-1)
      assert.equal(messages[0].role, 'system')
      assert.match(messages[0].content, /Tushar Kumar Suthar/)
      assert.ok(messages[0].content.includes(lang))
      const bad = await ask("Here's a thinking process: hidden")
      assert.doesNotMatch(await bad.text(), /hidden/)
    }
console.log('Passed 24 hosted handler fixtures')
