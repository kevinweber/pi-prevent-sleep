#!/usr/bin/env bash
# Stop the Pi prevent-sleep process.
set -u

SESSION_ID="${1:-$$}"
MARKER="${HOME}/.pi/tmp/caffeinate-${SESSION_ID}.active"
PIDFILE="${HOME}/.pi/tmp/caffeinate-${SESSION_ID}.pid"
rm -f "$MARKER" 2>/dev/null || true
sleep 1

if [[ -f "$PIDFILE" ]]; then
    PID=$(cat "$PIDFILE" 2>/dev/null || true)
    if [[ -n "$PID" ]] && kill -0 "$PID" 2>/dev/null; then
        kill "$PID" 2>/dev/null || true
    fi
    rm -f "$PIDFILE"
fi
