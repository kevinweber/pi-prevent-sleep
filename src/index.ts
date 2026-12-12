import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { access, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const sessionId = String(process.pid);
const marker = join(process.env.HOME ?? ".", `.pi/tmp/caffeinate-${sessionId}.active`);
const pidFile = join(process.env.HOME ?? ".", `.pi/tmp/caffeinate-${sessionId}.pid`);

// Scripts are bundled alongside this extension file.
const scriptsDir = join(dirname(fileURLToPath(import.meta.url)), "scripts");

async function runScript(pi: ExtensionAPI, script: string): Promise<void> {
  await pi.exec("bash", [join(scriptsDir, script), sessionId], { timeout: 5000 });
}

async function isActive(): Promise<boolean> {
  try {
    await access(marker);
    const pid = Number.parseInt(await readFile(pidFile, "utf8"), 10);
    if (!Number.isInteger(pid) || pid <= 0) return false;
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export default function (pi: ExtensionAPI) {
  let supported = process.platform === "darwin";
  let manuallyEnabled = false;

  const start = async (ctx: { ui: { notify: (message: string, level?: "info" | "warning" | "error") => void } }, notify = false) => {
    if (!supported) return;
    await runScript(pi, "prevent-sleep.sh");
    if (notify) ctx.ui.notify("Prevent sleep enabled", "info");
  };

  const stop = async (ctx: { ui: { notify: (message: string, level?: "info" | "warning" | "error") => void } }, notify = false) => {
    if (supported) await runScript(pi, "cleanup-sleep.sh");
    if (notify) ctx.ui.notify("Prevent sleep disabled", "info");
  };

  pi.registerCommand("prevent-sleep", {
    description: "Enable macOS sleep prevention for this Pi session",
    handler: async (_args, ctx) => {
      if (!supported) {
        ctx.ui.notify("Prevent sleep is currently supported only on macOS", "warning");
        return;
      }
      manuallyEnabled = true;
      await start(ctx, true);
    },
  });

  pi.registerCommand("prevent-sleep-stop", {
    description: "Disable macOS sleep prevention",
    handler: async (_args, ctx) => {
      manuallyEnabled = false;
      await stop(ctx, true);
    },
  });

  pi.registerCommand("prevent-sleep-status", {
    description: "Show macOS sleep-prevention status",
    handler: async (_args, ctx) => {
      const active = supported && await isActive();
      ctx.ui.notify(
        supported
          ? active ? "Prevent sleep is active" : "Prevent sleep is inactive"
          : "Prevent sleep is unsupported on this platform",
        active ? "info" : "warning",
      );
    },
  });

  pi.on("agent_start", async (_event, ctx) => {
    if (supported) await start(ctx);
  });

  pi.on("agent_end", async (_event, ctx) => {
    if (supported && !manuallyEnabled) await stop(ctx);
  });

  pi.on("session_shutdown", async (_event, ctx) => {
    manuallyEnabled = false;
    if (supported) await stop(ctx);
  });
}
