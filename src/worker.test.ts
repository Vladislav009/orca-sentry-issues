import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { sampleIssue } from './fixtures'

test('verifies connection, stores credentials only as a secret, retains good credentials on failure and disconnects', async () => {
  const originalFetch = globalThis.fetch
  let calls = 0, status = 200
  globalThis.fetch = async () => { calls++; return new Response('[]', { status }) }
  const host = mockHost()
  const worker = await mountWorker(main, { host })
  try {
    assert.equal((await worker.request('sentry.connection')).connected, false)
    const input = { baseUrl: 'https://sentry.example/', organization: 'acme', token: 'secret' }
    const result = await worker.request('sentry.connect', input)
    assert.deepEqual(result, { baseUrl: 'https://sentry.example', organization: 'acme', connected: true })
    assert.deepEqual(host.data().storage, {})
    const saved = host.data().secrets['sentry.connection']
    assert.equal(JSON.parse(String(saved)).token, 'secret')
    assert.ok(!JSON.stringify(await worker.request('sentry.connection')).includes('secret'))
    const before = calls
    await assert.rejects(() => worker.request('sentry.connect', { ...input, baseUrl: 'https://other.example', token: '' }))
    assert.equal(calls, before)
    status = 401
    await assert.rejects(() => worker.request('sentry.connect', { ...input, token: 'bad' }))
    assert.equal(host.data().secrets['sentry.connection'], saved)
    status = 200
    await worker.request('sentry.connect', { ...input, token: '' })
    assert.equal(JSON.parse(String(host.data().secrets['sentry.connection'])).token, 'secret')
    await worker.request('sentry.disconnect')
    assert.equal((await worker.request('sentry.connection')).connected, false)
    assert.deepEqual(host.data().secrets, {})
    assert.deepEqual(worker.refusals, [])
  } finally { globalThis.fetch = originalFetch; await worker.deactivate() }
})

test('lists Git projects and creates one worktree on the selected host without launching an agent', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response(JSON.stringify(sampleIssue))
  const host = mockHost({
    secrets: { 'sentry.connection': JSON.stringify({ baseUrl: 'https://sentry.io', organization: 'example', token: 'secret' }) },
    results: {
      'project.list': { projects: [
        { id: 'repo', name: 'Web', kind: 'git', hostId: 'ssh:dev', path: '/web' },
        { id: 'folder', name: 'Folder', kind: 'folder', hostId: 'local', path: '/folder' },
        { id: 'hidden', name: 'Hidden', kind: 'git', hostId: 'local', path: '/hidden', hidden: true }
      ], truncated: false },
      'workspace.create': { workspaceId: 'new-worktree' }
    }
  })
  const worker = await mountWorker(main, { host })
  try {
    const listed = await worker.request('sentry.projects')
    assert.deepEqual(listed.projects.map(p => p.id), ['repo'])
    await assert.rejects(() => worker.request('sentry.worktree', { issueId: '123', projectId: 'repo', hostId: 'local' }), /недоступен/)
    await assert.rejects(() => worker.request('sentry.worktree', { issueId: '123', projectId: 'folder', hostId: 'local' }), /недоступен/)
    const input = { issueId: '123', projectId: 'repo', hostId: 'ssh:dev' }
    const results = await Promise.all([worker.request('sentry.worktree', input), worker.request('sentry.worktree', input)])
    assert.equal(results[0].workspaceId, 'new-worktree')
    assert.equal(host.callsOf('workspace.create').length, 1)
    assert.deepEqual(host.callsOf('workspace.create')[0], { projectId: 'repo', hostId: 'ssh:dev', name: 'sentry-web-42-123', open: true })
    assert.deepEqual(worker.refusals, [])
  } finally { globalThis.fetch = originalFetch; await worker.deactivate() }
})
