# pi-country-selector

Pi extension. It filters [gato-knowledge](https://github.com/3cat-Sdn-Bhd/gato-knowledge) content
for one country (`MY` default, or `PH`) before it reaches the model:

- Project context files and skill descriptions in Pi’s system prompt. A skill whose description is
  written wholly as `my[...]` is absent from the catalog under `PH`.
- Text returned by Pi’s built-in `read` tool for project `AGENTS.md`, `.agents/skills/`, and the
  context and skill files loaded into the prompt. Line offsets refer to the filtered text.
  Knowledge text files larger than 8 MiB are withheld.

Directive syntax:

- inline: `Price my[RM 100]ph[PHP 1000]`
- block: a `:::ph` line, content, then a `:::` line
- Nested, overlapping, unclosed, or malformed directives cause the affected file or skill
  description to be withheld and an error to be reported. Pi’s system instructions remain available.

`/country [MY|PH]` selects the country. Without an argument it opens a picker. The choice is
saved on the active conversation branch and shown in the footer as `country: MY`. Changing
country after a conversation has started opens a fresh session. Use `/country` to start a fresh
session when resuming a conversation recorded before these safeguards.

For confidential country-specific data, restrict the files and tools available to the Pi process.
Other tools, direct attachments, and explicit skill expansion use the host’s permissions.

## Install

Requires Pi 1.10 or newer.

In the Gato project `.pi/settings.json`:

```json
{ "packages": ["git:github.com/3cat-Sdn-Bhd/pi-country-selector"] }
```

## Development

Use the latest Bun 1.5 patch release. CI reads the version range from `package.json`.
Pi provides the extension API at runtime, so it is declared as an optional peer dependency for
standalone installs. `bun check` covers the filtering code and tests. Linting and formatting also
cover the extension entry point.

```bash
bun ci
bun check
bun run lint
bun run format:check
bun test
bun audit
```

Run `bun run format` to apply formatting.
