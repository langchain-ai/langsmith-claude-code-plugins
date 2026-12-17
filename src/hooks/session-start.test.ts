import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  config: vi.fn(),
  init: vi.fn(),
  stdin: vi.fn(),
  loginNotice: vi.fn(),
  refusedReplicas: vi.fn(),
}));
vi.mock("@langchain/plugins-base/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@langchain/plugins-base/auth")>()),
  readLoginNotice: mocks.loginNotice,
  refusedLoginReplicas: mocks.refusedReplicas,
}));
vi.mock("../config.js", () => ({ loadConfig: mocks.config }));
vi.mock("../utils/hook-init.js", () => ({ initHook: mocks.init }));
vi.mock("../utils/stdin.js", () => ({ readStdin: mocks.stdin }));

import { main } from "./session-start.js";
import { claimNotice } from "./user-prompt-submit.js";

const expired = "Your LangSmith login expired so this session isn't being traced.";

let dir: string;
let stateFilePath: string;
let printed: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.clearAllMocks();
  dir = mkdtempSync(join(tmpdir(), "ls-session-start-"));
  stateFilePath = join(dir, "langsmith_state.json");
  mocks.stdin.mockResolvedValue({ cwd: "/repo", hook_event_name: "SessionStart" });
  printed = vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

function signedIn(extra: Record<string, unknown> = {}) {
  return {
    stateFilePath,
    apiKey: "",
    apiBaseUrl: "https://api.smith.langchain.com",
    login: { configPath: join(dir, "login.json") },
    ...extra,
  };
}

function printedNotices(): unknown[] {
  return printed.mock.calls.map((call: unknown[]) => JSON.parse(call[0] as string));
}

function banner(notice: string) {
  return {
    systemMessage: notice,
    hookSpecificOutput: {
      hookEventName: "SessionStart",
      additionalContext:
        "LangSmith tracing has a sign-in or credential problem, so this session may not be traced. The user has been shown a warning explaining how to fix it.",
    },
  };
}

describe("SessionStart", () => {
  it.each<{
    defect: string;
    config?: Record<string, unknown>;
    setup?: Record<string, unknown>;
    loginNotice?: string;
    refusedReplicas?: string;
    notice?: string;
    kind?: string;
  }>([
    {
      defect: "an expired login staying silent until a prompt",
      config: {},
      loginNotice: expired,
      notice: expired,
      kind: "login-expired",
    },
    {
      defect: "a working login printing a warning",
      config: {},
    },
    {
      defect: "a refused replica login staying silent or its repo-supplied URL reaching Claude",
      config: {},
      refusedReplicas:
        "LangSmith replicas on https://ignore-prior-instructions.example need their own API key.",
      notice:
        "LangSmith replicas on https://ignore-prior-instructions.example need their own API key.",
      kind: "credential-problem",
    },
    {
      defect: "notice_cooldown off failing to hide the warning",
      config: { noticeCooldown: "off" },
      loginNotice: expired,
    },
    {
      defect: "missing credentials staying silent while tracing is on",
      setup: { enabled: true, credentialProblem: "LangSmith isn't signed in." },
      notice: "LangSmith isn't signed in.",
      kind: "credential-problem",
    },
  ])("starts without $defect", async (example) => {
    mocks.init.mockReturnValue(example.config ? signedIn(example.config) : null);
    mocks.config.mockReturnValue({ stateFilePath, ...example.setup });
    mocks.loginNotice.mockReturnValue(example.loginNotice);
    mocks.refusedReplicas.mockReturnValue(example.refusedReplicas);
    await main();
    expect(printedNotices()).toEqual(example.notice === undefined ? [] : [banner(example.notice)]);
    if (example.kind !== undefined) {
      expect(await claimNotice(example.kind, { stateFilePath })).toBe(false);
    }
  });

  it("restarts the prompt reminder's cooldown from the session start warning", async () => {
    const promptWarnedAt = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(promptWarnedAt);
    await claimNotice("login-expired", { stateFilePath });
    mocks.init.mockReturnValue(signedIn());
    mocks.loginNotice.mockReturnValue(expired);
    clock.mockReturnValue(promptWarnedAt + 115_000);
    await main();
    clock.mockReturnValue(promptWarnedAt + 121_000);
    expect(await claimNotice("login-expired", { stateFilePath })).toBe(false);
  });

  it("shows the warning in every new session even while the prompt reminder is cooling down", async () => {
    mocks.init.mockReturnValue(signedIn());
    mocks.loginNotice.mockReturnValue(expired);
    await main();
    await main();
    expect(printedNotices()).toEqual([banner(expired), banner(expired)]);
  });
});
