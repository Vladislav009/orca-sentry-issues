import { assert, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'
import { sampleIssue } from './fixtures'
import type { Filters } from './protocol'
const connection = { baseUrl: 'https://sentry.io', organization: 'example', connected: true }

test('filters, paginates with applied filters, opens details and returns to list', async () => {
  const requests: Filters[] = []
  const host = mockHost({ requests: {
    'sentry.connection': () => connection,
    'sentry.issues': input => { requests.push(input); return { issues: [sampleIssue], next: '0:25:0', previous: null } },
    'sentry.issue': ({ id }) => { assert.equal(id, '123'); return sampleIssue },
    'sentry.trace': () => ({ eventId: 'abc', dateCreated: sampleIssue.lastSeen, text: '#0 load at app.ts:42', truncated: false })
  } })
  const view = await mount(panel, { host })
  await view.type({ label: 'Окружение' }, 'production', { replace: true })
  await view.press({ text: 'Применить / обновить' })
  assert.equal(requests.at(-1)?.environment, 'production')
  await view.type({ label: 'Поиск Issues' }, 'level:error', { replace: true })
  await view.press({ text: 'Следующая' })
  assert.equal(requests.at(-1)?.cursor, '0:25:0')
  assert.equal(requests.at(-1)?.query, 'is:unresolved')
  await view.press({ type: 'ListItem' })
  assert.ok(view.find({ text: 'Открыть в Sentry' }))
  assert.ok(view.find({ label: 'Stack trace' }))
  await view.press({ text: 'К списку Issues' })
  assert.ok(view.find({ label: 'Поиск Issues' }))
  assert.deepEqual(view.errors, []); assert.deepEqual(view.warnings, []); assert.deepEqual(view.refusals, [])
  await view.unmount()
})

test('creates a worktree only after selecting a repository, passes its host, and prevents a second click', async () => {
  let created = 0
  const host = mockHost({ requests: {
    'sentry.connection': () => connection,
    'sentry.issues': () => ({ issues: [sampleIssue], next: null, previous: null }),
    'sentry.issue': () => sampleIssue,
    'sentry.trace': () => { throw new Error('Событие недоступно') },
    'sentry.projects': () => ({ projects: [{ id: 'repo1', name: 'Web', hostId: 'ssh:dev', path: '/repo' }, { id: 'repo2', name: 'Other', hostId: 'local', path: '/other' }], truncated: false }),
    'sentry.worktree': input => {
      created++; assert.deepEqual(input, { issueId: '123', projectId: 'repo1', hostId: 'ssh:dev' })
      return { workspaceId: 'new-worktree' }
    }
  } })
  const view = await mount(panel, { host })
  await view.press({ type: 'ListItem' })
  assert.ok(view.find({ text: 'Событие недоступно' }))
  await view.press({ text: 'Создать worktree по Issue' })
  assert.equal(created, 0)
  assert.equal(view.find({ text: 'Создать worktree' })?.disabled, true)
  await view.select({ label: 'Репозиторий Orca' }, '0')
  await view.press({ text: 'Создать worktree' })
  assert.equal(created, 1)
  assert.ok(view.find({ text: 'new-worktree' }))
  assert.equal(view.find({ text: 'Создать worktree' }), null)
  assert.deepEqual(view.errors, []); assert.deepEqual(view.warnings, []); assert.deepEqual(view.refusals, [])
  await view.unmount()
})

test('connects with a password field, clears token, and disconnects', async () => {
  let connected = false
  const host = mockHost({ requests: {
    'sentry.connection': () => ({ ...connection, connected: false }),
    'sentry.connect': input => { assert.equal(input.token, 'secret'); connected = true; return connection },
    'sentry.issues': () => ({ issues: [], next: null, previous: null }),
    'sentry.disconnect': () => { connected = false; return { ...connection, connected: false } }
  } })
  const view = await mount(panel, { host })
  await view.type({ label: 'Auth Token' }, 'secret')
  await view.press({ text: 'Подключить' })
  assert.equal(connected, true)
  assert.ok(view.summary().some(line => line.includes('Issues не найдены')))
  await view.press({ label: 'Настройки подключения' })
  assert.equal(view.valueOf({ label: 'Новый токен (пусто — сохранить текущий)' }), '')
  await view.press({ text: 'Отключить и удалить токен' })
  assert.equal(connected, false)
  assert.deepEqual(view.errors, []); assert.deepEqual(view.refusals, [])
  await view.unmount()
})

test('shows an API error and lets the user retry', async () => {
  let failed = true
  const host = mockHost({ requests: {
    'sentry.connection': () => connection,
    'sentry.issues': () => {
      if (failed) throw new Error('Sentry вернул HTTP 500.')
      return { issues: [], next: null, previous: null }
    }
  } })
  const view = await mount(panel, { host })
  assert.ok(view.find({ text: 'Sentry вернул HTTP 500.' }))
  failed = false
  await view.press({ text: 'Применить / обновить' })
  assert.ok(view.summary().some(line => line.includes('Issues не найдены')))
  assert.equal(view.find({ text: 'Sentry вернул HTTP 500.' }), null)
  assert.deepEqual(view.errors, [])
  await view.unmount()
})
