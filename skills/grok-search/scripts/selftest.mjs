#!/usr/bin/env node

import { loadApiKey, parseArgs, normalizeSuccess, runSearch } from "./grok-search.mjs";

function writeError(code, message) {
  process.stdout.write(
    `${JSON.stringify({
      ok: false,
      schema_version: "1",
      error: { code, message },
    })}\n`,
  );
}

function parseSelftestArgs(argv) {
  const options = { live: false };

  for (const argument of argv) {
    if (argument === "--live") {
      options.live = true;
      continue;
    }

    throw new Error(`unknown_flag: ${argument}`);
  }

  return options;
}

function runLocalChecks({ cwd, env }) {
  loadApiKey({ cwd, env });
  parseArgs(["health check", "--mode", "auto", "--max-turns", "3"]);
  normalizeSuccess({
    query: "health check",
    options: {
      mode: "auto",
      maxTurns: 3,
      model: "grok-4-1-fast",
      allowDomains: [],
      excludeDomains: [],
      from: null,
      to: null,
      allowHandles: [],
      excludeHandles: [],
      linksOnly: false,
    },
    providerJson: {
      output_text: "ok",
      citations: [{ url: "https://example.com/health" }],
      tool_calls: [],
      server_side_tool_usage: [],
    },
  });
}

async function runLiveCheck({ cwd, env, fetchImpl }) {
  const apiKey = loadApiKey({ cwd, env });
  if (!apiKey) {
    writeError("missing_api_key", "XAI_API_KEY is required");
    return 1;
  }

  await runSearch(
    {
      query: "xAI web search health check",
      mode: "web",
      maxTurns: 1,
      model: "grok-4-1-fast",
      format: "json",
      debug: false,
      linksOnly: false,
      from: null,
      to: null,
      allowDomains: [],
      excludeDomains: [],
      allowHandles: [],
      excludeHandles: [],
    },
    {
      apiKey,
      fetchImpl,
    },
  );

  process.stdout.write("live checks passed\n");
  return 0;
}

export async function main(argv = process.argv.slice(2), context = {}) {
  const cwd = context.cwd ?? process.cwd();
  const env = context.env ?? process.env;
  const fetchImpl = context.fetchImpl ?? globalThis.fetch;

  try {
    const options = parseSelftestArgs(argv);

    if (!options.live) {
      runLocalChecks({ cwd, env });
      process.stdout.write("local checks passed: config discovery ok; output shape ok\n");
      return 0;
    }

    return await runLiveCheck({ cwd, env, fetchImpl });
  } catch (error) {
    if (typeof error?.message === "string" && error.message.startsWith("unknown_flag:")) {
      writeError("unknown_flag", error.message.replace(/^unknown_flag:\s*/, ""));
      return 1;
    }

    if (error?.code && error?.message) {
      writeError(error.code, error.message);
      return 1;
    }

    throw error;
  }
}

const exitCode = await main();
process.exit(exitCode);
