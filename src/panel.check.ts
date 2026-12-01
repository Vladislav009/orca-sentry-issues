import { defineCheck } from 'orca/testing'
import { sampleIssue } from './fixtures'
const connected = { baseUrl: 'https://sentry.io', organization: 'example', connected: true }
export default defineCheck({
  setup: {},
  issues: { requests: {
    'sentry.connection': () => connected,
    'sentry.issues': () => ({ issues: [sampleIssue], next: '0:25:0', previous: null })
  } },
  empty: { requests: {
    'sentry.connection': () => connected,
    'sentry.issues': () => ({ issues: [], next: null, previous: null })
  } },
  error: { requests: {
    'sentry.connection': () => connected,
    'sentry.issues': () => { throw new Error('Нет доступа. Проверьте право event:read.') }
  } }
})
