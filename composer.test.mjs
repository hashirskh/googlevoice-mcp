import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright'
import { createSendUI, chipNumbers } from './dist/actions.js'
import { SafeSender } from './dist/safe-send.js'

function findChrome() {
  const candidates = [
    process.env.GOOGLEVOICE_TEST_CHROME_PATH, process.env.GOOGLEVOICE_CHROME_PATH,
    join(process.env.PROGRAMFILES || 'C:/Program Files', 'Google/Chrome/Application/chrome.exe'),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    chromium.executablePath(),
  ]
  for (const path of candidates) if (path && existsSync(path)) return path
  for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) {
    try { return execFileSync('which', [name], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() } catch {}
  }
}
const executablePath = findChrome()
let browser
before(async () => { if (executablePath) browser = await chromium.launch({ executablePath, headless: true }) })
after(async () => { await browser?.close() })
const phone = '+12025550123'
const message = 'Good Morning,\n\nComplete multiline message.\nLast line.'

async function fixture(options = {}) {
  const settings = { modern: true, chipDelay: 100, truncate: false, reject: false, ...options }
  const context = await browser.newContext()
  const page = await context.newPage()
  let clicks = 0
  await page.exposeFunction('recordSend', () => { clicks++ })
  // Every request is fulfilled locally. These tests never contact Google Voice.
  await page.route('**/*', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: `
    <meta charset="utf-8">
    <style>.subject-content-container.bubble { white-space: pre-wrap; }</style>
    <button aria-label="Send new message">New message</button>
    <div aria-label="Select recipients"></div>
    <input id="recipient" placeholder="Type a name or phone number">
    <button class="send-to-label" hidden></button>
    <textarea placeholder="${settings.modern ? 'Text message' : 'Type a message'}" aria-label="${settings.modern ? 'Text message' : 'Type a message'}" hidden></textarea>
    <button aria-label="Send message" disabled>Send</button>
    <div id="messages"></div>
    <script>
      const settings = ${JSON.stringify(settings)}
      const recipient = document.getElementById('recipient')
      const suggestion = document.querySelector('.send-to-label')
      const composer = document.querySelector('textarea')
      const send = document.querySelector('[aria-label="Send message"]')
      let selectedPhone = ''
      recipient.addEventListener('input', () => {
        suggestion.hidden = !recipient.value
        suggestion.textContent = 'Send to ' + recipient.value
      })
      suggestion.addEventListener('click', () => {
        selectedPhone = recipient.value
        recipient.value = ''
        recipient.placeholder = settings.modern ? 'Anyone else?' : 'Add recipients'
        suggestion.hidden = true
        const chip = document.createElement('mat-chip-row')
        const remove = document.createElement('button')
        remove.setAttribute('gv-test-id', 'chip-item-remove')
        chip.append(remove)
        document.querySelector('[aria-label="Select recipients"]').append(chip)
        setTimeout(() => remove.setAttribute('aria-label', 'Remove \u202a' + selectedPhone + '\u202c?'), settings.chipDelay)
        remove.addEventListener('click', () => { chip.remove(); recipient.placeholder = 'Type a name or phone number' })
        composer.hidden = false
      })
      composer.addEventListener('input', () => {
        if (settings.truncate && composer.value) composer.value = composer.value.slice(0, -1)
        send.disabled = !composer.value
      })
      send.addEventListener('click', () => {
        window.recordSend()
        const row = document.createElement('div')
        row.className = 'message-row outgoing'
        const bubble = document.createElement('div')
        bubble.className = 'subject-content-container bubble'
        bubble.textContent = composer.value
        row.append(bubble)
        document.getElementById('messages').append(row)
        composer.value = ''
        if (settings.reject) {
          history.replaceState({}, '', '?itemId=client:pending-1')
          setTimeout(() => {
            const error = document.createElement('div')
            error.setAttribute('role', 'alert')
            error.textContent = 'Message not delivered. You’ve sent too many messages.'
            document.getElementById('messages').append(error)
          }, 50)
        } else history.replaceState({}, '', '?itemId=' + encodeURIComponent('t.' + selectedPhone))
      })
    </script>
  ` }))
  await page.goto('https://voice.google.com/u/0/messages')
  return { page, ui: createSendUI(page, phone, message), get clicks() { return clicks }, close: () => context.close() }
}

for (const modern of [false, true]) {
  test('real browser preview supports ' + (modern ? 'current' : 'legacy') + ' labels and delayed directional chip labels', { skip: !executablePath }, async () => {
    const f = await fixture({ modern })
    try {
      await new SafeSender().preview(f.ui, phone, message)
      assert.equal(f.clicks, 0)
      assert.deepEqual(await f.ui.snapshot(), { chips: [], recipient: '', text: '' })
    } finally { await f.close() }
  })
}

test('real browser send uses the same composer path and clicks once', { skip: !executablePath }, async () => {
  const f = await fixture()
  try {
    const sender = new SafeSender()
    await sender.preview(f.ui, phone, message)
    assert.equal(await sender.send(f.ui, phone, message), 't.' + phone)
    assert.equal(f.clicks, 1)
  } finally { await f.close() }
})

for (const change of ['extra recipient input', 'second chip', 'different phone', 'changed text']) {
  test('atomic browser verification rejects ' + change, { skip: !executablePath }, async () => {
    const f = await fixture()
    try {
      await f.ui.add(phone)
      await f.ui.fill(message)
      await f.ui.verify()
      assert.deepEqual(await chipNumbers(f.page), [phone])
      await f.page.evaluate(change => {
        if (change === 'extra recipient input') document.querySelector('input').value = '+12025550124'
        if (change === 'second chip') {
          const chip = document.querySelector('mat-chip-row')
          chip.parentElement.append(chip.cloneNode(true))
        }
        if (change === 'different phone') document.querySelector('[gv-test-id="chip-item-remove"]').setAttribute('aria-label', 'Remove +12025550124?')
        if (change === 'changed text') document.querySelector('textarea').value = 'Truncated'
      }, change)
      await assert.rejects(f.ui.clickOnce(), /Final recipient\/text\/button verification failed/)
      assert.equal(f.clicks, 0)
    } finally { await f.close() }
  })
}

test('real browser preview rejects a changed message and clears the draft', { skip: !executablePath }, async () => {
  const f = await fixture({ truncate: true })
  try {
    await assert.rejects(new SafeSender().preview(f.ui, phone, message), /Complete message text mismatch/)
    assert.equal(f.clicks, 0)
    assert.deepEqual(await f.ui.snapshot(), { chips: [], recipient: '', text: '' })
  } finally { await f.close() }
})

test('a delayed Google Voice limit error is reported after conversation confirmation times out', { skip: !executablePath }, async () => {
  const f = await fixture({ reject: true })
  try {
    const sender = new SafeSender()
    await assert.rejects(sender.send(f.ui, phone, message), /Google Voice reports: Message not delivered\. You’ve sent too many messages/)
    await assert.rejects(sender.send(f.ui, phone, message), /human review/)
    assert.equal(f.clicks, 1)
  } finally { await f.close() }
})
