# Grok Search Skill Design

Date: 2026-04-07
Status: Approved for planning
Topic: Agent-first Grok Search skill for installation via `skills.sh`

## 1. Purpose

Create a public GitHub repository that ships one installable skill, `grok-search`, exposing xAI search capabilities to AI agents through a stable, agent-first CLI and a concise SKILL contract.

## 2. Context

We are modeling the skill after the public reference at `openclaw/skills`, specifically `skills/notabhay/grok-search`, but we are not copying its host-specific assumptions.

The target user is another AI agent, not a human operator. That changes the design center:

- The CLI is a capability surface, not a conversational assistant
- Structured output is primary
- Human-readable output is secondary and mainly for debugging
- Reliability, explicit contracts, and inspectable failures matter more than convenience prose

The public distribution target is `skills.sh`, so the repository structure should match the GitHub installation pattern used by current `skills.sh` examples.

## 3. Goals

- Ship one public skill installable with:
  - `npx skills add https://github.com/<owner>/<repo> --skill grok-search`
- Provide a single agent-facing search command that can use:
  - xAI `web_search`
  - xAI `x_search`
- Enable image understanding by default where supported
- Enable X video understanding by default where supported
- Return stable JSON by default with citations and observable execution metadata
- Keep the skill narrowly scoped to research/search rather than general chat
- Keep the repository small and easy to publish

## 4. Non-Goals

- No reverse image search
- No Google Images style image search engine behavior
- No general-purpose chat assistant command in v1
- No broad `clawdbot.json` compatibility layer
- No attempt to expose raw server-side search results that xAI does not return

## 5. Product Classification

Using the CLI design framework:

- Primary role: Capability
- Primary user type: Agent-Primary
- Primary interaction form: Batch CLI
- Statefulness: Config-Stateful if local `.env` support is included, otherwise Stateless
- Risk profile: Read-heavy
- Secondary surfaces:
  - human-readable terminal output for manual inspection
  - debug metadata for troubleshooting and observability

Why this classification:

- The CLI exposes a discrete research capability rather than controlling a long-running runtime
- It is not a workflow/orchestration tool because it does not own multi-step goals beyond one search invocation
- The primary consumer is another agent that needs dependable machine-readable output

## 6. xAI Capability Boundary

The skill will directly support what xAI search tools clearly expose:

- `web_search`
  - web search plus page browsing
  - optional domain allow/block filters
  - image understanding enabled by default
- `x_search`
  - keyword and semantic search on X
  - user/thread search behavior delegated to the model/tool
  - date range filters
  - X handle allow/block filters
  - image understanding enabled by default
  - video understanding enabled by default
- combined search mode
  - the request may include both `web_search` and `x_search` so Grok can decide when to use each
- research depth
  - expose `max_turns` so callers can trade speed for depth
- citations
  - preserve citations returned by xAI
- observability
  - preserve tool call and server-side tool usage metadata when available

The skill will not claim to provide raw SERP APIs or direct raw search result dumps. If the CLI emits structured result objects, they are model-normalized outputs derived from the final response plus metadata and citations.

## 7. Repository Structure

The repository stays single-purpose but uses a `skills/` layout for compatibility with GitHub-based skill installation flows:

```text
.
├── .gitignore
├── README.md
├── package.json
├── skills/
│   └── grok-search/
│       ├── SKILL.md
│       ├── agents/
│       │   └── openai.yaml
│       ├── references/
│       │   └── xai-search-capabilities.md
│       └── scripts/
│           ├── grok-search.mjs
│           └── selftest.mjs
└── docs/
    └── superpowers/
        └── specs/
            └── 2026-04-07-grok-search-design.md
```

Notes:

- The repository contains one skill, but not at the repository root
- `README.md` is for public install/configuration guidance
- The skill directory contains the complete installable payload
- The spec lives outside the shipped skill payload

## 8. Skill Shape

### 8.1 `SKILL.md`

`SKILL.md` should:

- clearly describe the skill as a Grok-powered research/search skill
- say when to use it
- show the minimal commands an agent should run
- define environment expectations
- emphasize JSON-first output and citations
- avoid implementation detail overload

### 8.2 `agents/openai.yaml`

Include UI/discovery metadata so the skill is easier to understand in environments that read this file.

### 8.3 `references/xai-search-capabilities.md`

Include a compact, stable summary of supported search behaviors and CLI usage assumptions so the SKILL body stays lean.

### 8.4 `scripts/grok-search.mjs`

The single main executable surface for search/research.

### 8.5 `scripts/selftest.mjs`

A lightweight validation entrypoint for:

- missing API key
- bad flag combinations
- local environment sanity
- optional live connectivity check if requested

## 9. CLI Blueprint

### 9.1 Purpose

Run one Grok-backed research request and return a result that another agent can safely parse and reuse.

### 9.2 Command Structure

Use one primary command instead of many overlapping subcommands.

Recommended invocation shape:

```bash
node {baseDir}/scripts/grok-search.mjs "<query>" [flags]
```

Why:

- This is a single capability, not a broad command tree
- Fewer entrypoints reduce ambiguity for agents
- Filters and output modes are better expressed as explicit flags than separate verbs

### 9.3 Input Model

Flags-first with a strong machine contract.

Rationale:

- Agents can reliably emit flags
- The surface stays compact
- Raw payload mode is unnecessary for v1 because the tool configuration space is still small

### 9.4 Output Model

Primary surface: JSON to stdout
Secondary surface: concise text for human debugging

