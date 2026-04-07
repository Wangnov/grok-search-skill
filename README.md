# Grok Search Skill

An agent-first Grok search skill for `skills.sh`.

## Install

```bash
npx skills add https://github.com/wangnov/grok-search-skill --skill grok-search
```

## Configuration

Set `XAI_API_KEY` directly, or place it in `.env.local` or `.env` in the caller's working directory.

## What It Does

- Searches the web with Grok
- Searches X with Grok
- Returns JSON-first output with citations by default
- Supports text output for manual inspection
- Exposes filters for domains, handles, dates, and search depth

## Quick Commands

```bash
node skills/grok-search/scripts/grok-search.mjs "latest xAI releases"
node skills/grok-search/scripts/grok-search.mjs "recent xAI posts" --mode x --format text
node skills/grok-search/scripts/selftest.mjs
```
