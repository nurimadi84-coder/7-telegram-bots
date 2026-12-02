#!/bin/sh
set -eu
mkdir -p /app/data
if [ ! -f /app/data/knowledge_base.md ]; then
  cp /app/seed/knowledge_base.md /app/data/knowledge_base.md
fi
exec node dist/index.js
