import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// ── fs mock ───────────────────────────────────────────────────────────────────
// Controls isActive() behavior without real file I/O:
//   accessShouldFail=true  → marker file absent → isActive() returns false
//   accessShouldFail=false → reads pidFile; readFilePid must be a live PID
const fsMockKey = "__piPreventSleepFsMock";
globalThis[fsMockKey] = {
  accessShouldFail: true,
  readFilePid: String(process.pid), // own PID always passes process.kill(pid, 0)
};

const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "node:fs/promises") {
      return { url: "prevent-sleep:mock-fs", shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "prevent-sleep:mock-fs") {
      return {
        format: "module", shortCircuit: true,
        source: `
          export async function access(_path) {
            if (globalThis[${JSON.stringify(fsMockKey)}].accessShouldFail) {
              throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
            }
          }
          export async function readFile(_path, _encoding) {
            return String(globalThis[${JSON.stringify(fsMockKey)}].readFilePid);
          }
        `,
      };
    }
    return next(url, context);
  },
});

const { default: extensionFactory } = await import("./index.ts");
hooks.deregister();

// ── helpers ───────────────────────────────────────────────────────────────────

function overridePlatform(platform) {
  const orig = Object.getOwnPropertyDescriptor(process, "platform");
  Object.defineProperty(process, "platform", { value: platform, configurable: true });
  return () => Object.defineProperty(process, "platform", orig);
}

function makeCtx() {
  return {
    ui: {
      notifications: [],
      notify(text, level) { this.notifications.push({ text, level }); },
    },
  };
}

function makeHarness({ platform = "darwin" } = {}) {
  const commands = {};
  const handlers = {};
  const execCalls = [];

  const pi = {
    commands, handlers, execCalls,
    registerCommand(name, opts) { commands[name] = opts; },
    on(event, handler) { handlers[event] = handler; },
    async exec(...args) { execCalls.push(args); },
  };

  const restore = overridePlatform(platform);
  extensionFactory(pi);
  restore();

  return { pi, ctx: makeCtx() };
}

afterEach(() => {
  globalThis[fsMockKey].accessShouldFail = true;
  globalThis[fsMockKey].readFilePid = String(process.pid);
});

// ── tests ─────────────────────────────────────────────────────────────────────

test("extension exports a default function", () => {
  assert.equal(typeof extensionFactory, "function");
});

test("three commands and three event handlers are registered", () => {
  const { pi } = makeHarness();
  assert.deepEqual(
    Object.keys(pi.commands).sort(),
    ["prevent-sleep", "prevent-sleep-status", "prevent-sleep-stop"],
  );
  assert.deepEqual(
    Object.keys(pi.handlers).sort(),
    ["agent_end", "agent_start", "session_shutdown"],
  );
});

test("/prevent-sleep command has a non-empty description", () => {
  const { pi } = makeHarness();
  assert.ok("prevent-sleep" in pi.commands);
  assert.equal(typeof pi.commands["prevent-sleep"].description, "string");
  assert.ok(pi.commands["prevent-sleep"].description.length > 0);
});

test("/prevent-sleep-stop command has a non-empty description", () => {
  const { pi } = makeHarness();
  assert.ok("prevent-sleep-stop" in pi.commands);
  assert.equal(typeof pi.commands["prevent-sleep-stop"].description, "string");
  assert.ok(pi.commands["prevent-sleep-stop"].description.length > 0);
});

test("/prevent-sleep-status command has a non-empty description", () => {
  const { pi } = makeHarness();
  assert.ok("prevent-sleep-status" in pi.commands);
  assert.equal(typeof pi.commands["prevent-sleep-status"].description, "string");
  assert.ok(pi.commands["prevent-sleep-status"].description.length > 0);
});

test("agent_start triggers caffeinate exec on macOS", async () => {
  const { pi, ctx } = makeHarness({ platform: "darwin" });
  await pi.handlers["agent_start"]({}, ctx);
  assert.equal(pi.execCalls.length, 1);
  assert.equal(pi.execCalls[0][0], "bash");
  assert.ok(pi.execCalls[0][1][0].includes("prevent-sleep.sh"), `expected prevent-sleep.sh in args: ${pi.execCalls[0][1]}`);
});

test("agent_start does not exec on non-macOS", async () => {
  const { pi, ctx } = makeHarness({ platform: "linux" });
  await pi.handlers["agent_start"]({}, ctx);
  assert.equal(pi.execCalls.length, 0);
});

test("agent_end triggers cleanup exec on macOS when not manually enabled", async () => {
  const { pi, ctx } = makeHarness({ platform: "darwin" });
  await pi.handlers["agent_end"]({}, ctx);
  assert.equal(pi.execCalls.length, 1);
  assert.ok(pi.execCalls[0][1][0].includes("cleanup-sleep.sh"), `expected cleanup-sleep.sh in args: ${pi.execCalls[0][1]}`);
});

