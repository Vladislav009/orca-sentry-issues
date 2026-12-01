# Native Orca panel

[English](DESIGN.md) | [Русский](DESIGN.ru.md)

Mode: Operate. Orca components and the current theme define the visual design.
The panel uses Heading, Input, Select, List, Badge, Callout, and KeyValue without custom colors.
Main flow: connection → filters and list → details → back to the list.
Errors preserve context; loading blocks repeated actions. Empty results suggest
changing the filters. Settings have a separate button; the token is hidden and is not returned by the worker.
Filters and the action row wrap in a narrow panel.
Issue details show the stack trace in a wrapping CodeView with a separate retry action.
Worktree creation requires selecting a repository; success replaces the creation button.
