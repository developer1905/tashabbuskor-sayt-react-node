#!/bin/sh
# Sinovlarni toza nusxada ishga tushiradi: sh tests/run.sh same_home.py e2e.py
set -e
SRC=$(cd "$(dirname "$0")/.." && pwd); W=$(mktemp -d); cp -r "$SRC/dist" "$SRC/public" "$SRC/seed" "$SRC/src" "$SRC/tests" "$SRC/package.json" "$W/"; ln -s "$SRC/node_modules" "$W/node_modules"; rm -rf "$W/data"
export SITE_DATA_DIR="$W/data"; cd "$W"
pkill -f 'dist/server.mjs' || true; sleep 0.5
PORT=8089 node --disable-warning=ExperimentalWarning dist/server.mjs >"$W/node.log" 2>&1 & P=$!
PORT=8090 TRUST_PROXY=1 node --disable-warning=ExperimentalWarning dist/server.mjs >"$W/node2.log" 2>&1 & P2=$!
sleep 1.5; echo "ish papkasi: $W"; FAIL=0
for t in "$@"; do python3 "tests/$t" http://127.0.0.1:8089/ || { echo "MUVAFFAQIYATSIZ: $t"; FAIL=1; }; done
[ -f data/error.log ] && { echo '--- Server xatolari'; tail -30 data/error.log; }
kill $P $P2; exit $FAIL
