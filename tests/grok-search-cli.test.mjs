import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const scriptPath = path.resolve("skills/grok-search/scripts/grok-search.mjs");

function runCli(args, options = {}) {
  return spawnSync("node", [scriptPath, ...args], {
    encoding: "utf8",
    ...options,
  });
}

test("grok-search script exists and exits with usage on empty input", () => {
  const result = runCli([]);

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Usage|query/i);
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
