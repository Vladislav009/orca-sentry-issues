import type { EventTrace } from './protocol'

type Data = Record<string, unknown>
const object = (value: unknown): Data => value && typeof value === 'object' && !Array.isArray(value) ? value as Data : {}
const array = (value: unknown): unknown[] => Array.isArray(value) ? value : []
const text = (value: unknown): string => typeof value === 'string' || typeof value === 'number' ? String(value).slice(0, 2000) : ''

/** Sentry REST frames arrive oldest first. Show the failing frame first, without locals. */
export function eventTrace(value: unknown): EventTrace {
  const event = object(value)
  if (!event.eventID && !event.id) throw new Error('Sentry вернул некорректное событие.')
  const sections: string[] = []
  let hasFrames = false
  function frames(stack: unknown) {
    const all = array(object(stack).frames)
    if (!all.length) return ''
    hasFrames = true
    return all.slice(-100).reverse().map((raw, index) => {
      const frame = object(raw)
      const file = text(frame.filename || frame.absPath || frame.abs_path || frame.module || frame.instructionAddr || frame.instruction_addr) || '(файл неизвестен)'
      const line = text(frame.lineNo ?? frame.lineno), column = text(frame.colNo ?? frame.colno)
      const location = file + (line ? ':' + line : '') + (column ? ':' + column : '')
      const source = array(frame.context).find(raw => {
        const pair = array(raw); return text(pair[0]) === line
      })
      const context = source ? text(array(source)[1]) : text(frame.context_line)
      return '#' + index + ' ' + (text(frame.function || frame.symbol) || '(анонимная функция)') + ' at ' + location +
        (frame.inApp === true || frame.in_app === true ? ' [app]' : '') + (context ? '\n    ' + context : '')
    }).join('\n') + (all.length > 100 ? '\n… Показаны последние 100 кадров.' : '')
  }
  const entries = array(event.entries).map(object)
  for (const entry of entries.filter(e => e.type === 'exception')) {
    for (const raw of array(object(entry.data).values).slice(-10)) {
      const exception = object(raw)
      const stack = frames(exception.stacktrace) || frames(exception.rawStacktrace)
      sections.push([text(exception.type), text(exception.value)].filter(Boolean).join(': ') + (stack ? '\n' + stack : ''))
    }
  }
  if (!hasFrames) {
    for (const entry of entries) {
      if (entry.type === 'stacktrace') sections.push(frames(entry.data))
      if (entry.type === 'threads') {
        for (const raw of array(object(entry.data).values).filter(t => object(t).crashed === true || object(t).current === true).slice(0, 10)) {
          const thread = object(raw)
          const stack = frames(thread.stacktrace)
          if (stack) sections.push('Thread ' + text(thread.id) + '\n' + stack)
        }
      }
    }
  }
  const full = sections.filter(Boolean).join('\n\n')
  return {
    eventId: text(event.eventID || event.id), dateCreated: text(event.dateCreated),
    text: hasFrames ? full.slice(0, 12000) : '', truncated: full.length > 12000
  }
}
