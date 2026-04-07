# Grok Search Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a public, `skills.sh`-installable `grok-search` skill that exposes xAI web/X search to AI agents through a JSON-first CLI with self-test coverage.

**Architecture:** The repository stays single-purpose and ships one skill under `skills/grok-search/`. A single Node CLI script handles request building, config loading, provider calls, and output normalization, while a separate self-test script validates local configuration and optional live connectivity. Tests use Node's built-in test runner and cover argument validation, configuration precedence, request construction, and normalized output contracts.

**Tech Stack:** Node.js 20+, ESM `.mjs` scripts, built-in `node:test`, native `fetch`, YAML/Markdown skill metadata, `npm` scripts

---

## File Structure

- Create: `package.json`
- Create: `README.md`
- Create: `tests/grok-search-cli.test.mjs`
- Create: `tests/selftest-cli.test.mjs`
- Create: `skills/grok-search/SKILL.md`
- Create: `skills/grok-search/agents/openai.yaml`
- Create: `skills/grok-search/references/xai-search-capabilities.md`
- Create: `skills/grok-search/scripts/grok-search.mjs`
- Create: `skills/grok-search/scripts/selftest.mjs`

Responsibilities:

- `package.json`: project metadata plus `test` and verification scripts
- `README.md`: public install, configuration, and usage guidance
- `tests/grok-search-cli.test.mjs`: CLI parsing, config precedence, output contract, request-building expectations
- `tests/selftest-cli.test.mjs`: self-test behavior in local and `--live` modes
- `skills/grok-search/SKILL.md`: installable skill contract and invocation examples
- `skills/grok-search/agents/openai.yaml`: minimal discovery metadata
- `skills/grok-search/references/xai-search-capabilities.md`: compact xAI capability notes that keep `SKILL.md` lean
- `skills/grok-search/scripts/grok-search.mjs`: main agent-facing search capability CLI
- `skills/grok-search/scripts/selftest.mjs`: deterministic local checks and optional live smoke test

Testing seam:

- `grok-search.mjs` should expose pure helpers such as `parseArgs`, `loadApiKey`, `buildTools`, `normalizeSuccess`, and `runSearch`
- child-process tests stay focused on real CLI IO
- request-building and provider-failure tests import the module directly and stub `globalThis.fetch`

### Task 1: Scaffold the repository and lock in the test harness

**Files:**
- Create: `package.json`
- Create: `tests/grok-search-cli.test.mjs`

- [ ] **Step 1: Write the failing bootstrap test**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

test("grok-search script exists and exits with usage on empty input", () => {
  const result = spawnSync("node", ["skills/grok-search/scripts/grok-search.mjs"], {
    encoding: "utf8",
  });

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Usage|query/i);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/grok-search-cli.test.mjs`
Expected: FAIL because `skills/grok-search/scripts/grok-search.mjs` does not exist yet.

- [ ] **Step 3: Create the minimal Node project metadata**

```json
{
  "name": "grok-search-skill",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "node --test",
    "test:cli": "node --test tests/grok-search-cli.test.mjs",
    "test:selftest": "node --test tests/selftest-cli.test.mjs"
  },
  "engines": {
    "node": ">=20"
  }
}
```

- [ ] **Step 4: Create the minimal CLI file**

```js
#!/usr/bin/env node

process.stderr.write("Usage: grok-search.mjs <query> [flags]\\n");
process.exit(2);
```

- [ ] **Step 5: Re-run the bootstrap test**

Run: `node --test tests/grok-search-cli.test.mjs`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add package.json tests/grok-search-cli.test.mjs skills/grok-search/scripts/grok-search.mjs
git commit -m "chore: scaffold grok-search cli"
```

### Task 2: Build and test the CLI contract for parsing, validation, and config loading

**Files:**
- Modify: `skills/grok-search/scripts/grok-search.mjs`
- Modify: `tests/grok-search-cli.test.mjs`

- [ ] **Step 1: Add failing tests for argument parsing and config precedence**

