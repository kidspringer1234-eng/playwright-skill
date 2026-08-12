# Feature development agent system

Seven agents that take a rough feature idea to a verified implementation. Each one has a
narrow job, a defined input, and a defined output that becomes the next one's input.

## Install

```
/plugin marketplace add kidspringer1234-eng/playwright-skill
/plugin install feature-dev-agents@playwright-skill
```

Run `/agents` to confirm all seven are listed. Invoke one by name ("use the researcher to
look at ..."), or let Claude delegate based on the descriptions.

To use them without the plugin system, copy `agents/*.md` into `~/.claude/agents/` for
every project on your machine, or into a single project's `.claude/agents/`.

## The pipeline

| # | Agent | Input | Produces | Tools |
|---|-------|-------|----------|-------|
| 1 | `researcher` | Rough feature idea | File map, patterns, precedents, risks, tests to update, open questions | Read, Grep, Glob |
| 2 | `story-writer` | Idea + research | User story, acceptance criteria, edge cases, out-of-scope, open questions | Read |
| 3 | `project-manager` | Approved story + research + CLAUDE.md | Technical brief: data model, flow, API, frontend, tests, risks, file list | Read, Grep, Glob |
| 4 | `backend-engineer` | Approved brief + research + CLAUDE.md | Backend implementation + unit tests + **the API contract** | Read, Edit, Write, Bash, Grep, Glob |
| 5 | `frontend-engineer` | Brief + research + backend summary | UI implementation + component tests | Read, Edit, Write, Bash, Grep, Glob |
| 6 | `test-verifier` | Story + brief + both summaries | One outside-in acceptance test file + pass/fail per criterion | Read, Edit, Write, Bash, Grep, Glob |
| 7 | `validator` | Everything + the diff | Findings by severity, with file and line | Read, Grep, Glob |

Two human approval gates: after the story (step 2) and after the brief (step 3). Nothing
gets built until both are approved.

Backend runs before frontend. The backend-engineer's summary is the API contract the
frontend-engineer consumes — it does not invent endpoints or response shapes, and reports
mismatches back rather than patching around them.

The test-verifier routes each failure to the builder who owns it and does not fix anything
itself. The validator fixes nothing at all.

## Shared rules

Every agent in this system:

- Cites `path/to/file.ts:42` for every claim about the code.
- Asks instead of assuming. Open questions in a report are a success, not a failure.
- Treats timezone handling and multi-tenant isolation as required checks on every run —
  they are stated explicitly or explicitly marked not applicable, never silently skipped.
- Numbers acceptance criteria (AC1, AC2, ...) and refers to them by number end to end.

## Scope enforcement

The `tools` frontmatter restricts *which* tools an agent has; Claude Code has no frontmatter
field that restricts an editing tool to a directory. The backend/frontend/test-file
boundaries are enforced by explicit instructions in each agent, and audited after the fact by
the `validator`, which checks every changed file against the brief's file list.

To make the boundary mechanical rather than instructional, add `permissions.deny` rules in
`.claude/settings.json` (for example `Edit(src/components/**)`) — note that those apply to
the whole session, not to a single agent.

Read access is unrestricted everywhere. The backend engineer should read UI code to
understand its consumers, and the frontend engineer should read the route handler to confirm
the real response shape. Only writes are scoped.

The builders and the test-verifier also have `Grep` and `Glob` alongside `Read` — both are
read-only search tools and do not widen what an agent can change.
