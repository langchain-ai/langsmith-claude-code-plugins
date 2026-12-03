import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const script = readFileSync(join(root, "scripts/setup.sh"), "utf8");
const marketplace = JSON.parse(readFileSync(join(root, ".claude-plugin/marketplace.json"), "utf8"));
const GUIDE_LINE = "LangSmith tracing is installed";

function pipeIntoSh(input: string, claudeBody?: string) {
  const dir = mkdtempSync(join(tmpdir(), "langsmith-setup-"));
  const claude = join(dir, "claude");
  const log = join(dir, "calls.log");
  if (claudeBody) {
    writeFileSync(claude, `#!/bin/sh\necho "$*" >> "${log}"\n${claudeBody}\n`);
    chmodSync(claude, 0o755);
  }
  const result = spawnSync("/bin/sh", [], {
    input,
    encoding: "utf8",
    env: { PATH: claudeBody ? `${dir}:/usr/bin:/bin` : dir, HOME: dir },
  });
  const calls = existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [];
  for (const file of [claude, log]) if (existsSync(file)) unlinkSync(file);
  rmdirSync(dir);
  return { ...result, calls };
}

describe("setup script", () => {
  it("installs this repo's plugin and prints the guide even when claude reads the piped script as its input", () => {
    const { status, stdout, calls } = pipeIntoSh(script, "cat >/dev/null");
    expect(status).toBe(0);
    expect(calls).toEqual([
      "plugin marketplace add langchain-ai/langsmith-claude-code-plugins",
      `plugin install ${marketplace.plugins[0].name}@${marketplace.name} --scope user`,
    ]);
    expect(stdout).toContain(GUIDE_LINE);
  });

  it("runs nothing when the download is cut off part way", () => {
    const { status, calls } = pipeIntoSh(script.slice(0, script.length / 2), "exit 0");
    expect(status).not.toBe(0);
    expect(calls).toEqual([]);
  });

  it("stops without claiming success when the install fails", () => {
    const { status, stdout, calls } = pipeIntoSh(script, '[ "$2" = install ] && exit 1; exit 0');
    expect(status).not.toBe(0);
    expect(calls).toHaveLength(2);
    expect(stdout).not.toContain(GUIDE_LINE);
  });

  it("explains how to get Claude Code when claude is missing", () => {
    const { status, stdout, stderr } = pipeIntoSh(script);
    expect(status).toBe(1);
    expect(stderr).toContain("Install Claude Code from https://code.claude.com/docs/en/setup");
    expect(stdout).toBe("");
  });
});
