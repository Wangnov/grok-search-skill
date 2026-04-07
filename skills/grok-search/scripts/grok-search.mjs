#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const DEFAULT_MODE = "auto";
const DEFAULT_MAX_TURNS = 3;
const DEFAULT_MODEL = "grok-4-1-fast";
const MIN_MAX_TURNS = 1;
const MAX_MAX_TURNS = 10;

class CliError extends Error {
  constructor(code, message, exitCode = 1) {
    super(message);
    this.code = code;
    this.exitCode = exitCode;
  }
}

function usage() {
  return "Usage: grok-search.mjs <query> [--mode auto|web|x] [--max-turns N] [--from YYYY-MM-DD] [--to YYYY-MM-DD]";
}

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function readEnvFile(filePath) {
  try {
    const content = fs.readFileSync(filePath, "utf8");
    const parsed = {};

    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;

      const separatorIndex = trimmed.indexOf("=");
      if (separatorIndex === -1) continue;

      const key = trimmed.slice(0, separatorIndex).trim();
      const value = trimmed.slice(separatorIndex + 1).trim();
      parsed[key] = value;
    }

    return parsed;
  } catch {
    return {};
  }
}

export function loadApiKey({ cwd = process.cwd(), env = process.env } = {}) {
  if (hasOwn(env, "XAI_API_KEY")) return env.XAI_API_KEY;

  const localEnvKey = readEnvFile(path.join(cwd, ".env.local")).XAI_API_KEY;
  if (localEnvKey) return localEnvKey;

  return readEnvFile(path.join(cwd, ".env")).XAI_API_KEY || "";
}

function parseMode(value) {
  if (!["auto", "web", "x"].includes(value)) {
    throw new CliError("invalid_mode", "mode must be one of: auto, web, x");
  }
  return value;
}

function parseMaxTurns(value) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < MIN_MAX_TURNS || number > MAX_MAX_TURNS) {
    throw new CliError(
      "invalid_max_turns",
      `max-turns must be an integer between ${MIN_MAX_TURNS} and ${MAX_MAX_TURNS}`,
    );
  }
  return number;
}

function parseDateFlag(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new CliError("invalid_date", "dates must use YYYY-MM-DD");
  }

  const [year, month, day] = value.split("-").map(Number);
  const candidate = new Date(Date.UTC(year, month - 1, day));
  const matches =
    candidate.getUTCFullYear() === year &&
    candidate.getUTCMonth() === month - 1 &&
    candidate.getUTCDate() === day;

  if (!matches) {
    throw new CliError("invalid_date", "dates must use valid calendar values");
  }

  return value;
}

function parseDomainList(value) {
  const items = value.split(",").map((item) => item.trim());

  if (items.some((item) => item.length === 0)) {
    throw new CliError("invalid_domain_list", "domain lists cannot contain empty items");
  }

  for (const item of items) {
    if (!/^(?:[a-zA-Z0-9-]+\.)+[a-zA-Z0-9-]+$/.test(item)) {
      throw new CliError("invalid_domain_list", "domain lists must contain valid hostnames");
    }
  }

  return items;
}

function parseHandleList(value) {
  const items = value.split(",").map((item) => item.trim());

  if (items.some((item) => item.length === 0)) {
    throw new CliError("invalid_handle_list", "handle lists cannot contain empty items");
  }

  for (const item of items) {
    if (!/^@[A-Za-z0-9_]{1,15}$/.test(item)) {
      throw new CliError("invalid_handle_list", "handle lists must contain valid X handles");
    }
  }

  return items;
}

export function parseArgs(argv) {
  const options = {
    mode: DEFAULT_MODE,
    maxTurns: DEFAULT_MAX_TURNS,
    model: DEFAULT_MODEL,
    from: null,
    to: null,
    allowDomains: [],
    excludeDomains: [],
    allowHandles: [],
    excludeHandles: [],
    queryParts: [],
  };

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];

    if (argument === "--mode") {
      options.mode = parseMode(argv[index + 1]);
      index += 1;
      continue;
    }

    if (argument === "--max-turns") {
      options.maxTurns = parseMaxTurns(argv[index + 1]);
      index += 1;
      continue;
    }

    if (argument === "--model") {
      const value = argv[index + 1];
      if (!value) throw new CliError("invalid_model", "model requires a value");
      options.model = value;
      index += 1;
      continue;
    }

    if (argument === "--from") {
      options.from = parseDateFlag(argv[index + 1]);
      index += 1;
      continue;
    }

    if (argument === "--to") {
      options.to = parseDateFlag(argv[index + 1]);
      index += 1;
      continue;
    }

    if (argument === "--allow-domains") {
      options.allowDomains = parseDomainList(argv[index + 1]);
      index += 1;
      continue;
    }

    if (argument === "--exclude-domains") {
      options.excludeDomains = parseDomainList(argv[index + 1]);
      index += 1;
      continue;
    }

    if (argument === "--allow-handles") {
      options.allowHandles = parseHandleList(argv[index + 1]);
      index += 1;
      continue;
    }

    if (argument === "--exclude-handles") {
      options.excludeHandles = parseHandleList(argv[index + 1]);
      index += 1;
      continue;
    }

    if (argument.startsWith("-")) {
      throw new CliError("unknown_flag", `unknown flag: ${argument}`);
    }

    options.queryParts.push(argument);
  }

  if (options.allowDomains.length && options.excludeDomains.length) {
    throw new CliError("conflicting_filters", "allow-domains and exclude-domains cannot be used together");
  }

  if (options.allowHandles.length && options.excludeHandles.length) {
    throw new CliError("conflicting_filters", "allow-handles and exclude-handles cannot be used together");
  }

  return {
    query: options.queryParts.join(" ").trim(),
    mode: options.mode,
    maxTurns: options.maxTurns,
    model: options.model,
    from: options.from,
    to: options.to,
    allowDomains: options.allowDomains,
    excludeDomains: options.excludeDomains,
    allowHandles: options.allowHandles,
    excludeHandles: options.excludeHandles,
  };
}

function writeJson(payload) {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}

function handleError(error) {
  if (error instanceof CliError) {
    writeJson({
      ok: false,
      schema_version: "1",
      error: {
        code: error.code,
        message: error.message,
      },
    });
    process.exit(error.exitCode);
  }

  throw error;
}

export async function main(argv = process.argv.slice(2), context = {}) {
  const parsed = parseArgs(argv);

  if (!parsed.query) {
    process.stderr.write(`${usage()}\n`);
    return 2;
  }

  const apiKey = loadApiKey({
    cwd: context.cwd ?? process.cwd(),
    env: context.env ?? process.env,
  });

  if (!apiKey) {
    throw new CliError("missing_api_key", "XAI_API_KEY is required");
  }

  process.stderr.write("Search execution is not implemented yet.\n");
  return 2;
}

async function runFromCommandLine() {
  try {
    const exitCode = await main();
    process.exit(exitCode);
  } catch (error) {
    handleError(error);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await runFromCommandLine();
}