```js
test("json mode returns a missing_api_key error when no key is configured", () => {
  const result = spawnSync(
    "node",
    ["skills/grok-search/scripts/grok-search.mjs", "latest xAI news"],
    { encoding: "utf8", env: { ...process.env, XAI_API_KEY: "" } }
  );

  assert.equal(result.status, 1);
  assert.deepEqual(JSON.parse(result.stdout), {
    ok: false,
    schema_version: "1",
    error: {
      code: "missing_api_key",
      message: "XAI_API_KEY is required"
    }
  });
});

test("env var overrides .env.local and .env", () => {
  // use a temp cwd with both files present, then assert the env var wins
});

test("invalid --mode returns invalid_mode", () => {
  // assert stdout JSON error.code === "invalid_mode"
});

test("invalid date values return invalid_date", () => {
  // assert bad YYYY-MM-DD input fails before any provider call
});

test("conflicting domain and handle filters are rejected", () => {
  // assert allow/exclude conflicts return machine-readable validation errors
});

test("malformed domains and handles are rejected", () => {
  // assert empty items, duplicate separators, and bad prefixes fail validation
});

test("--model overrides the default model", () => {
  const result = spawnSync(
    "node",
    ["skills/grok-search/scripts/grok-search.mjs", "query", "--model", "grok-4"],
    { encoding: "utf8", env: { ...process.env, XAI_API_KEY: "test-key" } }
  );

  // assert parsed options carry the override instead of the default
});

test("invalid --max-turns fails before any network call", () => {
  const result = spawnSync(
    "node",
    ["skills/grok-search/scripts/grok-search.mjs", "query", "--max-turns", "99"],
    { encoding: "utf8", env: { ...process.env, XAI_API_KEY: "test-key" } }
  );

  assert.equal(result.status, 1);
  assert.equal(JSON.parse(result.stdout).error.code, "invalid_max_turns");
});
```

- [ ] **Step 2: Run the CLI tests to verify they fail**

Run: `npm run test:cli`
Expected: FAIL because parsing, config precedence, and structured errors are not implemented.

- [ ] **Step 3: Implement minimal parsing and config loading**

```js
const DEFAULT_MODE = "auto";
const DEFAULT_MAX_TURNS = 3;
const MIN_MAX_TURNS = 1;
const MAX_MAX_TURNS = 10;
const DEFAULT_MODEL = "grok-4-1-fast";

function loadApiKey({ cwd, env }) {
  if (Object.hasOwn(env, "XAI_API_KEY")) return env.XAI_API_KEY;
  const localEnv = readEnvFile(path.join(cwd, ".env.local")).XAI_API_KEY;
  if (localEnv) return localEnv;
  return readEnvFile(path.join(cwd, ".env")).XAI_API_KEY || "";
}

function failJson(code, message, exitCode = 1) {
  process.stdout.write(JSON.stringify({
    ok: false,
    schema_version: "1",
    error: { code, message }
  }) + "\\n");
  process.exit(exitCode);
}

export function parseArgs(argv) {
  // return validated options with mode, model, filters, format, and debug state
}
```

- [ ] **Step 4: Re-run the CLI tests**

Run: `npm run test:cli`
Expected: PASS for parsing/config/error tests added in this task.

- [ ] **Step 5: Commit**

```bash
git add tests/grok-search-cli.test.mjs skills/grok-search/scripts/grok-search.mjs
git commit -m "feat: add cli parsing and config loading"
```

### Task 3: Drive request construction and normalized JSON output with tests

**Files:**
- Modify: `skills/grok-search/scripts/grok-search.mjs`
- Modify: `tests/grok-search-cli.test.mjs`

- [ ] **Step 1: Add failing tests for request shape and successful JSON normalization**

