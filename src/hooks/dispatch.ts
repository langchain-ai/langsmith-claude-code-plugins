/**
 * One router for every tracing hook.
 *
 * The shared entry calls this once per lifecycle event with the event name as its
 * argument. Routing all nine through one bundle keeps the LangSmith SDK in
 * the artifact once instead of nine times.
 */

import { dispatchHookCommand } from "@langchain/plugins-base/plugin";
import {
  ENGINE_WORKER_ARG,
  EXECUTABLE_NAME,
  LEGACY_TRACING_ENV,
  PLUGIN_FLAG,
  TRACING_PLUGIN,
  USAGE_TEMPLATE,
} from "../constants.js";
import { runEngineWorker } from "../engine-worker.js";
import { PLUGIN_VERSION } from "../integration-version.js";
import { error, initLogger } from "../logger.js";
import { NOTE_HANDLERS, runTracerWorker } from "../tracer-hooks/tracer-hooks.js";
import { HOOK_HANDLERS } from "./registry.js";

const USAGE = USAGE_TEMPLATE.replaceAll(
  "{name}",
  `${EXECUTABLE_NAME} ${PLUGIN_FLAG} ${TRACING_PLUGIN}`,
);

export function runTracing(argv: string[]): Promise<void> {
  const legacyTracing = process.env[LEGACY_TRACING_ENV] === "true";
  return dispatchHookCommand(argv, {
    usage: USAGE,
    version: PLUGIN_VERSION,
    hooks: legacyTracing ? HOOK_HANDLERS : NOTE_HANDLERS,
    worker: {
      command: ENGINE_WORKER_ARG,
      run: ([cwd, sessionId]) =>
        legacyTracing
          ? runEngineWorker(cwd ?? process.cwd(), sessionId)
          : runTracerWorker(cwd ?? process.cwd()),
    },
    onHookError: (name, err) => {
      try {
        initLogger(false);
        error(`${name} hook fatal error: ${err}`);
      } finally {
        process.exit(0);
      }
    },
    onUnknown: (argument) => {
      if (argument?.startsWith("-")) {
        console.error(`unknown option: ${argument}`);
        console.error(USAGE);
        process.exitCode = 1;
        return;
      }
      // Only a bad hooks.json reaches this, so log it rather than failing the hook.
      // No handler ran, so nothing has created the log directory yet.
      initLogger(false);
      error(`Unknown hook event: ${argument ?? "(none)"}`);
    },
  });
}