test("agent_end does not exec when /prevent-sleep was called manually", async () => {
  const { pi, ctx } = makeHarness({ platform: "darwin" });
  // Manually enable — sets manuallyEnabled=true inside the factory closure
  await pi.commands["prevent-sleep"].handler({}, ctx);
  const countAfterManual = pi.execCalls.length;
  assert.ok(countAfterManual >= 1, "expected exec from /prevent-sleep");
  await pi.handlers["agent_end"]({}, ctx);
  // agent_end should NOT fire when manually enabled
  assert.equal(pi.execCalls.length, countAfterManual);
});

test("agent_end does not exec on non-macOS", async () => {
  const { pi, ctx } = makeHarness({ platform: "linux" });
  await pi.handlers["agent_end"]({}, ctx);
  assert.equal(pi.execCalls.length, 0);
});

test("session_shutdown triggers cleanup exec on macOS", async () => {
  const { pi, ctx } = makeHarness({ platform: "darwin" });
  await pi.handlers["session_shutdown"]({}, ctx);
  assert.equal(pi.execCalls.length, 1);
  assert.ok(pi.execCalls[0][1][0].includes("cleanup-sleep.sh"));
});

test("session_shutdown triggers cleanup even when manually enabled, then resets flag", async () => {
  const { pi, ctx } = makeHarness({ platform: "darwin" });
  await pi.commands["prevent-sleep"].handler({}, ctx);
  const countAfterManual = pi.execCalls.length;
  await pi.handlers["session_shutdown"]({}, ctx);
  // session_shutdown always stops regardless of manuallyEnabled
  assert.ok(pi.execCalls.length > countAfterManual);
  assert.ok(pi.execCalls.at(-1)[1][0].includes("cleanup-sleep.sh"));
  // After session_shutdown, agent_end should again trigger stop (manuallyEnabled reset)
  const ctx2 = makeCtx();
  await pi.handlers["agent_end"]({}, ctx2);
  assert.ok(pi.execCalls.length > countAfterManual + 1);
});

test("session_shutdown does not exec on non-macOS", async () => {
  const { pi, ctx } = makeHarness({ platform: "linux" });
  await pi.handlers["session_shutdown"]({}, ctx);
  assert.equal(pi.execCalls.length, 0);
});

test("/prevent-sleep on macOS calls exec and shows info notification", async () => {
  const { pi, ctx } = makeHarness({ platform: "darwin" });
  await pi.commands["prevent-sleep"].handler({}, ctx);
  assert.ok(pi.execCalls.length >= 1);
  assert.ok(ctx.ui.notifications.some((n) => n.level === "info"));
});

test("/prevent-sleep on non-macOS warns and does not exec", async () => {
  const { pi, ctx } = makeHarness({ platform: "linux" });
  await pi.commands["prevent-sleep"].handler({}, ctx);
  assert.equal(pi.execCalls.length, 0);
  assert.ok(ctx.ui.notifications.some((n) => n.level === "warning"));
});

test("/prevent-sleep-stop calls cleanup exec and shows info notification", async () => {
  const { pi, ctx } = makeHarness({ platform: "darwin" });
  await pi.commands["prevent-sleep-stop"].handler({}, ctx);
  assert.equal(pi.execCalls.length, 1);
  assert.ok(pi.execCalls[0][1][0].includes("cleanup-sleep.sh"));
  assert.ok(ctx.ui.notifications.some((n) => n.level === "info"));
});

test("/prevent-sleep-status reports inactive when marker file is absent", async () => {
  globalThis[fsMockKey].accessShouldFail = true;
  const { pi, ctx } = makeHarness({ platform: "darwin" });
  await pi.commands["prevent-sleep-status"].handler({}, ctx);
  const note = ctx.ui.notifications.at(-1);
  assert.ok(note, "expected a notification");
  assert.match(note.text, /inactive/i);
  assert.equal(note.level, "warning");
});

test("/prevent-sleep-status reports active when marker exists and PID is live", async () => {
  globalThis[fsMockKey].accessShouldFail = false;
  globalThis[fsMockKey].readFilePid = String(process.pid); // own PID always alive
  const { pi, ctx } = makeHarness({ platform: "darwin" });
  await pi.commands["prevent-sleep-status"].handler({}, ctx);
  const note = ctx.ui.notifications.at(-1);
  assert.ok(note, "expected a notification");
  // "Prevent sleep is active" — not matching "inactive"
  assert.ok(!note.text.includes("inactive"), `expected active message, got: ${note.text}`);
  assert.equal(note.level, "info");
});

test("/prevent-sleep-status reports unsupported on non-macOS", async () => {
  const { pi, ctx } = makeHarness({ platform: "linux" });
  await pi.commands["prevent-sleep-status"].handler({}, ctx);
  const note = ctx.ui.notifications.at(-1);
  assert.ok(note, "expected a notification");
  assert.match(note.text, /unsupported/i);
});