```js
test("auto mode sends web_search and x_search with default media understanding", async () => {
  // import buildTools/runSearch from the module, stub globalThis.fetch,
  // and assert the outgoing request body includes both tools plus media defaults
});

test("web mode sends only web_search", async () => {
  // import buildTools/runSearch, stub globalThis.fetch, and assert only the web tool is present
});

test("x mode sends only x_search", async () => {
  // import buildTools/runSearch, stub globalThis.fetch, and assert only the X tool is present
});

test("successful provider response normalizes to the v1 JSON contract", async () => {
  const payload = {
    output_text: "Latest launch is scheduled for Friday.",
    citations: [{ url: "https://example.com/launch" }],
    tool_calls: [{ id: "call_1", type: "web_search" }],
    server_side_tool_usage: [{ type: "web_search" }]
  };

  // import normalizeSuccess from the module and assert the returned object matches the frozen schema
});

test("links-only keeps citations and empties answer", async () => {
  // import normalizeSuccess and assert answer === "" and links_only === true
});

test("--format text renders a concise answer plus citations", async () => {
  // import renderText and assert the output is readable text and not JSON
});

test("missing provider answer returns no_useful_answer", async () => {
  // import the module, stub a provider payload with no usable answer, and assert no_useful_answer
});
```

- [ ] **Step 2: Run the CLI tests to verify they fail**

Run: `npm run test:cli`
Expected: FAIL because fetch stubbing, tool selection, and response normalization are not implemented.

- [ ] **Step 3: Implement provider request construction and normalization**

```js
function buildTools(options) {
  const webTool = {
    type: "web_search",
    web_search: {
      enable_image_understanding: true,
      ...(options.allowDomains.length ? { allowed_domains: options.allowDomains } : {}),
      ...(options.excludeDomains.length ? { excluded_domains: options.excludeDomains } : {})
    }
  };

  const xTool = {
    type: "x_search",
    x_search: {
      enable_image_understanding: true,
      enable_video_understanding: true,
      ...(options.from ? { from_date: options.from } : {}),
      ...(options.to ? { to_date: options.to } : {}),
      ...(options.allowHandles.length ? { allowed_x_handles: options.allowHandles } : {}),
      ...(options.excludeHandles.length ? { excluded_x_handles: options.excludeHandles } : {})
    }
  };

  if (options.mode === "web") return [webTool];
  if (options.mode === "x") return [xTool];
  return [webTool, xTool];
}

function normalizeSuccess({ query, options, providerJson }) {
  return {
    ok: true,
    schema_version: "1",
    query,
    mode: options.mode,
    model: options.model,
    answer: options.linksOnly ? "" : extractAnswer(providerJson),
    citations: extractCitations(providerJson),
    filters: {
      allow_domains: options.allowDomains,
      exclude_domains: options.excludeDomains,
      from: options.from,
      to: options.to,
      allow_handles: options.allowHandles,
      exclude_handles: options.excludeHandles
    },
    usage: { max_turns: options.maxTurns },
    tool_usage: {
      tool_calls: providerJson.tool_calls || [],
      server_side_tool_usage: providerJson.server_side_tool_usage || []
    },
    links_only: options.linksOnly
  };
}

function renderText(result) {
  return [
    result.answer,
    "",
    "Citations:",
    ...result.citations.map((url) => `- ${url}`)
  ].join("\\n").trim() + "\\n";
}

export async function runSearch(options, { fetchImpl = globalThis.fetch } = {}) {
  // build the request, call fetchImpl, and return normalized success or failure data
}
```

- [ ] **Step 4: Re-run the CLI tests**

Run: `npm run test:cli`
Expected: PASS for request-building, success normalization, and text-output tests.

- [ ] **Step 5: Commit**

```bash
git add tests/grok-search-cli.test.mjs skills/grok-search/scripts/grok-search.mjs
git commit -m "feat: add provider request handling and json output"
```

### Task 4: Add failure-path hardening and debug behavior

**Files:**
- Modify: `skills/grok-search/scripts/grok-search.mjs`
- Modify: `tests/grok-search-cli.test.mjs`

- [ ] **Step 1: Add failing tests for provider errors and debug handling**

