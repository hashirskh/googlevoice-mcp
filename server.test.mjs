import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

test('MCP schemas enforce one string recipient and setup keeps writes disabled', async () => {
  const client = new Client({ name: 'schema-regression', version: '1.0' })
  try {
    await client.connect(new StdioClientTransport({
      command: process.execPath, args: ['dist/server.js'],
      env: {
        ...process.env, GOOGLEVOICE_ALLOW_WRITES: '0', GOOGLEVOICE_LIVE_CHIPS_VERIFIED: '0',
        GOOGLEVOICE_STATE_DIR: join(tmpdir(), 'googlevoice-schema-' + randomUUID()),
      },
    }))
    const { tools } = await client.listTools()
    for (const name of ['gv_send_sms', 'gv_preview_sms']) {
      const schema = tools.find(tool => tool.name === name).inputSchema
      assert.equal(schema.properties.phone_number.type, 'string')
      assert.equal(schema.additionalProperties, false)
      assert.deepEqual(schema.required, ['phone_number', 'text'])
      for (const args of [
        { phone_number: ['+12025550123'], text: 'Preview' },
        { phone_number: '+12025550123', text: 'Preview', phone_numbers: ['+12025550124'] },
        { phone_number: '+12025550123', text: '' },
      ]) {
        const result = await client.callTool({ name, arguments: args })
        assert.equal(result.isError, true)
      }
    }
    const blocked = await client.callTool({ name: 'gv_send_sms', arguments: { phone_number: '+12025550123', text: 'Do not send' } })
    assert.equal(blocked.isError, true)
    assert.match(blocked.content[0].text, /Writes disabled/)
  } finally { await client.close() }
})
