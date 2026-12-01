# Sentry Issues for Orca

[English](README.md) | [Русский](README.ru.md)

A native sidebar panel for browsing Sentry issues. Requires Orca ≥ 1.4.259.
No build step or npm dependencies: Orca loads TypeScript and TSX directly.

## Features

- One connection to Sentry SaaS or a self-hosted instance over HTTPS.
- Sentry query syntax, project (ID or slug), environment, time range, and sorting.
- Pages of 25 issues.
- Issue details: title, error location, status, level, project, assignee,
  event and user counts, and first and last occurrence.
- Open an issue in Sentry (for links pointing to the same server).
- Loading, empty, and error states; manual refresh.
- Stack trace from the latest event within the selected environment and time range:
  exceptions, frames starting at the error location, file, line number, and source code line.
  Local variables are not requested separately or passed to the panel.
- Create a worktree from an issue in a selected Orca Git project, including SSH hosts.
  The name includes the issue's short ID and ID; the base branch and setup follow the project settings.
  No agent is started. The description and stack trace are not written to worktree files.

The panel does not modify issues and only sends GET requests.
Apply filters with the “Применить / обновить” (Apply / refresh) button or Enter in the search field.
Moving between pages preserves the applied filters.
The time range limits the search; counts come from the count/userCount fields in the Sentry response
and are not calculated for the selected time range.

## Connection

1. In the plugin directory, run:

   ```sh
   orca plugin dev load . --json
   ```

   Orca will ask you to approve this specific plugin and display a command with
   `--approve <fingerprint>`. Review the requested access and run the displayed command.
   For a regular installation instead of development mode, use `orca plugin install . --json`.

2. Open the panel:

   ```sh
   orca plugin open local.sentry-issues --panel sentry-issues --json
   ```

3. Enter the Sentry base URL (for example, `https://sentry.io`), the organization slug
   from its URL, and an Auth Token with the `event:read` permission and access to the required projects.
   For regional SaaS, use your region's API URL.
   Click “Подключить” (Connect).

The token is stored with the connection URL through `orca.secrets`; it is not written
to the repository or regular storage, or returned from the worker to the panel.
An invalid new connection does not replace the saved one.
An empty token keeps the current token only if the URL and organization are unchanged.
“Отключить и удалить токен” (Disconnect and delete token) removes the saved credentials.

## Access

The `trusted-worker` profile runs a Node.js worker as the Orca user.
Declared capabilities: `secrets:own` for the plugin's own secrets,
`workspace:read` for listing Git projects, and `workspace:create` for creating worktrees.
The worker accesses the configured Sentry instance through standard HTTPS fetch.
A capability is not a network sandbox for a trusted worker.
Redirects are prohibited; the token is not sent to URLs from the pagination header.
HTTP and disabling TLS verification are not supported.

## Checks

```sh
orca plugin types . --json
npx --yes --package typescript tsc -p .
orca plugin validate . --json
orca plugin test . --json
orca plugin check . --json
```

API tests use stubbed HTTP responses; panel and worker tests use
the official `orca/testing`. The `setup`, `issues`, `empty`, and `error` scenarios
in `src/panel.check.ts` use demo data.

Take a scenario screenshot (requires the Orca window to be minimized or hidden):

```sh
orca plugin shot . --scenario issues --width 400 --out /tmp/sentry-issues.png --json
```

Worktree creation is tested against a stub Orca host; the checks do not create real branches.
The stack trace is limited to the last 100 frames per exception and 12,000 characters in total.
If an event has no stack trace, the panel indicates this; failed loads can be retried.
Verified against the live connection: issue listing, latest-event stack trace and Orca Git-project listing.
The live issue list was also inspected in an Orca screenshot.
Real worktree creation and visual inspection of the stack trace screen have not yet been performed.
Compatibility with a specific self-hosted version requires checking against that server.
The following currently documented endpoints are used:

- [List issues](https://docs.sentry.io/api/events/list-an-organizations-issues/)
- [Issue details](https://docs.sentry.io/api/events/retrieve-an-issue/)
- [Latest event and stack trace](https://docs.sentry.io/api/events/retrieve-an-issue-event/)
- [Pagination](https://docs.sentry.io/api/pagination/)

## For developers

### Run from Git

```sh
git clone https://github.com/Vladislav009/orca-sentry-issues.git
cd orca-sentry-issues
orca plugin dev load . --json
```

No build step or `npm install` is required. Orca loads the TypeScript and TSX source files directly.
Review the requested access and run the approval command displayed by Orca, then open the panel
as described in [Connection](#connection). In development mode, Orca reloads the plugin when its files change.

[Checks](#checks) · [Product scope](PRODUCT.md) · [UI guidelines](DESIGN.md)
