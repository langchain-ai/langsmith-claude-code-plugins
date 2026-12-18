import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ loginNotice: vi.fn() }));
vi.mock("@langchain/plugins-base/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@langchain/plugins-base/auth")>()),
  readLoginNotice: mocks.loginNotice,
}));

import { readUploadNotices, writerOptions, writerReplica } from "./engine-writer.js";
import type { Config } from "./types.js";

const config: Config = {
  enabled: true,
  defaultMuted: false,
  apiKey: "key",
  project: "p",
  apiBaseUrl: "http://127.0.0.1:1",
  stateFilePath: "/state.json",
  debug: false,
  redact: true,
};

describe("writerReplica", () => {
  it("turns the SDK's [project, updates] tuple into a replica", () => {
    expect(writerReplica(["other", { extra: { metadata: { a: 1 } } }] as never)).toEqual({
      projectName: "other",
      updates: { extra: { metadata: { a: 1 } } },
    });
  });

  it("copies an object replica so later edits to the config cannot change it", () => {
    const source = { projectName: "other", updates: { tags: ["x"] } };
    const copy = writerReplica(source as never);
    source.updates.tags.push("y");

    expect(copy).toEqual({ projectName: "other", updates: { tags: ["x"] } });
  });
});

describe("writerOptions", () => {
  it("sends to the configured destination and passes redaction through", () => {
    const rules = [{ pattern: "secret", replace: "hidden" }];

    expect(writerOptions({ ...config, redactExtraRules: rules })).toMatchObject({
      destinations: [{ apiKey: "key", apiUrl: "http://127.0.0.1:1", projectName: "p" }],
      redact: true,
      redactExtraRules: rules,
    });
  });

  it("leaves out redaction rules and replicas it was not given", () => {
    const options = writerOptions(config);

    expect(options).not.toHaveProperty("redactExtraRules");
    expect(options.replicas ?? []).toEqual([]);
  });

  it("carries the configured replicas", () => {
    const options = writerOptions({ ...config, replicas: [{ projectName: "r", apiKey: "k" }] });

    expect(options.replicas).toEqual([{ projectName: "r", apiKey: "k" }]);
  });
});

describe("readUploadNotices", () => {
  const rejected = "Your LangSmith API key was rejected so this session isn't being traced.";
  const keyless = { ...config, apiKey: "" };

  function rejectOnly(...apiKeys: string[]) {
    mocks.loginNotice.mockImplementation(
      (_root: string, _env: unknown, key?: { apiKey: string; apiUrl: string }) =>
        key && apiKeys.includes(key.apiKey) && key.apiUrl === "https://replica.example"
          ? rejected
          : undefined,
    );
  }

  it.each<{
    defect: string;
    config?: Partial<Config>;
    replicas: Config["replicas"];
    rejectedKeys: string[];
    notice?: string;
  }>([
    {
      defect: "a rejected replica key staying silent when it's the only destination",
      replicas: [{ projectName: "r", apiKey: "replica-key", apiUrl: "https://replica.example" }],
      rejectedKeys: ["replica-key"],
      notice: rejected,
    },
    {
      defect: "one rejected replica claiming tracing stopped while another replica still uploads",
      replicas: [
        { projectName: "r", apiKey: "replica-key", apiUrl: "https://replica.example" },
        { projectName: "s", apiKey: "other-key", apiUrl: "https://replica.example" },
      ],
      rejectedKeys: ["replica-key"],
    },
    {
      defect: "a rejected replica claiming tracing stopped while a replica on the main key uploads",
      config: { apiKey: "main-key" },
      replicas: [
        { projectName: "r", apiKey: "replica-key", apiUrl: "https://replica.example" },
        { projectName: "s" },
      ],
      rejectedKeys: ["replica-key"],
    },
  ])("reads notices without $defect", ({ config: main, replicas, rejectedKeys, notice }) => {
    rejectOnly(...rejectedKeys);
    expect(readUploadNotices({ ...keyless, ...main, replicas }).loginNotice).toBe(notice);
  });
});
