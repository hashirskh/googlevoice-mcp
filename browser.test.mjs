import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { WINDOWS_CHROME_PROCESS_SCRIPT } from './dist/browser.js'

const profile = 'C:\\Private Data\\voice-profile'
const plain = 'C:\\Private\\voice-profile'
const cases = [
  { name: 'quoted profile value', profile, lines: ['chrome.exe --remote-debugging-port=19224 --user-data-dir="' + profile + '"'], count: 1 },
  { name: 'quoted whole arguments', profile, lines: ['chrome.exe "--remote-debugging-port=19224" "--user-data-dir=' + profile + '"'], count: 1 },
  { name: 'unquoted profile value', profile: plain, lines: ['chrome.exe --remote-debugging-port=19224 --user-data-dir=' + plain], count: 1 },
  { name: 'different profile rejected', profile, lines: ['chrome.exe --remote-debugging-port=19224 --user-data-dir=C:\\Other'], count: 0 },
  { name: 'different port rejected', profile, lines: ['chrome.exe --remote-debugging-port=19225 --user-data-dir="' + profile + '"'], count: 0 },
  { name: 'renderer processes excluded', profile, lines: ['chrome.exe --type=renderer --remote-debugging-port=19224 --user-data-dir="' + profile + '"'], count: 0 },
  { name: 'duplicate roots remain ambiguous', profile: plain, lines: Array(2).fill('chrome.exe --remote-debugging-port=19224 --user-data-dir=' + plain), count: 2 },
]

for (const example of cases) {
  test('Windows Chrome identity ' + example.name, { skip: process.platform !== 'win32' }, () => {
    const script = WINDOWS_CHROME_PROCESS_SCRIPT.replace(
      'Get-CimInstance Win32_Process -Filter "Name = \'chrome.exe\'"',
      '(ConvertFrom-Json $env:GV_TEST_PROCESSES)',
    )
    assert.notEqual(script, WINDOWS_CHROME_PROCESS_SCRIPT)
    const output = execFileSync('powershell.exe', ['-NoProfile', '-Command', script], {
      encoding: 'utf8', timeout: 10000,
      env: {
        ...process.env, GV_EXPECTED_PROFILE: example.profile, GV_EXPECTED_PORT: '19224',
        GV_TEST_PROCESSES: JSON.stringify(example.lines.map(CommandLine => ({ CommandLine }))),
      },
    })
    assert.equal(Number(output.trim()), example.count)
  })
}
