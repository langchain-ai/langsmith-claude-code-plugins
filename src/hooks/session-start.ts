import { LOGIN_NOTICE_KIND } from "@langchain/plugins-base/auth";
import {
  NOTICE_COOLDOWN_OFF,
  NOTICE_KINDS,
  SESSION_START_CLAUDE_CONTEXT,
  SESSION_START_HOOK,
  SESSION_START_NOTICE_COOLDOWN,
} from "../constants.js";
import { loadConfig } from "../config.js";
import { readUploadNotices } from "../engine-writer.js";
import type { Config, SessionStartHookInput, SessionStartNotice } from "../types.js";
import { isPayloadForHook } from "../utils/harness.js";
import { initHook } from "../utils/hook-init.js";
import { readStdin } from "../utils/stdin.js";
import { claimNotice } from "./user-prompt-submit.js";

export async function main(): Promise<void> {
  const input: SessionStartHookInput = await readStdin();
  if (!isPayloadForHook(input, SESSION_START_HOOK)) return;
  const config = initHook(input.cwd);
  const setup = config ?? loadConfig({ cwd: input.cwd });
  if (setup.noticeCooldown === NOTICE_COOLDOWN_OFF) return;
  const notice = config ? uploadNotice(config) : setupNotice(setup);
  if (notice === undefined) return;
  await claimNotice(notice.kind, { ...setup, noticeCooldown: SESSION_START_NOTICE_COOLDOWN });
  console.log(
    JSON.stringify({
      systemMessage: notice.message,
      hookSpecificOutput: {
        hookEventName: SESSION_START_HOOK,
        additionalContext: SESSION_START_CLAUDE_CONTEXT,
      },
    }),
  );
}

function uploadNotice(config: Config): SessionStartNotice | undefined {
  const { loginNotice, credentialNotice } = readUploadNotices(config);
  if (loginNotice) return { kind: LOGIN_NOTICE_KIND, message: loginNotice };
  if (credentialNotice) return { kind: NOTICE_KINDS.credential, message: credentialNotice };
  return undefined;
}

function setupNotice(setup: Config): SessionStartNotice | undefined {
  if (setup.managedConfigProblem) {
    return { kind: NOTICE_KINDS.managed, message: setup.managedConfigProblem };
  }
  if (setup.enabled && setup.credentialProblem) {
    return { kind: NOTICE_KINDS.credential, message: setup.credentialProblem };
  }
  return undefined;
}
