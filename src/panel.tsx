import {
  atom, read, set, Stack, Row, Heading, Text, Button, IconButton, Input, Select,
  List, ListItem, Badge, Separator, EmptyState, Spinner, Callout, KeyValue, Link,
  RelativeTime, CodeView, type PanelContext
} from 'orca'
import { plugin } from 'orca'
import type { ConnectionStatus, EventTrace, Filters, Issue, IssuePage, WorktreeProject } from './protocol'

const connection = atom<ConnectionStatus>({ baseUrl: 'https://sentry.io', organization: '', connected: false })
const baseUrl = atom('https://sentry.io'), organization = atom(''), token = atom('')
const editing = atom(false), ready = atom(false), busy = atom(false), error = atom('')
const query = atom('is:unresolved'), project = atom(''), environment = atom(''), period = atom('14d'), sort = atom('date')
const page = atom<IssuePage | null>(null), detail = atom<Issue | null>(null)
const applied = atom<Filters | null>(null)
const trace = atom<EventTrace | null>(null), traceError = atom('')
const projects = atom<WorktreeProject[] | null>(null), projectsTruncated = atom(false), selectedProject = atom('')
const created = atom('')
let signal: AbortSignal | undefined

function filters(): Filters {
  return { query: read(query), project: read(project), environment: read(environment), period: read(period), sort: read(sort) }
}
async function run(action: () => Promise<void>) {
  if (read(busy)) return
  set(busy, true); set(error, '')
  try { await action() }
  catch (e) { if (!signal?.aborted) set(error, e instanceof Error ? e.message : 'Не удалось выполнить запрос. Повторите попытку.') }
  finally { if (!signal?.aborted) set(busy, false) }
}
async function load(filtersToApply: Filters) {
  const result = await plugin.request('sentry.issues', filtersToApply, { signal })
  set(page, result); set(applied, filtersToApply); set(detail, null)
}
function apply() { return run(() => load(filters())) }
function connect() {
  const input = { baseUrl: read(baseUrl), organization: read(organization), token: read(token) }
  set(token, '')
  return run(async () => {
    const saved = await plugin.request('sentry.connect', input, { signal })
    set(connection, saved); set(baseUrl, saved.baseUrl); set(organization, saved.organization)
    set(editing, false); set(page, null); set(detail, null); set(applied, null)
    await load(filters())
  })
}
function disconnect() {
  return run(async () => {
    const result = await plugin.request('sentry.disconnect', undefined, { signal })
    set(connection, result); set(baseUrl, result.baseUrl); set(organization, ''); set(token, '')
    set(editing, false); set(page, null); set(detail, null); set(applied, null)
  })
}
function move(cursor: string) {
  const current = read(applied)
  if (current) return run(() => load({ ...current, cursor }))
}
function openIssue(id: string) {
  return run(async () => {
    set(detail, await plugin.request('sentry.issue', { id }, { signal }))
    set(trace, null); set(traceError, ''); set(projects, null); set(selectedProject, ''); set(created, '')
    await loadTrace(id)
  })
}
async function loadTrace(id: string) {
  set(traceError, '')
  try {
    const f = read(applied)
    set(trace, await plugin.request('sentry.trace', { id, environment: f?.environment, period: f?.period }, { signal }))
  } catch (e) { set(traceError, e instanceof Error ? e.message : 'Не удалось загрузить stack trace.') }
}
function chooseProject() {
  return run(async () => {
    const result = await plugin.request('sentry.projects', undefined, { signal })
    set(projects, result.projects.slice(0, 500)); set(projectsTruncated, result.truncated || result.projects.length > 500)
    set(selectedProject, result.projects.length === 1 ? '0' : '')
  })
}
function createWorktree() {
  const issue = read(detail), target = read(projects)?.[Number(read(selectedProject))]
  if (!issue || !read(selectedProject) || !target) return
  return run(async () => {
    const result = await plugin.request('sentry.worktree', { issueId: issue.id, projectId: target.id, hostId: target.hostId }, { timeoutMs: 120000 })
    set(created, result.workspaceId)
  })
}
export function setup(ctx: PanelContext) {
  signal = ctx.signal
  void run(async () => {
    const saved = await plugin.request('sentry.connection', undefined, { signal })
    set(connection, saved); set(baseUrl, saved.baseUrl); set(organization, saved.organization); set(ready, true)
    if (saved.connected) await load(filters())
  }).finally(() => { if (!signal?.aborted) set(ready, true) })
}
function timestamp(value: string) {
  const at = Date.parse(value)
  return Number.isFinite(at) ? <RelativeTime at={at} /> : <Text muted>—</Text>
}
export default function Panel() {
  const c = read(connection), loading = read(busy), issue = read(detail), result = read(page)
  const settings = !c.connected || read(editing)
  return <Stack gap="md">
    <Row justify="between">
      <Heading>Sentry Issues</Heading>
      {c.connected && <IconButton icon="settings" label="Настройки подключения" disabled={loading} onPress={() => { set(editing, !read(editing)); set(token, ''); set(error, '') }} />}
    </Row>
    {read(error) && <Callout tone="danger" title="Не удалось выполнить действие"><Text>{read(error)}</Text></Callout>}
    {!read(ready) ? <Spinner label="Проверяем подключение…" /> : settings ? <Stack gap="md">
      <Text muted>Подключите Sentry, чтобы просматривать Issues в Orca.</Text>
      <Input label="URL Sentry" value={read(baseUrl)} placeholder="https://sentry.io" disabled={loading} onChange={v => set(baseUrl, v)} />
      <Input label="Организация (slug)" value={read(organization)} placeholder="acme" disabled={loading} onChange={v => set(organization, v)} />
      <Input label={c.connected ? 'Новый токен (пусто — сохранить текущий)' : 'Auth Token'} type="password" value={read(token)} disabled={loading} onChange={v => set(token, v)} onSubmit={connect} />
      <Text muted size="xs">Токен с правом event:read хранится в защищённом хранилище Orca. При смене URL или организации нужен новый токен.</Text>
      <Row wrap gap="sm">
        <Button onPress={connect} disabled={loading || !read(baseUrl).trim() || !read(organization).trim()}>{loading ? 'Проверяем…' : 'Подключить'}</Button>
        {c.connected && <Button variant="ghost" onPress={disconnect} disabled={loading}>Отключить и удалить токен</Button>}
        {c.connected && <Button variant="ghost" disabled={loading} onPress={() => { set(editing, false); set(token, '') }}>Отмена</Button>}
      </Row>
    </Stack> : issue ? <Stack gap="md">
      <Button variant="ghost" icon="next" onPress={() => set(detail, null)} disabled={loading}>К списку Issues</Button>
      <Row gap="sm" wrap><Badge>{issue.shortId}</Badge><Badge tone={issue.level === 'error' || issue.level === 'fatal' ? 'danger' : 'neutral'}>{issue.level}</Badge><Badge>{issue.status}</Badge></Row>
      <Heading level={2}>{issue.title}</Heading>
      {issue.culprit && <Text>{issue.culprit}</Text>}
      <KeyValue items={[
        { label: 'Проект', value: issue.project.name }, { label: 'События (всего)', value: issue.count },
        { label: 'Пользователи (всего)', value: String(issue.userCount) }, { label: 'Исполнитель', value: issue.assignedTo || 'Не назначен' }
      ]} />
      <Text muted>Первое событие: {timestamp(issue.firstSeen)}</Text>
      <Text muted>Последнее событие: {timestamp(issue.lastSeen)}</Text>
      {issue.permalink && <Link href={issue.permalink}>Открыть в Sentry</Link>}
      <Separator />
      <Heading level={2}>Stack trace последнего события</Heading>
      <Text muted size="xs">Окружение: {read(applied)?.environment || 'все'} · период: {read(applied)?.period || '14d'}. Кадры от места ошибки к началу вызовов.</Text>
      {loading && <Spinner label="Выполняем запрос…" />}
      {read(traceError) ? <Stack gap="sm">
        <Callout tone="warning" title="Stack trace недоступен"><Text>{read(traceError)}</Text></Callout>
        <Button variant="outline" disabled={loading} onPress={() => run(() => loadTrace(issue.id))}>Повторить загрузку stack trace</Button>
      </Stack> : read(trace) && <Stack gap="sm">
        <Text muted size="xs">Событие {read(trace)!.eventId} · {timestamp(read(trace)!.dateCreated)}</Text>
        {read(trace)!.text ? <CodeView label="Stack trace" code={read(trace)!.text} wrap /> : <Text muted>В этом событии нет stack trace.</Text>}
        {read(trace)!.truncated && <Text tone="warning">Stack trace сокращён до 12 000 символов. Полная версия доступна в Sentry.</Text>}
      </Stack>}
      <Separator />
      <Heading level={2}>Worktree по Issue</Heading>
      {read(created) ? <Callout tone="success" title="Worktree создан"><Text>{read(created)}</Text></Callout> : read(projects) === null ?
        <Button icon="branch" disabled={loading} onPress={chooseProject}>Создать worktree по Issue</Button> : <Stack gap="sm">
          <Select label="Репозиторий Orca" value={read(selectedProject)} placeholder="Выберите репозиторий" disabled={loading} options={read(projects)!.map((p, index) => ({ value: String(index), label: (p.name + ' · ' + (p.hostId || 'local') + ' · ' + p.path).slice(0, 500) }))} onChange={v => set(selectedProject, v)} />
          {read(projects)!.length === 0 && <Text muted>В Orca нет доступных Git-проектов. Добавьте репозиторий и обновите список.</Text>}
          {read(projectsTruncated) && <Text tone="warning">Список репозиториев сокращён Orca или лимитом панели.</Text>}
          <Text muted size="xs">Новая ветка и worktree получат имя по {issue.shortId}. Базовая ветка и setup — из настроек проекта. После создания Orca откроет worktree.</Text>
          <Row wrap gap="sm"><Button icon="branch" disabled={loading || !read(selectedProject)} onPress={createWorktree}>Создать worktree</Button><Button variant="ghost" disabled={loading} onPress={chooseProject}>Обновить репозитории</Button></Row>
        </Stack>}
    </Stack> : <Stack gap="md">
      <Text muted size="sm">{c.organization} · {c.baseUrl}</Text>
      <Input label="Поиск Issues" type="search" value={read(query)} placeholder="is:unresolved level:error" maxLength={2000} disabled={loading} onChange={v => set(query, v)} onSubmit={apply} />
      <Row gap="sm" wrap>
        <Input label="Проект (ID или slug)" value={read(project)} placeholder="Все проекты" maxLength={2000} disabled={loading} onChange={v => set(project, v)} />
        <Input label="Окружение" value={read(environment)} placeholder="Все окружения" maxLength={2000} disabled={loading} onChange={v => set(environment, v)} />
      </Row>
      <Row gap="sm" wrap>
        <Select label="Период" value={read(period)} disabled={loading} options={[{ value: '24h', label: '24 часа' }, { value: '7d', label: '7 дней' }, { value: '14d', label: '14 дней' }, { value: '30d', label: '30 дней' }, { value: '90d', label: '90 дней' }]} onChange={v => set(period, v)} />
        <Select label="Сортировка" value={read(sort)} disabled={loading} options={[{ value: 'date', label: 'Последнее событие' }, { value: 'new', label: 'Первое событие' }, { value: 'freq', label: 'Число событий' }, { value: 'user', label: 'Число пользователей' }]} onChange={v => set(sort, v)} />
        <Button icon="refresh" disabled={loading} onPress={apply}>Применить / обновить</Button>
      </Row>
      <Separator />
      {loading && <Spinner label="Загружаем Issues…" />}
      {result && <Text muted size="xs">На странице: {result.issues.length}. Счётчики событий и пользователей — за всё время.</Text>}
      {result?.issues.length === 0 && <EmptyState icon="check" title="Issues не найдены" description="Измените фильтры или период и обновите список." />}
      {result && <List label="Issues">{result.issues.map(item => <ListItem disabled={loading} onPress={() => openIssue(item.id)}>
        <Stack gap="xs">
          <Row gap="xs" wrap><Badge>{item.shortId}</Badge><Text muted size="xs">{item.project.slug} · {item.status}</Text></Row>
          <Text weight="medium">{item.title}</Text>
          <Text muted size="xs">{item.level} · событий: {item.count} · пользователей: {item.userCount} · {timestamp(item.lastSeen)}</Text>
        </Stack>
      </ListItem>)}</List>}
      {result && <Row justify="between" gap="sm">
        <Button variant="outline" disabled={loading || !result.previous} onPress={() => result.previous && move(result.previous)}>Предыдущая</Button>
        <Button variant="outline" disabled={loading || !result.next} onPress={() => result.next && move(result.next)}>Следующая</Button>
      </Row>}
    </Stack>}
  </Stack>
}
