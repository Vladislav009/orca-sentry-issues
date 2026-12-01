import type { Connection, Filters, Issue, IssuePage } from './protocol'
import { eventTrace } from './stacktrace'

export function validateConnection(input: Connection): Connection {
  if (!input || typeof input.baseUrl !== 'string' || typeof input.organization !== 'string') throw new Error('Укажите URL и организацию Sentry.')
  let url: URL
  try { url = new URL(input.baseUrl.trim()) } catch { throw new Error('Введите полный HTTPS URL Sentry.') }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw new Error('Нужен HTTPS URL без пароля, параметров и фрагмента.')
  const organization = input.organization.trim()
  if (!/^[\w-]+$/.test(organization)) throw new Error('Укажите slug организации из URL Sentry, например acme.')
  return { baseUrl: url.href.replace(/\/+$/, ''), organization }
}
function pageCursor(header: string | null, relation: string): string | null {
  for (const link of (header ?? '').split(',')) {
    if (!link.includes(`rel="${relation}"`) || !link.includes('results="true"')) continue
    const target = link.match(/<([^>]+)>/)?.[1]
    // Use only the cursor: never send credentials to a URL supplied in a Link header.
    try { return target ? new URL(target).searchParams.get('cursor') : null } catch { return null }
  }
  return null
}
function issueFrom(data: unknown, baseUrl: string): Issue {
  if (!data || typeof data !== 'object') throw new Error('Sentry вернул некорректный Issue.')
  const d = data as Record<string, any>
  if (typeof d.id !== 'string' || typeof d.title !== 'string' || !d.project || typeof d.project.slug !== 'string') throw new Error('Sentry вернул некорректный Issue.')
  let permalink = ''
  try {
    const url = new URL(d.permalink)
    if (url.protocol === 'https:' && url.origin === new URL(baseUrl).origin && !url.username && !url.password) permalink = url.href
  } catch { /* Missing or untrusted links are not offered to the user. */ }
  return {
    id: d.id, shortId: String(d.shortId ?? d.id), title: d.title.slice(0, 8000),
    culprit: String(d.culprit ?? '').slice(0, 8000), level: String(d.level ?? ''), status: String(d.status ?? ''),
    count: String(d.count ?? '0'), userCount: Number(d.userCount ?? 0),
    firstSeen: String(d.firstSeen ?? ''), lastSeen: String(d.lastSeen ?? ''),
    project: { slug: d.project.slug, name: String(d.project.name ?? d.project.slug) },
    permalink, assignedTo: d.assignedTo ? String(d.assignedTo.name ?? d.assignedTo.email ?? d.assignedTo.id ?? '') : null
  }
}
export class SentryClient {
  constructor(private connection: Connection & { token: string }, private fetcher: typeof fetch = fetch) {}
  private async get(path: string, params: URLSearchParams, signal?: AbortSignal) {
    const url = new URL(`${this.connection.baseUrl}/api/0/${path}`)
    url.search = params.toString()
    let response: Response
    try {
      response = await this.fetcher(url, {
        headers: { Authorization: `Bearer ${this.connection.token}`, Accept: 'application/json' },
        redirect: 'error', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20000)]) : AbortSignal.timeout(20000)
      })
    } catch {
      if (signal?.aborted) throw new Error('Запрос отменён.')
      throw new Error('Не удалось получить ответ Sentry. Проверьте URL, сеть и сертификат сервера.')
    }
    if (!response.ok) {
      const messages: Record<number, string> = {
        400: 'Sentry отклонил фильтры. Проверьте поисковый запрос, проект и окружение.',
        401: 'Токен Sentry недействителен. Обновите его в настройках панели.',
        403: 'Нет доступа. Проверьте право event:read и доступ токена к организации и проекту.',
        404: 'Организация или Issue не найдены. Проверьте подключение и доступ.',
        429: 'Sentry ограничил частоту запросов. Повторите попытку позже.'
      }
      throw new Error(messages[response.status] ?? `Sentry вернул HTTP ${response.status}. Повторите попытку позже.`)
    }
    try { return { data: await response.json() as unknown, link: response.headers.get('link') } }
    catch { throw new Error('Sentry вернул ответ, который не удалось прочитать как JSON.') }
  }
  async list(filters: Filters, signal?: AbortSignal): Promise<IssuePage> {
    if (!filters || ['query', 'project', 'environment', 'period', 'sort'].some(k => typeof filters[k as keyof Filters] !== 'string')) throw new Error('Некорректные фильтры.')
    if (!['24h', '7d', '14d', '30d', '90d'].includes(filters.period) || !['date', 'new', 'freq', 'user'].includes(filters.sort)) throw new Error('Некорректный период или сортировка.')
    if ([filters.query, filters.project, filters.environment, filters.cursor ?? ''].some(s => typeof s !== 'string' || s.length > 2000)) throw new Error('Фильтр слишком длинный.')
    const params = new URLSearchParams({ query: filters.query, statsPeriod: filters.period, sort: filters.sort, limit: '25' })
    if (filters.project.trim()) params.set('project', filters.project.trim())
    if (filters.environment.trim()) params.set('environment', filters.environment.trim())
    if (filters.cursor) params.set('cursor', filters.cursor)
    const { data, link } = await this.get(`organizations/${encodeURIComponent(this.connection.organization)}/issues/`, params, signal)
    if (!Array.isArray(data)) throw new Error('Sentry вернул некорректный список Issues.')
    return { issues: data.map(d => issueFrom(d, this.connection.baseUrl)), next: pageCursor(link, 'next'), previous: pageCursor(link, 'previous') }
  }
  async issue(id: string, signal?: AbortSignal): Promise<Issue> {
    if (typeof id !== 'string' || !/^\d+$/.test(id)) throw new Error('Некорректный ID Issue.')
    const { data } = await this.get(`organizations/${encodeURIComponent(this.connection.organization)}/issues/${id}/`, new URLSearchParams(), signal)
    return issueFrom(data, this.connection.baseUrl)
  }
  async trace(id: string, environment = '', period = '14d', signal?: AbortSignal) {
    if (typeof id !== 'string' || !/^\d+$/.test(id)) throw new Error('Некорректный ID Issue.')
    if (typeof environment !== 'string' || environment.length > 2000 || !['24h', '7d', '14d', '30d', '90d'].includes(period)) throw new Error('Некорректные фильтры события.')
    const params = new URLSearchParams({ statsPeriod: period })
    if (environment.trim()) params.set('environment', environment.trim())
    const { data } = await this.get(`organizations/${encodeURIComponent(this.connection.organization)}/issues/${id}/events/latest/`, params, signal)
    return eventTrace(data)
  }
}
