#!/bin/sh
# Put the benchmark into a checkout's UI: inject.sh <checkout> <bench dir>
set -e
mkdir -p "$1/public"
cp "$2/page.js" "$1/public/bench.js"
[ -f "$2/render.js" ] && cp "$2/render.js" "$1/public/render.js"
[ -d "$2/fonts" ] && cp -r "$2/fonts" "$1/public/"
grep -q bench.js "$1/index.html" || perl -pi -e 's#(\s*)(<script type="module" src="/src/main.ts"></script>)#$1$2$1<script type="module" src="/bench.js"></script>#' "$1/index.html"
