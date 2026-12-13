#!/bin/sh
# Starts the dashboard in the background and restarts it if it ever exits. Safe to run more than once.
# On the Synology, DSM's Task Scheduler runs this at boot.
cd "$(dirname "$0")" || exit 1
PIDFILE=data/supervisor.pid
mkdir -p data
if [ -f "$PIDFILE" ] && kill -0 "$(cat "$PIDFILE")" 2>/dev/null; then
  echo "already running (pid $(cat "$PIDFILE"))"
  exit 0
fi
NODE=${NODE:-../node/bin/node}
(
  trap 'kill "$child" 2>/dev/null; exit 0' TERM INT
  while true; do
    [ -f data/server.log ] && [ "$(wc -c < data/server.log)" -gt 5000000 ] && mv data/server.log data/server.log.old
    "$NODE" server.js >> data/server.log 2>&1 &
    child=$!
    wait "$child"
    echo "[$(date)] server exited, restarting in 10s" >> data/server.log
    sleep 10
  done
) > /dev/null 2>&1 &
echo $! > "$PIDFILE"
echo "started (pid $!); log: $(pwd)/data/server.log"
