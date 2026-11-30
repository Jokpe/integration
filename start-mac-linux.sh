#!/bin/sh
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js not found - open index.html for offline mode, or install Node from nodejs.org"
  exit 1
fi
# Open the browser only after the server answers /healthz.
(
  i=0
  while [ "$i" -lt 30 ]; do
    if command -v curl >/dev/null 2>&1; then
      curl -fsS http://127.0.0.1:3000/healthz >/dev/null 2>&1 && break
    elif command -v wget >/dev/null 2>&1; then
      wget -q -O /dev/null http://127.0.0.1:3000/healthz && break
    fi
    sleep 1
    i=$((i + 1))
  done
  (open http://localhost:3000 || xdg-open http://localhost:3000) >/dev/null 2>&1
) &
exec node server.js