Default:

- `--format json` is implicit

Optional:

- `--format text`
- `--links-only`
- `--debug`

### 9.5 Core Flags

- Search mode:
  - `--mode auto|web|x`
- Search depth:
  - `--max-turns <n>`
- Result shaping:
  - `--max-results <n>`
  - `--format json|text`
  - `--links-only`
  - `--debug`
- Web filters:
  - `--allow-domains a.com,b.com`
  - `--exclude-domains a.com,b.com`
- X filters:
  - `--from YYYY-MM-DD`
  - `--to YYYY-MM-DD`
  - `--allow-handles @a,@b`
  - `--exclude-handles @a,@b`
- Model selection:
  - `--model <id>`

Defaults:

- `--mode auto`
- image understanding on
- X video understanding on
- JSON output on

### 9.6 JSON Contract

The exact field list may be refined during implementation, but v1 should target a stable top-level shape like:

```json
{
  "ok": true,
  "query": "latest SpaceX launch details",
  "mode": "auto",
  "model": "grok-4-1-fast",
  "answer": "Concise synthesized answer",
  "citations": [
    "https://example.com/article",
    "https://x.com/example/status/123"
  ],
  "filters": {
    "allow_domains": [],
    "exclude_domains": [],
    "from": null,
    "to": null,
    "allow_handles": [],
    "exclude_handles": []
  },
  "usage": {
    "max_turns": 3
  },
  "tool_usage": {
    "tool_calls": [],
    "server_side_tool_usage": []
  }
}
```

Error output should also be JSON when `--format json` is active:

```json
{
  "ok": false,
  "error": {
    "code": "missing_api_key",
    "message": "XAI_API_KEY is required"
  }
}
```

Contract expectations:

- field names are stable within v1
- JSON output is the default and strongest contract
- text output is convenience-only
- exit code is meaningful

## 10. Configuration Model

v1 configuration sources, in priority order:

1. environment variable `XAI_API_KEY`
2. local `.env`
3. local `.env.local`

No host-specific config file compatibility should be added in v1.

## 11. Execution Flow

For one invocation:

1. Parse flags and validate combinations
2. Load configuration
3. Build the xAI Responses API request
4. Select tools based on mode:
   - `auto` -> include both `web_search` and `x_search`
   - `web` -> only `web_search`
   - `x` -> only `x_search`
5. Apply defaults:
   - image understanding enabled
   - X video understanding enabled
6. Send one Responses API request
7. Extract:
   - synthesized answer text
   - citations
   - tool metadata when present
8. Normalize to the CLI output schema
9. Write result to stdout and use exit codes to indicate success/failure

## 12. Error Handling

The CLI should fail predictably and tersely.

Errors to standardize:

- missing API key
- invalid mode
- invalid date format
- conflicting allow/block flags
- invalid domain/handle list shape
- xAI HTTP error
- unparseable or missing model output
- no useful answer returned

Guidelines:

- JSON mode returns machine-readable errors
- text mode returns concise human-readable errors
- stderr is used only for non-contract diagnostics when appropriate
- `--debug` may expose raw response fragments, but never by default

## 13. Safety and Risk Model

This is a read-heavy CLI. The main risks are not destructive mutations, but bad automation contracts and accidental misuse.

Low-risk operations:

- normal search requests
- text rendering
- citations extraction

Medium-risk operations:

- broad auto mode searches that may be slower or more expensive
- deep search with large `max_turns`

Guardrails:

- reject invalid flag combinations early
- set conservative default `max_turns`
- keep defaults explicit rather than implicit magic
- make debug output opt-in

## 14. Testing Strategy

### 14.1 Local validation

`selftest.mjs` should cover:

- CLI argument parsing
- flag conflict detection
- output-shape validation
- config discovery behavior

### 14.2 Live smoke test

Optional live mode should run only when an API key is present and explicitly requested.

### 14.3 Manual verification

Before release, manually verify:

- web-only query
- X-only query
- auto mode query
- citations returned
- JSON output stability
- text output readability
- error behavior with missing key

## 15. Publish and Install Strategy

The repository will be prepared for public GitHub release.

Expected install command:

```bash
npx skills add https://github.com/<owner>/<repo> --skill grok-search
```

The repository should be structured so that this command can fetch the skill from `skills/grok-search/`.

## 16. v1 Boundaries

Include in v1:

- one installable skill
- one main search script
- one self-test script
- JSON-first output
- web, X, and auto search modes
- citations and tool metadata
- public GitHub-ready repository layout

Defer from v1:

- chat/vision assistant command
- model listing command
- raw payload input mode
- caching
- pagination abstractions
- multiple skills in the same repo
- advanced analytics or post-processing pipelines

Premature abstraction:

- splitting one capability into many subcommands
- adding workflow orchestration semantics
- supporting multiple host-specific config ecosystems

## 17. Direction for Implementation

Optimize for:

- installation compatibility with `skills.sh`
- stable agent-readable output
- small surface area
- explicit filters and execution metadata
- easy public distribution

Do not optimize for:

- chat UX
- conversational prose
- broad human onboarding inside the CLI itself
- speculative features xAI does not clearly support

Acceptable patterns:

- one main script plus one self-test script
- JSON-first stdout contract
- text mode as a thin convenience layer
- small references file to keep `SKILL.md` lean

Category mistakes to avoid:

- turning the skill into a chat assistant
- designing around humans first and agents second
- promising raw search result access we do not have
- overbuilding a command tree for one capability
