import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import * as grokSearch from "../skills/grok-search/scripts/grok-search.mjs";

const scriptPath = path.resolve("skills/grok-search/scripts/grok-search.mjs");

function runCli(args, options = {}) {
  return spawnSync("node", [scriptPath, ...args], {
    encoding: "utf8",
    ...options,
  });
}

function runCliWithMock(args, mockSource, options = {}) {
  const tempDir = mkdtempSync(path.join(tmpdir(), "grok-search-mock-"));
  const mockPath = path.join(tempDir, "fetch-mock.mjs");

  try {
    writeFileSync(mockPath, mockSource);
    return spawnSync("node", ["--import", mockPath, scriptPath, ...args], {
      encoding: "utf8",
      ...options,
    });
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

test("grok-search returns a machine-readable error on empty input by default", () => {
  const result = runCli([]);

  assert.equal(result.status, 1);
  assert.deepEqual(JSON.parse(result.stdout), {
    ok: false,
    schema_version: "1",
    error: {
      code: "missing_query",
      message: "query is required",
    },
  });
});

test("grok-search returns a plain-text error on empty input in text mode", () => {
  const result = runCli(["--format", "text"]);

  assert.equal(result.status, 1);
  assert.match(result.stdout, /query is required/i);
  assert.doesNotMatch(result.stdout, /^\s*\{/);
});

test("json mode returns a missing_api_key error when no key is configured", () => {
  const tempDir = mkdtempSync(path.join(tmpdir(), "grok-search-test-"));
  try {
    const result = runCli(["latest xAI news"], {
      cwd: tempDir,
      env: { ...process.env, XAI_API_KEY: "" },
    });

    assert.equal(result.status, 1);
    assert.deepEqual(JSON.parse(result.stdout), {
      ok: false,
      schema_version: "1",
      error: {
        code: "missing_api_key",
        message: "XAI_API_KEY is required",
      },
    });
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("env var overrides .env.local and .env", () => {
  const tempDir = mkdtempSync(path.join(tmpdir(), "grok-search-env-"));
  try {
    writeFileSync(path.join(tempDir, ".env"), "XAI_API_KEY=env-file-key\n");
    writeFileSync(path.join(tempDir, ".env.local"), "XAI_API_KEY=env-local-key\n");

    const result = runCli(["query", "--max-turns", "99"], {
      cwd: tempDir,
      env: { ...process.env, XAI_API_KEY: "env-var-key" },
    });

    assert.equal(result.status, 1);
    assert.equal(JSON.parse(result.stdout).error.code, "invalid_max_turns");
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("explicit empty env var does not fall back to .env files", () => {
  const tempDir = mkdtempSync(path.join(tmpdir(), "grok-search-empty-env-"));
  try {
    writeFileSync(path.join(tempDir, ".env"), "XAI_API_KEY=env-file-key\n");
    writeFileSync(path.join(tempDir, ".env.local"), "XAI_API_KEY=env-local-key\n");

    const result = runCli(["query"], {
      cwd: tempDir,
      env: { ...process.env, XAI_API_KEY: "" },
    });

    assert.equal(result.status, 1);
    assert.equal(JSON.parse(result.stdout).error.code, "missing_api_key");
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("blank .env.local does not fall back to .env", () => {
  const tempDir = mkdtempSync(path.join(tmpdir(), "grok-search-empty-local-"));
  try {
    writeFileSync(path.join(tempDir, ".env"), "XAI_API_KEY=env-file-key\n");
    writeFileSync(path.join(tempDir, ".env.local"), "XAI_API_KEY=\n");

    const result = runCli(["query"], {
      cwd: tempDir,
      env: { ...process.env },
    });

    assert.equal(result.status, 1);
    assert.equal(JSON.parse(result.stdout).error.code, "missing_api_key");
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("invalid --mode fails before any network call", () => {
  const result = runCli(["query", "--mode", "bad-mode"], {
    env: { ...process.env, XAI_API_KEY: "test-key" },
  });

  assert.equal(result.status, 1);
  assert.equal(JSON.parse(result.stdout).error.code, "invalid_mode");
});

test("invalid --max-turns fails before any network call", () => {
  const result = runCli(["query", "--max-turns", "99"], {
    env: { ...process.env, XAI_API_KEY: "test-key" },
  });

  assert.equal(result.status, 1);
  assert.equal(JSON.parse(result.stdout).error.code, "invalid_max_turns");
});

test("invalid date values return invalid_date", () => {
  const result = runCli(["query", "--from", "2026-99-99"], {
    env: { ...process.env, XAI_API_KEY: "test-key" },
  });

  assert.equal(result.status, 1);
  assert.equal(JSON.parse(result.stdout).error.code, "invalid_date");
});

test("conflicting domain filters are rejected", () => {
  const result = runCli(
    ["query", "--allow-domains", "example.com", "--exclude-domains", "blocked.com"],
    { env: { ...process.env, XAI_API_KEY: "test-key" } },
  );

  assert.equal(result.status, 1);
  assert.equal(JSON.parse(result.stdout).error.code, "conflicting_filters");
});

test("conflicting handle filters are rejected", () => {
  const result = runCli(
    ["query", "--allow-handles", "@xai", "--exclude-handles", "@spam"],
    { env: { ...process.env, XAI_API_KEY: "test-key" } },
  );

  assert.equal(result.status, 1);
  assert.equal(JSON.parse(result.stdout).error.code, "conflicting_filters");
});

test("malformed domains are rejected", () => {
  const result = runCli(["query", "--allow-domains", "example.com,,bad"], {
    env: { ...process.env, XAI_API_KEY: "test-key" },
  });

  assert.equal(result.status, 1);
  assert.equal(JSON.parse(result.stdout).error.code, "invalid_domain_list");
});

test("malformed handles are rejected", () => {
  const result = runCli(["query", "--allow-handles", "@xai,not-a-handle"], {
    env: { ...process.env, XAI_API_KEY: "test-key" },
  });

  assert.equal(result.status, 1);
  assert.equal(JSON.parse(result.stdout).error.code, "invalid_handle_list");
});

test("parseArgs keeps an explicit model override", () => {
  const parsed = grokSearch.parseArgs(["query", "--model", "grok-4"]);
  assert.equal(parsed.model, "grok-4");
});

test("auto mode sends web_search and x_search with default media understanding", async () => {
  const requests = [];
  const providerJson = {
    output_text: "Latest launch is scheduled for Friday.",
    citations: [{ url: "https://example.com/launch" }],
    tool_calls: [{ id: "call_1", type: "web_search" }],
    server_side_tool_usage: [{ type: "web_search" }],
  };

  const result = await grokSearch.runSearch(
    {
      query: "latest SpaceX launch details",
      mode: "auto",
      maxTurns: 3,
      model: "grok-4-1-fast",
      from: null,
      to: null,
      allowDomains: [],
      excludeDomains: [],
      allowHandles: [],
      excludeHandles: [],
      linksOnly: false,
    },
    {
      apiKey: "test-key",
      fetchImpl: async (url, init) => {
        requests.push({ url, init });
        return {
          ok: true,
          json: async () => providerJson,
        };
      },
    },
  );

  const body = JSON.parse(requests[0].init.body);
  assert.equal(requests[0].url, "https://api.x.ai/v1/responses");
  assert.equal(body.model, "grok-4-1-fast");
  assert.equal(body.max_turns, 3);
  assert.deepEqual(
    body.tools.map((tool) => tool.type),
    ["web_search", "x_search"],
  );
  assert.equal(body.tools[0].web_search.enable_image_understanding, true);
  assert.equal(body.tools[1].x_search.enable_image_understanding, true);
  assert.equal(body.tools[1].x_search.enable_video_understanding, true);
  assert.equal(result.ok, true);
});

test("web mode sends only web_search", async () => {
  const requests = [];
  await grokSearch.runSearch(
    {
      query: "recent docs",
      mode: "web",
      maxTurns: 2,
      model: "grok-4-1-fast",
      from: null,
      to: null,
      allowDomains: ["example.com"],
      excludeDomains: [],
      allowHandles: [],
      excludeHandles: [],
      linksOnly: false,
    },
    {
      apiKey: "test-key",
      fetchImpl: async (url, init) => {
        requests.push({ url, init });
        return {
          ok: true,
          json: async () => ({ output_text: "ok", citations: [] }),
        };
      },
    },
  );

  const body = JSON.parse(requests[0].init.body);
  assert.deepEqual(body.tools.map((tool) => tool.type), ["web_search"]);
});

test("x mode sends only x_search", async () => {
  const requests = [];
  await grokSearch.runSearch(
    {
      query: "recent x posts",
      mode: "x",
      maxTurns: 2,
      model: "grok-4-1-fast",
      from: "2026-04-01",
      to: "2026-04-07",
      allowDomains: [],
      excludeDomains: [],
      allowHandles: ["@xai"],
      excludeHandles: [],
      linksOnly: false,
    },
    {
      apiKey: "test-key",
      fetchImpl: async (url, init) => {
        requests.push({ url, init });
        return {
          ok: true,
          json: async () => ({ output_text: "ok", citations: [] }),
        };
      },
    },
  );

  const body = JSON.parse(requests[0].init.body);
  assert.deepEqual(body.tools.map((tool) => tool.type), ["x_search"]);
});

test("successful provider response normalizes to the v1 JSON contract", () => {
  const result = grokSearch.normalizeSuccess({
    query: "latest SpaceX launch details",
    options: {
      mode: "auto",
      maxTurns: 3,
      model: "grok-4-1-fast",
      from: null,
      to: null,
      allowDomains: [],
      excludeDomains: [],
      allowHandles: [],
      excludeHandles: [],
      linksOnly: false,
    },
    providerJson: {
      output_text: "Latest launch is scheduled for Friday.",
      citations: [{ url: "https://example.com/launch" }],
      tool_calls: [{ id: "call_1", type: "web_search" }],
      server_side_tool_usage: [{ type: "web_search" }],
    },
  });

  assert.deepEqual(result, {
    ok: true,
    schema_version: "1",
    query: "latest SpaceX launch details",
    mode: "auto",
    model: "grok-4-1-fast",
    answer: "Latest launch is scheduled for Friday.",
    citations: ["https://example.com/launch"],
    filters: {
      allow_domains: [],
      exclude_domains: [],
      from: null,
      to: null,
      allow_handles: [],
      exclude_handles: [],
    },
    usage: {
      max_turns: 3,
    },
    tool_usage: {
      tool_calls: [{ id: "call_1", type: "web_search" }],
      server_side_tool_usage: [{ type: "web_search" }],
    },
    links_only: false,
  });
});

test("normalizeSuccess extracts citations and tool usage from live-style output payloads", () => {
  const result = grokSearch.normalizeSuccess({
    query: "latest xAI releases",
    options: {
      mode: "web",
      maxTurns: 3,
      model: "grok-4-1-fast",
      from: null,
      to: null,
      allowDomains: [],
      excludeDomains: [],
      allowHandles: [],
      excludeHandles: [],
      linksOnly: false,
    },
    providerJson: {
      output: [
        {
          type: "web_search_call",
          status: "completed",
          action: { type: "search", query: "latest xAI releases", sources: [] },
        },
        {
          type: "message",
          content: [
            {
              type: "output_text",
              text: "Latest xAI releases summary.",
              annotations: [
                { type: "url_citation", url: "https://docs.x.ai/developers/release-notes" },
                { type: "url_citation", url: "https://x.ai/news" },
              ],
            },
          ],
        },
      ],
      usage: {
        server_side_tool_usage_details: {
          web_search_calls: 1,
          x_search_calls: 0,
          code_interpreter_calls: 0,
        },
      },
    },
  });

  assert.deepEqual(result.citations, [
    "https://docs.x.ai/developers/release-notes",
    "https://x.ai/news",
  ]);
  assert.deepEqual(result.tool_usage.tool_calls, [
    {
      type: "web_search_call",
      status: "completed",
      action: { type: "search", query: "latest xAI releases", sources: [] },
    },
  ]);
  assert.deepEqual(result.tool_usage.server_side_tool_usage, [
    { type: "web_search", calls: 1 },
  ]);
});

test("links-only keeps citations and empties answer", () => {
  const result = grokSearch.normalizeSuccess({
    query: "query",
    options: {
      mode: "auto",
      maxTurns: 3,
      model: "grok-4-1-fast",
      from: null,
      to: null,
      allowDomains: [],
      excludeDomains: [],
      allowHandles: [],
      excludeHandles: [],
      linksOnly: true,
    },
    providerJson: {
      output_text: "This should be removed.",
      citations: [{ url: "https://example.com/launch" }],
      tool_calls: [],
      server_side_tool_usage: [],
    },
  });

  assert.equal(result.answer, "");
  assert.equal(result.links_only, true);
  assert.deepEqual(result.citations, ["https://example.com/launch"]);
});

test("--format text renders a concise answer plus citations", () => {
  const text = grokSearch.renderText({
    answer: "Latest launch is scheduled for Friday.",
    citations: ["https://example.com/launch", "https://x.com/xai/status/123"],
  });

  assert.match(text, /Latest launch is scheduled for Friday\./);
  assert.match(text, /Citations:/);
  assert.match(text, /https:\/\/example\.com\/launch/);
  assert.doesNotMatch(text, /^\s*\{/);
});

test("missing provider answer returns no_useful_answer", async () => {
  await assert.rejects(
    grokSearch.runSearch(
      {
        query: "query",
        mode: "auto",
        maxTurns: 3,
        model: "grok-4-1-fast",
        from: null,
        to: null,
        allowDomains: [],
        excludeDomains: [],
        allowHandles: [],
        excludeHandles: [],
        linksOnly: false,
      },
      {
        apiKey: "test-key",
        fetchImpl: async () => ({
          ok: true,
          json: async () => ({ citations: [] }),
        }),
      },
    ),
    (error) => error?.code === "no_useful_answer",
  );
});

test("provider http errors return machine-readable JSON on stdout", () => {
  const result = runCliWithMock(
    ["query"],
    `
globalThis.fetch = async () => ({
  ok: false,
  status: 500,
  text: async () => "internal failure",
  json: async () => ({ error: { code: "provider_http_error", message: "internal failure" } }),
});
`,
    { env: { ...process.env, XAI_API_KEY: "test-key" } },
  );

  assert.equal(result.status, 1);
  assert.equal(JSON.parse(result.stdout).error.code, "provider_http_error");
});

test("--debug writes raw provider diagnostics to stderr only", () => {
  const result = runCliWithMock(
    ["query", "--debug"],
    `
globalThis.fetch = async () => ({
  ok: true,
  json: async () => ({
    output_text: "debug ready",
    citations: [{ url: "https://example.com/debug" }],
    tool_calls: [{ type: "web_search" }],
    server_side_tool_usage: [{ type: "web_search" }],
  }),
});
`,
    { env: { ...process.env, XAI_API_KEY: "test-key" } },
  );

  assert.equal(result.status, 0);
  assert.equal(JSON.parse(result.stdout).ok, true);
  assert.match(result.stderr, /DEBUG/i);
});

test("unsupported media capability fails fast", () => {
  const result = runCliWithMock(
    ["query"],
    `
globalThis.fetch = async () => ({
  ok: false,
  status: 400,
  text: async () => JSON.stringify({
    error: {
      code: "unsupported_media_capability",
      message: "model does not support image or video understanding"
    }
  }),
  json: async () => ({
    error: {
      code: "unsupported_media_capability",
      message: "model does not support image or video understanding"
    }
  }),
});
`,
    { env: { ...process.env, XAI_API_KEY: "test-key" } },
  );

  assert.equal(result.status, 1);
  assert.equal(JSON.parse(result.stdout).error.code, "unsupported_media_capability");
});

test("text mode errors stay human-readable", () => {
  const result = runCliWithMock(
    ["query", "--format", "text"],
    `
globalThis.fetch = async () => ({
  ok: false,
  status: 500,
  text: async () => "internal failure",
  json: async () => ({ error: { code: "provider_http_error", message: "internal failure" } }),
});
`,
    { env: { ...process.env, XAI_API_KEY: "test-key" } },
  );

  assert.equal(result.status, 1);
  assert.match(result.stdout, /xAI request failed/i);
  assert.doesNotMatch(result.stdout, /^\s*\{/);
});

test("malformed provider output returns provider_output_unparseable", async () => {
  await assert.rejects(
    grokSearch.runSearch(
      {
        query: "query",
        mode: "auto",
        maxTurns: 3,
        model: "grok-4-1-fast",
        from: null,
        to: null,
        allowDomains: [],
        excludeDomains: [],
        allowHandles: [],
        excludeHandles: [],
        linksOnly: false,
      },
      {
        apiKey: "test-key",
        fetchImpl: async () => ({
          ok: true,
          json: async () => "not-an-object",
        }),
      },
    ),
    (error) => error?.code === "provider_output_unparseable",
  );
});

test("skill metadata files exist with required discovery fields", () => {
  const skillMd = readFileSync(path.resolve("skills/grok-search/SKILL.md"), "utf8");
  assert.match(skillMd, /^---[\s\S]*name:\s*grok-search/m);
  assert.match(skillMd, /^---[\s\S]*description:/m);
  assert.match(skillMd, /JSON-first/i);
  assert.match(skillMd, /citations/i);
  assert.match(skillMd, /XAI_API_KEY/);

  const openaiYaml = readFileSync(path.resolve("skills/grok-search/agents/openai.yaml"), "utf8");
  assert.match(openaiYaml, /display_name:/);
  assert.match(openaiYaml, /short_description:/);
  assert.match(openaiYaml, /default_prompt:/);

  const readme = readFileSync(path.resolve("README.md"), "utf8");
  assert.match(readme, /npx skills add https:\/\/github\.com\/wangnov\/grok-search-skill --skill grok-search/);
});
