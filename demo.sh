#!/usr/bin/env bash
# UVE headless hybrid demo (Northpoint, generic content).
#   ./demo.sh seed     create/refresh the demo content in dotCMS (seed/seed.env)
#   ./demo.sh start    build and start the mock PIM API, and the PUBLIC and PREVIEW instances
#   ./demo.sh stop     stop both instances
#   ./demo.sh status   show what is running
set -euo pipefail
cd "$(dirname "$0")"
PUBLIC_PORT=${PUBLIC_PORT:-4100}
PREVIEW_PORT=${PREVIEW_PORT:-4102}
PIM_PORT=${PIM_PORT:-4300}
start() {
  [ -f .env ] || { echo "Missing .env: run ./demo.sh seed first"; exit 1; }
  stop >/dev/null
  npx ng build >/dev/null
  mkdir -p logs
  PIM_PORT=$PIM_PORT nohup node pim/server.mjs > logs/pim.log 2>&1 & echo $! > logs/pim.pid
  export PIM_URL=${PIM_URL:-http://localhost:$PIM_PORT}
  APP_ROLE=public  PORT=$PUBLIC_PORT  nohup node dist/angular-ssr/server/server.mjs > logs/public.log 2>&1 & echo $! > logs/public.pid
  APP_ROLE=preview PORT=$PREVIEW_PORT nohup node dist/angular-ssr/server/server.mjs > logs/preview.log 2>&1 & echo $! > logs/preview.pid
  sleep 3; status
}
stop() { for f in logs/public.pid logs/preview.pid logs/pim.pid; do [ -f "$f" ] && kill "$(cat "$f")" 2>/dev/null; rm -f "$f"; done; echo stopped; }
status() {
  printf ':%s  ' $PIM_PORT; curl -s -o /dev/null -w '%{http_code}  PIM API (401 without key = OK)\n' localhost:$PIM_PORT/api/products || echo down
  for p in $PUBLIC_PORT $PREVIEW_PORT; do printf ':%s  ' $p; curl -s -o /dev/null -w '%{http_code}  ' localhost:$p/about || true; curl -s localhost:$p/data/role 2>/dev/null; echo; done
}
case "${1:-}" in seed) node seed/seed.mjs "${@:2}";; start) start;; stop) stop;; status) status;; *) sed -n 2,7p "$0";; esac
