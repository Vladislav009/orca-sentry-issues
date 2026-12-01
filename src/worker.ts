import type { OrcaWorkerApi } from 'orca/worker'
import type { Connection, Filters } from './protocol'
import { SentryClient, validateConnection } from './sentry'

const KEY = 'sentry.connection'
type Credentials = Connection & { token: string }
const empty = { baseUrl: 'https://sentry.io', organization: '', connected: false }

export default function activate(orca: OrcaWorkerApi): void {
  async function credentials(): Promise<Credentials | null> {
    const raw = await orca.secrets.get(KEY)
    return raw ? JSON.parse(raw) as Credentials : null
  }
  async function client(): Promise<SentryClient> {
    const saved = await credentials()
    if (!saved) throw new Error('Сначала подключите Sentry в настройках панели.')
    return new SentryClient(saved)
  }
  orca.panels.handle('sentry.connection', async () => {
    const saved = await credentials()
    return saved ? { baseUrl: saved.baseUrl, organization: saved.organization, connected: true } : empty
  })
  orca.panels.handle('sentry.connect', async (input, { signal }) => {
    const connection = validateConnection(input)
    const saved = await credentials()
    const token = typeof input.token === 'string' ? input.token.trim() : ''
    const same = saved?.baseUrl === connection.baseUrl && saved?.organization === connection.organization
    const next = { ...connection, token: token || (same ? saved!.token : '') }
    if (!next.token || /[\r\n]/.test(next.token)) throw new Error('Введите токен Sentry с правом event:read.')
    // Verify before replacing a working connection. Never return the token to the panel.
    await new SentryClient(next).list(defaultFilters(), signal)
    await orca.secrets.set(KEY, JSON.stringify(next))
    return { ...connection, connected: true }
  })
  orca.panels.handle('sentry.disconnect', async () => {
    await orca.secrets.delete(KEY)
    return empty
  })
  orca.panels.handle('sentry.issues', async (filters, { signal }) => (await client()).list(filters, signal))
  orca.panels.handle('sentry.issue', async ({ id }, { signal }) => (await client()).issue(id, signal))
  orca.panels.handle('sentry.trace', async ({ id, environment, period }, { signal }) => (await client()).trace(id, environment, period, signal))
  orca.panels.handle('sentry.projects', async () => {
    const result = await orca.host.call('project.list')
    return { projects: result.projects.filter(p => p.kind === 'git' && !p.hidden).map(({ id, name, hostId, path }) => ({ id, name, hostId, path })), truncated: result.truncated }
  })
  const creating = new Map<string, Promise<{ workspaceId: string }>>()
  orca.panels.handle('sentry.worktree', async (input, { signal }) => {
    if (!input || typeof input.projectId !== 'string' || !input.projectId || (input.hostId !== null && typeof input.hostId !== 'string')) throw new Error('Выберите репозиторий Orca.')
    const key = JSON.stringify([input.issueId, input.projectId, input.hostId])
    const pending = creating.get(key)
    if (pending) return pending
    const operation = (async () => {
      const projects = await orca.host.call('project.list')
      const target = projects.projects.find(p => p.id === input.projectId && p.hostId === input.hostId && p.kind === 'git' && !p.hidden)
      if (!target) throw new Error('Репозиторий недоступен. Обновите список проектов.')
      const issue = await (await client()).issue(input.issueId, signal)
      const name = 'sentry-' + issue.shortId.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) + '-' + issue.id
      // Do not start an agent: the button only creates the requested worktree.
      return orca.host.call('workspace.create', { projectId: target.id, ...(target.hostId ? { hostId: target.hostId } : {}), name, open: true })
    })()
    creating.set(key, operation)
    try { return await operation } finally { creating.delete(key) }
  })
}
export function defaultFilters(): Filters {
  return { query: 'is:unresolved', project: '', environment: '', period: '14d', sort: 'date' }
}