```js
test("provider http errors return machine-readable JSON on stdout", async () => {
  // import runSearch, stub fetchImpl to return 500, and assert provider_http_error
});

test("--debug writes raw provider diagnostics to stderr only", async () => {
  // keep this as a spawned CLI test so stderr/stdout behavior is exercised end-to-end
});

test("unsupported media capability fails fast", async () => {
  // import runSearch, stub fetchImpl to return a capability rejection, and assert unsupported_media_capability
});

test("text mode errors stay human-readable", async () => {
  // assert stdout is plain text and stderr remains reserved for debug diagnostics
});

test("malformed provider output returns provider_output_unparseable", async () => {
  // import runSearch, stub a payload with no usable answer/citations shape,
  // and assert a stable machine-readable error code
});
```

- [ ] **Step 2: Run the CLI tests to verify they fail**

Run: `npm run test:cli`
Expected: FAIL because provider failure mapping and stderr-only debug output are not implemented.

- [ ] **Step 3: Implement failure normalization and debug output**

```js
if (!response.ok) {
  debugLog("--debug provider error payload", rawText);
  failJson("provider_http_error", `xAI request failed with status ${response.status}`);
}

function debugLog(...parts) {
  if (!options.debug) return;
  process.stderr.write(parts.join(" ") + "\\n");
}
```

- [ ] **Step 4: Re-run the CLI tests**

Run: `npm run test:cli`
Expected: PASS for failure-path coverage.

- [ ] **Step 5: Commit**

```bash
git add tests/grok-search-cli.test.mjs skills/grok-search/scripts/grok-search.mjs
git commit -m "feat: harden error handling and debug output"
```

### Task 5: Implement and test the self-test script

**Files:**
- Create: `skills/grok-search/scripts/selftest.mjs`
- Create: `tests/selftest-cli.test.mjs`
- Modify: `package.json`

- [ ] **Step 1: Write the failing self-test coverage**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

test("selftest without --live performs only local checks", () => {
  const result = spawnSync("node", ["skills/grok-search/scripts/selftest.mjs"], {
    encoding: "utf8"
  });

  assert.equal(result.status, 0);
  assert.match(result.stdout, /local checks passed/i);
});

test("selftest --live requires XAI_API_KEY", () => {
  const result = spawnSync("node", ["skills/grok-search/scripts/selftest.mjs", "--live"], {
    encoding: "utf8",
    env: { ...process.env, XAI_API_KEY: "" }
  });

  assert.equal(result.status, 1);
  assert.match(result.stdout, /missing_api_key/i);
});

test("selftest --live performs one minimal provider request", () => {
  // import self-test helpers directly or point the live path at a local stub server via injected fetchImpl
  // and assert exactly one request is made when --live is present
});

test("selftest --live maps provider failures to machine-readable output", () => {
  // inject a failing fetchImpl and assert provider_http_error
});

test("selftest local mode validates output shape and config discovery", () => {
  // assert local mode exercises parseArgs/loadApiKey helpers without contacting the provider
});

test("selftest rejects unknown flags before live execution", () => {
  // assert bad selftest invocation exits non-zero with a stable error
});
```

- [ ] **Step 2: Run the self-test suite to verify it fails**

Run: `npm run test:selftest`
Expected: FAIL because `selftest.mjs` does not exist.

- [ ] **Step 3: Implement the minimal self-test command**

```js
#!/usr/bin/env node

const live = process.argv.includes("--live");

if (!live) {
  // verify parseArgs, config discovery precedence, and output-shape helpers locally
}

if (!process.env.XAI_API_KEY) {
  process.stdout.write(JSON.stringify({
    ok: false,
    schema_version: "1",
    error: { code: "missing_api_key", message: "XAI_API_KEY is required" }
  }) + "\\n");
  process.exit(1);
}

