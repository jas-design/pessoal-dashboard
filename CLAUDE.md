## Development

When starting the dev server, use background mode:

```
astro dev --background
```

Manage the background server with `astro dev stop`, `astro dev status`, and `astro dev logs`.

## Documentation

Full documentation: https://docs.astro.build

Consult these guides before working on related tasks:

- [Adding pages, dynamic routes, or middleware](https://docs.astro.build/en/guides/routing/)
- [Working with Astro components](https://docs.astro.build/en/basics/astro-components/)
- [Using React, Vue, Svelte, or other framework components](https://docs.astro.build/en/guides/framework-components/)
- [Adding or managing content](https://docs.astro.build/en/guides/content-collections/)
- [Adding styles or using Tailwind](https://docs.astro.build/en/guides/styling/)
- [Supporting multiple languages](https://docs.astro.build/en/guides/internationalization/)

## FABIO handoff

Before changing anything, read `AGENTS.md`, `docs/CLAUDE_HANDOFF.md`,
`docs/STATUS.md`, `docs/NEXT_TASKS.md`, `docs/AUTOMATION_TEMPLATE_V3.md`, and
`docs/PROJECT_MAP.md`.

Current reference state:

- branch: `codex/automation-template-v3`
- reference commit: `a9bf5b2`
- Dashboard and Financeiro share company, period, and review/official state;
- Kawana has validated BRL review data and FSC Offshore has real USD review
  data;
- the existing n8n workflow `F14inc12A3Pilot1` (workflow 14) is the only
  incremental processing workflow;
- never publish review candidates automatically.

Operational rules:

- Never invent values, currencies, periods, categories, or documents.
- Preserve source files, ETags, SHA-256 values, RLS, and official indicators.
- Use the existing Supabase client and services; do not create duplicate
  financial tables, workflows, or browser clients.
- Reject stale ETags, mixed currencies, ambiguous periods, arithmetic
  mismatches, and duplicate document/metric/competence facts.
- Process small batches and isolate individual exceptions.
- Before edits, list the intended files. After edits, run relevant tests,
  `npm run check`, `npm run build`, and `graphify update .`.
- Keep credentials in the local environment or secret manager. Never commit
  `.env` files or expose service-role keys to browser code.
