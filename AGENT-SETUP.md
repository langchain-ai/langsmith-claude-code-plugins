# Set Up LangSmith Tracing for Claude Code

These steps are for an AI agent setting up the LangSmith tracing plugin for Claude Code on the user's machine.

Never ask the user for an API key, never print or log one, and never write one to a file. The user adds their own credentials, so your job is to install the plugin and tell them what's left.

## 1. Install the plugin

Run this in a shell on the user's machine:

```bash
curl -fsSL https://raw.githubusercontent.com/langchain-ai/langsmith-claude-code-plugins/main/scripts/setup.sh | sh
```

It needs the `claude` command and stops with a message if Claude Code isn't installed. It adds the plugin's marketplace and installs `langsmith-tracing` for the user, and it's safe to run again.

Check it worked with `claude plugin list`, which should show `langsmith-tracing@langsmith-claude-code-plugins` as enabled.

## 2. Explain what the user still needs

Tracing stays off until the user signs in and switches it on. Tell them:

- **Sign in** with `langsmith auth login` from the LangSmith CLI, or set `CC_LANGSMITH_API_KEY` in their shell to a key from smith.langchain.com under **Settings** then **API Keys**
- **Turn tracing on** with `"enabled": true` in `~/.claude/langsmith.json`, or `TRACE_TO_LANGSMITH=true`
- **Everything else**, such as where traces go, is in the [README's settings](https://github.com/langchain-ai/langsmith-claude-code-plugins#settings)

## 3. Confirm

Ask the user to start a new Claude Code session and send a message, then look for the trace in LangSmith.
