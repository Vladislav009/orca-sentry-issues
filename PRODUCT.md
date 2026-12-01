# Sentry Issues for Orca

[English](PRODUCT.md) | [Русский](PRODUCT.ru.md)

A panel for developers who want to browse Sentry issues alongside their code.
The first version covers one connection, a list, search, project, environment, time range,
sorting, pagination, issue details, and the latest event's stack trace. All requests to Sentry use GET.
From the details view, users can create a worktree in an explicitly selected Orca Git project without starting an agent.
The user provides an HTTPS URL, organization slug, and token. Sentry SaaS
and self-hosted instances with a trusted certificate are supported. The interface is in Russian.
The platform defines the stack and appearance: native Orca components, with no custom CSS.
