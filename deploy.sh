#!/bin/sh
# Copies code changes to the server (a Synology NAS here) and restarts the dashboard there.
# Expects Node 22 in ~/dashboard/node and the app in ~/dashboard/app there. Leaves its .env and data/ alone, so settings, cached data and the battery log stay put.
set -e
cd "$(dirname "$0")"
# Where to deploy: DEPLOY_HOST=user@host, from the environment or from .env.
HOST=${DEPLOY_HOST:-$(sed -n 's/^DEPLOY_HOST=//p' .env 2>/dev/null)}
[ -n "$HOST" ] || { echo "Set DEPLOY_HOST=user@host in .env first" >&2; exit 1; }
npm test --silent
tar -czf - server.js stub.js src test package.json package-lock.json start.sh stop.sh | ssh "$HOST" '
  set -e
  cd ~/dashboard/app && tar -xzf -
  export PATH=$HOME/dashboard/node/bin:$PATH NO_UPDATE_NOTIFIER=1
  npm ci --omit=dev --no-audit --no-fund --loglevel=error
  ./stop.sh; sleep 2; ./start.sh'
echo "Deployed. Preview: http://${HOST#*@}:3000/preview"
