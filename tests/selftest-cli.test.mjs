import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const selftestPath = path.resolve("skills/grok-search/scripts/selftest.mjs");

function runSelftest(args, options = {}) {
  return spawnSync("node", [selftestPath, ...args], {
    encoding: "utf8",
    ...options,
  });
}

function runSelftestWithMock(args, mockSource, options = {}) {
  const tempDir = mkdtempSync(path.join(tmpdir(), "grok-selftest-mock-"));
  const mockPath = path.join(tempDir, "fetch-mock.mjs");

  try {
    writeFileSync(mockPath, mockSource);
    return spawnSync("node", ["--import", mockPath, selftestPath, ...args], {
      encoding: "utf8",
      ...options,
    });
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

test("selftest without --live performs only local checks", () => {
  const result = runSelftest([]);

  assert.equal(result.status, 0);
  assert.match(result.stdout, /local checks passed/i);
});

test("selftest --live requires XAI_API_KEY", () => {
  const result = runSelftest(["--live"], {
    env: { ...process.env, XAI_API_KEY: "" },
  });

  assert.equal(result.status, 1);
  assert.match(result.stdout, /missing_api_key/i);
});

test("selftest --live performs one minimal provider request", () => {
  const tempDir = mkdtempSync(path.join(tmpdir(), "grok-selftest-live-"));
  const countPath = path.join(tempDir, "count.txt");

  try {
    const result = runSelftestWithMock(
      ["--live"],
      `
import fs from "node:fs";
let calls = 0;
globalThis.fetch = async () => {
  calls += 1;
  return {
    ok: true,
    json: async () => ({
      output_text: "ok",
      citations: [{ url: "https://example.com/live" }]
    }),
  };
};
process.on("exit", () => {
  fs.writeFileSync(${JSON.stringify(countPath)}, String(calls));
});
`,
      {
        env: { ...process.env, XAI_API_KEY: "test-key" },
      },
    );

    assert.equal(result.status, 0);
    assert.equal(readFileSync(countPath, "utf8"), "1");
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("selftest --live maps provider failures to machine-readable output", () => {
  const result = runSelftestWithMock(
    ["--live"],
    `
globalThis.fetch = async () => ({
  ok: false,
  status: 500,
  text: async () => "internal failure",
  json: async () => ({ error: { code: "provider_http_error", message: "internal failure" } }),
});
`,
    {
      env: { ...process.env, XAI_API_KEY: "test-key" },
    },
  );

  assert.equal(result.status, 1);
  assert.match(result.stdout, /provider_http_error/i);
});

test("selftest local mode validates config discovery and output shape", () => {
  const tempDir = mkdtempSync(path.join(tmpdir(), "grok-selftest-local-"));

  try {
    writeFileSync(path.join(tempDir, ".env.local"), "XAI_API_KEY=test-key\n");
    const result = runSelftest([], { cwd: tempDir });

    assert.equal(result.status, 0);
    assert.match(result.stdout, /local checks passed/i);
    assert.match(result.stdout, /output shape/i);
    assert.match(result.stdout, /flag validation ok/i);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("selftest rejects unknown flags before live execution", () => {
  const result = runSelftest(["--bad-flag"], {
    env: { ...process.env, XAI_API_KEY: "test-key" },
  });

  assert.equal(result.status, 1);
  assert.match(result.stdout, /unknown_flag/i);
});
