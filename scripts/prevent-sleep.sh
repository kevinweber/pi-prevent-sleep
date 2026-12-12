#!/usr/bin/env bash
# Keep macOS awake while Pi is actively working.
set -u

SESSION_ID="${1:-$$}"
MARKER="${HOME}/.pi/tmp/caffeinate-${SESSION_ID}.active"
PIDFILE="${HOME}/.pi/tmp/caffeinate-${SESSION_ID}.pid"
mkdir -p "$(dirname "$MARKER")" 2>/dev/null || exit 0
touch "$MARKER"

if [[ -f "$PIDFILE" ]]; then
    PID=$(cat "$PIDFILE" 2>/dev/null || true)
    if [[ -n "$PID" ]] && kill -0 "$PID" 2>/dev/null; then
        exit 0
    fi
    rm -f "$PIDFILE"
fi

(
    caffeinate -dims &
    CPID=$!
    echo "$CPID" > "$PIDFILE"
    while [[ -f "$MARKER" ]] && kill -0 "$CPID" 2>/dev/null; do
        sleep 2
done
    kill "$CPID" 2>/dev/null || true
    rm -f "$PIDFILE"
) >/dev/null 2>&1 &
disown
