# pi-prevent-sleep

Pi extension that prevents macOS sleep during active agent sessions.

Automatically runs `caffeinate` while the Pi agent is processing and stops it when the session ends. Three manual override commands are also available.

## Install

```bash
pi install npm:@kevinweber/pi-prevent-sleep
```

For HEAD installs from source:

```bash
pi install git:git@github.com:kevinweber/pi-prevent-sleep
```

## What it does

- **Auto-starts** on `agent_start` — no manual action needed during normal use
- **Auto-stops** on `agent_end` (unless you used `/prevent-sleep` to enable it manually) and on `session_shutdown`
- Uses `caffeinate` via bundled shell scripts; no system-level setup required
- Silently does nothing on non-macOS platforms

## Commands

| Command | Description |
|---|---|
| `/prevent-sleep` | Enable sleep prevention manually for the session |
| `/prevent-sleep-stop` | Disable sleep prevention |
| `/prevent-sleep-status` | Show current sleep-prevention status |

## Compatibility

macOS only. On other platforms the extension loads silently; all commands report unsupported.

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md) for the full workflow. Quick start:

```bash
npm install
npm run ci
npm pack --dry-run
```

`npm run ci` runs: `node --check` syntax check → TypeScript strict typecheck → unit tests.
