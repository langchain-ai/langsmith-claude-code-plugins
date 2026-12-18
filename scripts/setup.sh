#!/bin/sh

main() {
  set -eu
  marketplace_source="langchain-ai/langsmith-claude-code-plugins"
  plugin="langsmith-tracing@langsmith-claude-code-plugins"

  if ! command -v claude >/dev/null 2>&1; then
    echo "Claude Code's claude command wasn't found. Install Claude Code from https://code.claude.com/docs/en/setup, then run this again." >&2
    exit 1
  fi

  claude plugin marketplace add "$marketplace_source"
  claude plugin install "$plugin" --scope user

  cat <<'GUIDE'

LangSmith tracing is installed but stays off until you finish these steps.

1. Sign in with `langsmith auth login` from the LangSmith CLI (https://docs.langchain.com/langsmith/langsmith-cli#install), or set CC_LANGSMITH_API_KEY to a key from smith.langchain.com under Settings then API Keys

2. Switch tracing on with { "enabled": true } in ~/.claude/langsmith.json, or TRACE_TO_LANGSMITH=true in your shell

Every other setting, such as where traces go, is in the README:
https://github.com/langchain-ai/langsmith-claude-code-plugins#settings
GUIDE
}

main