await runLiveCheck({
  fetchImpl: globalThis.fetch,
  apiKey: process.env.XAI_API_KEY
});
```

- [ ] **Step 4: Re-run the self-test suite**

Run: `npm run test:selftest`
Expected: PASS for local checks, missing-key behavior, and live-mode request mapping.

- [ ] **Step 5: Commit**

```bash
git add package.json tests/selftest-cli.test.mjs skills/grok-search/scripts/selftest.mjs
git commit -m "feat: add selftest command"
```

### Task 6: Package the skill metadata and public documentation

**Files:**
- Create: `skills/grok-search/SKILL.md`
- Create: `skills/grok-search/agents/openai.yaml`
- Create: `skills/grok-search/references/xai-search-capabilities.md`
- Create: `README.md`

- [ ] **Step 1: Add a failing metadata smoke test**

```js
test("skill metadata files exist with required discovery fields", async () => {
  const skillMd = await fs.readFile("skills/grok-search/SKILL.md", "utf8");
  assert.match(skillMd, /^---[\\s\\S]*name:\\s*grok-search/m);
  assert.match(skillMd, /^---[\\s\\S]*description:/m);

  const openaiYaml = await fs.readFile("skills/grok-search/agents/openai.yaml", "utf8");
  assert.match(openaiYaml, /display_name:/);
  assert.match(openaiYaml, /short_description:/);
  assert.match(openaiYaml, /default_prompt:/);
});
```

- [ ] **Step 2: Run the full test suite to verify the metadata test fails**

Run: `npm test`
Expected: FAIL because the metadata and docs files do not exist yet.

- [ ] **Step 3: Write the skill packaging files**

```md
---
name: grok-search
description: Use when an AI agent needs Grok-powered web or X search with JSON output, citations, domain or handle filters, and explicit debug behavior.
---

Use when:
- another AI agent needs current web or X evidence
- the caller needs JSON-first output with citations
- the caller wants domain, handle, date, or depth controls

Environment:
- requires `XAI_API_KEY`
- reads optional `.env.local` and `.env` from the caller's current working directory

Output:
- JSON-first by default
- text mode is secondary for human inspection
- citations are preserved in both JSON and links-focused flows

Run:
- `node {baseDir}/scripts/grok-search.mjs "query"`
- `node {baseDir}/scripts/grok-search.mjs "query" --format text`
- `node {baseDir}/scripts/selftest.mjs`
```

```yaml
interface:
  display_name: "Grok Search"
  short_description: "Agent-first Grok web and X search"
  default_prompt: "Use $grok-search to gather recent web or X evidence for this question."
policy:
  allow_implicit_invocation: true
```

- [ ] **Step 4: Re-run the full test suite**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add README.md skills/grok-search/SKILL.md skills/grok-search/agents/openai.yaml skills/grok-search/references/xai-search-capabilities.md tests/grok-search-cli.test.mjs
git commit -m "feat: package grok-search skill metadata"
```

### Task 7: Final verification and release readiness

**Files:**
- Modify: `README.md`
- Modify: `package.json`
- Modify: `skills/grok-search/SKILL.md`
- Modify: `skills/grok-search/scripts/grok-search.mjs`
- Modify: `skills/grok-search/scripts/selftest.mjs`
- Modify: `tests/grok-search-cli.test.mjs`
- Modify: `tests/selftest-cli.test.mjs`

- [ ] **Step 1: Run the full local verification suite**

Run: `npm test`
Expected: PASS.

- [ ] **Step 2: Run a manual CLI smoke check without credentials**

Run: `node skills/grok-search/scripts/grok-search.mjs "xAI roadmap"`
Expected: JSON error with `missing_api_key`.

- [ ] **Step 3: Run the local self-test smoke check**

Run: `node skills/grok-search/scripts/selftest.mjs`
Expected: local checks succeed without network access.

- [ ] **Step 4: If credentials are available, run the optional live smoke check**

Run: `XAI_API_KEY=... node skills/grok-search/scripts/selftest.mjs --live`
Expected: one successful live request and exit code `0`.

- [ ] **Step 5: Run a manual text-mode smoke check**

Run: `XAI_API_KEY=... node skills/grok-search/scripts/grok-search.mjs "recent xAI releases" --format text`
Expected: readable answer text followed by citations.

- [ ] **Step 6: Review public install instructions**

Run: `sed -n '1,220p' README.md`
Expected: includes `npx skills add https://github.com/<owner>/<repo> --skill grok-search`.

- [ ] **Step 7: Commit release-ready polish**

```bash
git add README.md package.json skills/grok-search tests
git commit -m "chore: finalize grok-search release readiness"
```
