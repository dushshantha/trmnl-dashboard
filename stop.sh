#!/bin/sh
cd "$(dirname "$0")" || exit 1
PIDFILE=data/supervisor.pid
if [ -f "$PIDFILE" ] && kill "$(cat "$PIDFILE")" 2>/dev/null; then echo stopped; else echo "not running"; fi
rm -f "$PIDFILE"
