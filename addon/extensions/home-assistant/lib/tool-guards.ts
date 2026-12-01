/**
 * tool_call guards for pi's built-in tools (ported from upstream dkmaker/hass-pi-agent):
 *   - bash timeout: default 60s, hard cap 600s (pi has no default timeout)
 *   - filesystem write-guard for write/edit/bash (see write-guard.ts)
 *   - /write-allow slash command so the USER can unblock paths at runtime
 *     (slash commands can't be invoked by the agent itself)
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
  getMode, isWriteAllowed, resolveWritePath, checkBashCommand, checkScriptCode, blockReason,
  readUserAllow, writeUserAllow, USER_ALLOW_FILE,
} from "./write-guard.js";

const BASH_DEFAULT_TIMEOUT_S = 60;
const BASH_MAX_TIMEOUT_S = 600;

const SHELL_LANGS = new Set(["bash", "sh", "shell", "zsh"]);

/** Inspect generic `command` / `commands[]` / `code` inputs; return the first blocked path. */
export function checkCodeTool(input: unknown, cwd: string): string | undefined {
  if (!input || typeof input !== "object") return undefined;
  const inp = input as { command?: unknown; commands?: unknown; code?: unknown; language?: unknown };
  const shell: string[] = [];
  if (typeof inp.command === "string") shell.push(inp.command);
  if (Array.isArray(inp.commands)) {
    for (const c of inp.commands) {
      if (typeof c === "string") shell.push(c);
      else if (c && typeof (c as { command?: unknown }).command === "string") shell.push((c as { command: string }).command);
    }
  }
  for (const cmd of shell) {
    const res = checkBashCommand(cmd, cwd);
    if (!res.allowed) return res.blocked[0];
    const sres = checkScriptCode(cmd); // e.g. python3 -c '...' inside a command
    if (!sres.allowed) return sres.blocked[0];
  }
  if (typeof inp.code === "string") {
    const lang = typeof inp.language === "string" ? inp.language.toLowerCase() : "";
    if (SHELL_LANGS.has(lang)) {
      const res = checkBashCommand(inp.code, cwd);
      if (!res.allowed) return res.blocked[0];
    }
    const res = checkScriptCode(inp.code);
    if (!res.allowed) return res.blocked[0];
  }
  return undefined;
}

export function registerToolGuards(pi: ExtensionAPI): void {
  pi.on("tool_call", async (event, ctx) => {
    // pi applies in-place mutations of tool_call.input before running the tool.
    if (event.toolName === "bash") {
      const input = event.input as { timeout?: number };
      const t = typeof input.timeout === "number" && Number.isFinite(input.timeout) && input.timeout > 0
        ? input.timeout
        : BASH_DEFAULT_TIMEOUT_S;
      input.timeout = Math.min(t, BASH_MAX_TIMEOUT_S);
    }

    const mode = getMode();
    if (mode === "off") return;

    const cwd = ctx?.cwd || process.cwd();
    let target: string | undefined;
    if (event.toolName === "write" || event.toolName === "edit") {
      const p = (event.input as { path?: string }).path;
      if (p) {
        const abs = resolveWritePath(p, cwd);
        if (!isWriteAllowed(abs)) target = abs;
      }
    } else if (event.toolName === "bash") {
      target = checkCodeTool(event.input, cwd); // shell patterns + embedded scripts (python3 << EOF)
    } else if (!event.toolName.startsWith("ha_")) {
      // Other code-running tools (e.g. context-mode's ctx_execute,
      // ctx_execute_file, ctx_batch_execute) bypass write/edit/bash.
      target = checkCodeTool(event.input, cwd);
    }

    if (!target) return;
    if (mode === "warn") {
      console.error(`[write-guard] would block write to ${target} (warn mode)`);
      return;
    }
    return { block: true, reason: blockReason(target) };
  });

  pi.registerCommand("write-allow", {
    description: "Write-guard: list allowed paths, allow one (/write-allow www/**) or remove one (/write-allow remove www/**)",
    handler: async (args, ctx) => {
      const parts = (args || "").trim().split(/\s+/).filter(Boolean);
      const current = readUserAllow();

      if (parts.length === 0) {
        const fromOption = (process.env.PI_WRITE_GUARD_ALLOW || "").split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
        const lines = [
          `Write-guard mode: ${getMode()}`,
          `Allowed via /write-allow: ${current.length ? current.join(", ") : "(none)"}`,
          `Allowed via add-on option write_guard_allow: ${fromOption.length ? fromOption.join(", ") : "(none)"}`,
          "Always allowed: configuration.yaml and files it !includes; anything outside /homeassistant.",
          "Usage: /write-allow <glob>   e.g. /write-allow www/**",
          "       /write-allow remove <glob>",
        ];
        ctx.ui.notify(lines.join("\n"), "info");
        return;
      }

      if (parts[0] === "remove" || parts[0] === "rm") {
        const glob = parts[1];
        if (!glob || !current.includes(glob)) {
          ctx.ui.notify(`Not in the /write-allow list: ${glob ?? "(missing glob)"}`, "warning");
          return;
        }
        writeUserAllow(current.filter((g) => g !== glob));
        ctx.ui.notify(`Write-guard: removed ${glob}`, "info");
        return;
      }

      const glob = parts[0].replace(/^\/homeassistant\//, "").replace(/^\.\//, "");
      if (glob.startsWith("/") || glob.includes("..")) {
        ctx.ui.notify("Use a path relative to /homeassistant, e.g. www/** or custom_components/my_integration/**", "warning");
        return;
      }
      writeUserAllow([...current, glob]);
      ctx.ui.notify(`Write-guard: the agent may now write to /homeassistant/${glob} (saved in ${USER_ALLOW_FILE}). Ask it to retry.`, "info");
    },
  });
}
