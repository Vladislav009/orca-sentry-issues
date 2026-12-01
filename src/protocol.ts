export type Connection = { baseUrl: string; organization: string }
export type ConnectionStatus = Connection & { connected: boolean }
export type Filters = { query: string; project: string; environment: string; period: string; sort: string; cursor?: string }
export type Issue = {
  id: string; shortId: string; title: string; culprit: string; level: string; status: string;
  count: string; userCount: number; firstSeen: string; lastSeen: string;
  project: { slug: string; name: string }; permalink: string; assignedTo: string | null
}
export type IssuePage = { issues: Issue[]; next: string | null; previous: string | null }
export type EventTrace = { eventId: string; dateCreated: string; text: string; truncated: boolean }
export type WorktreeProject = { id: string; name: string; hostId: string | null; path: string }
declare module 'orca' {
  interface PluginRequests {
    'sentry.connection': { output: ConnectionStatus }
    'sentry.connect': { input: Connection & { token: string }; output: ConnectionStatus }
    'sentry.disconnect': { output: ConnectionStatus }
    'sentry.issues': { input: Filters; output: IssuePage }
    'sentry.issue': { input: { id: string }; output: Issue }
    'sentry.trace': { input: { id: string; environment?: string; period?: string }; output: EventTrace }
    'sentry.projects': { output: { projects: WorktreeProject[]; truncated: boolean } }
    'sentry.worktree': { input: { issueId: string; projectId: string; hostId: string | null }; output: { workspaceId: string } }
  }
}
