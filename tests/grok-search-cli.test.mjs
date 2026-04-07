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
