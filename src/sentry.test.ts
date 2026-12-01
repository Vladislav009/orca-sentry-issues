import { assert, test } from 'orca/testing'
import { SentryClient, validateConnection } from './sentry'
import { sampleIssue } from './fixtures'
const credentials = { baseUrl: 'https://sentry.example', organization: 'acme', token: 'test-secret' }
const filters = { query: '', project: 'web', environment: 'prod & pilot', period: '14d', sort: 'date' }

test('encodes filters, preserves empty search and paginates without following untrusted URLs', async () => {
  const calls: URL[] = []
  const client = new SentryClient(credentials, async (input, init) => {
    const url = new URL(String(input)); calls.push(url)
    assert.equal((init?.headers as Record<string, string>).Authorization, 'Bearer test-secret')
    assert.equal(init?.redirect, 'error')
    assert.ok(init?.signal)
    assert.equal(url.origin, credentials.baseUrl)
    return new Response(JSON.stringify([sampleIssue]), { headers: {
      Link: '<https://evil.example/?cursor=next%3A25%3A0>; rel="next"; results="true", <https://sentry.example/?cursor=prev>; rel="previous"; results="false"'
    } })
  })
  const page = await client.list(filters)
  assert.equal(page.next, 'next:25:0'); assert.equal(page.previous, null)
  assert.equal(page.issues[0].permalink, '')
  assert.equal(calls[0].searchParams.get('query'), '')
  assert.equal(calls[0].searchParams.get('environment'), 'prod & pilot')
  assert.equal(calls[0].searchParams.get('project'), 'web')
  assert.equal(calls[0].searchParams.get('limit'), '25')
  await client.list({ ...filters, cursor: page.next! })
  assert.equal(calls[1].searchParams.get('cursor'), 'next:25:0')
})

test('loads issue details and rejects invalid IDs without making requests', async () => {
  let calls = 0
  const client = new SentryClient(credentials, async input => {
    calls++; assert.equal(new URL(String(input)).pathname, '/api/0/organizations/acme/issues/123/')
    return new Response(JSON.stringify({ ...sampleIssue, assignedTo: { name: 'Developer' } }))
  })
  assert.equal((await client.issue('123')).assignedTo, 'Developer')
  await assert.rejects(() => client.issue('../secrets'), /ID/)
  assert.equal(calls, 1)
})

test('reports HTTP, network and malformed response errors without returning upstream secrets', async () => {
  for (const status of [400, 401, 403, 404, 429, 500]) {
    const client = new SentryClient(credentials, async () => new Response('private response test-secret', { status }))
    await assert.rejects(() => client.list(filters), e => e instanceof Error && !e.message.includes('test-secret'))
  }
  await assert.rejects(() => new SentryClient(credentials, async () => { throw new Error('test-secret') }).list(filters), /сеть/)
  for (const body of ['not json', '{}', '[{}]']) {
    await assert.rejects(() => new SentryClient(credentials, async () => new Response(body)).list(filters))
  }
  const controller = new AbortController(); controller.abort()
  await assert.rejects(() => new SentryClient(credentials, async (_url, init) => {
    assert.equal(init?.signal?.aborted, true); throw new Error('aborted')
  }).list(filters, controller.signal), /отменён/)
})

test('validates connection and filters at the boundary', async () => {
  assert.deepEqual(validateConnection({ baseUrl: 'https://sentry.example/prefix/', organization: ' acme ' }), { baseUrl: 'https://sentry.example/prefix', organization: 'acme' })
  for (const baseUrl of ['http://sentry.example', 'https://user:pass@sentry.example', 'file:///tmp/x', 'https://sentry.example/?token=x']) {
    assert.throws(() => validateConnection({ baseUrl, organization: 'acme' }))
  }
  assert.throws(() => validateConnection({ baseUrl: credentials.baseUrl, organization: '../other' }))
  const client = new SentryClient(credentials, async () => { throw new Error('must not fetch') })
  await assert.rejects(() => client.list({ ...filters, sort: 'invalid' }), /сортировка/)
  await assert.rejects(() => client.list({ ...filters, query: 'x'.repeat(2001) }), /длинный/)
})

test('retrieves the latest event with the selected environment and period', async () => {
  const client = new SentryClient(credentials, async input => {
    const url = new URL(String(input))
    assert.equal(url.pathname, '/api/0/organizations/acme/issues/123/events/latest/')
    assert.equal(url.searchParams.get('environment'), 'production')
    assert.equal(url.searchParams.get('statsPeriod'), '7d')
    return new Response(JSON.stringify({ eventID: 'abc', entries: [] }))
  })
  assert.equal((await client.trace('123', 'production', '7d')).text, '')
  await assert.rejects(() => client.trace('../123'), /ID/)
  await assert.rejects(() => client.trace('123', '', 'invalid'), /фильтры/)
})
