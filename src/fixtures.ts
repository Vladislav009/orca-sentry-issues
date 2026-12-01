import type { Issue } from './protocol'
// Demonstration data used only by tests and check scenarios.
export const sampleIssue: Issue = {
  id: '123', shortId: 'WEB-42', title: 'TypeError: Cannot read properties of undefined',
  culprit: 'app/controllers/example.ts in load', project: { slug: 'web', name: 'Web' },
  level: 'error', status: 'unresolved', count: '108', userCount: 12,
  firstSeen: '2026-11-28T10:00:00Z', lastSeen: '2026-12-01T10:00:00Z',
  permalink: 'https://sentry.io/organizations/example/issues/123/', assignedTo: null
}
