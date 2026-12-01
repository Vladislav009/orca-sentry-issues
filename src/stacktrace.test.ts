import { assert, test } from 'orca/testing'
import { eventTrace } from './stacktrace'

test('formats chained exceptions with newest frame first and source context, excluding locals', () => {
  const trace = eventTrace({ eventID: 'abc', dateCreated: '2026-12-01', entries: [{ type: 'exception', data: { values: [
    { type: 'Error', value: 'failed', stacktrace: { frames: [
      { function: 'main', filename: 'app.ts', lineNo: 1 },
      { function: 'load', filename: 'app.ts', lineNo: 42, colNo: 3, inApp: true, context: [[41, 'before'], [42, 'throw error']], vars: { password: 'secret' } }
    ] } },
    { type: 'Cause', value: 'root', stacktrace: {}, rawStacktrace: { frames: [{ function: 'root', absPath: '/root.ts', lineNo: 7 }] } }
  ] } }] })
  assert.ok(trace.text.includes('#0 load at app.ts:42:3 [app]\n    throw error'))
  assert.ok(trace.text.indexOf('load at') < trace.text.indexOf('main at'))
  assert.ok(trace.text.includes('Cause: root\n#0 root at /root.ts:7'))
  assert.ok(!trace.text.includes('secret')); assert.ok(!trace.text.includes('before'))
})

test('handles missing stack traces, crashed threads and bounded output', () => {
  assert.equal(eventTrace({ eventID: 'abc', entries: [] }).text, '')
  assert.throws(() => eventTrace({}), /событие/)
  const trace = eventTrace({ eventID: 'abc', entries: [{ type: 'threads', data: { values: [
    { id: 1, crashed: false, stacktrace: { frames: [{ function: 'ignore' }] } },
    { id: 2, crashed: true, stacktrace: { frames: [{ function: 'crash', filename: 'a.c', lineNo: 2 }] } }
  ] } }] })
  assert.ok(trace.text.includes('Thread 2')); assert.ok(!trace.text.includes('ignore'))
  const large = eventTrace({ eventID: 'abc', entries: [{ type: 'stacktrace', data: { frames: Array.from({ length: 200 }, () => ({ filename: 'x'.repeat(2000), function: 'load' })) } }] })
  assert.equal(large.text.length, 12000); assert.equal(large.truncated, true)
})
