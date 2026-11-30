#!/usr/bin/env bash
# SITETALK 데모 빌드: src → dist/index.html (JS·CSS를 한 파일에 인라인)
# 사용: bash scripts/build.sh [아티팩트 URL]
set -euo pipefail
cd "$(dirname "$0")/.."
ESBUILD="${ESBUILD:-$(command -v esbuild || echo node_modules/.bin/esbuild)}"
[ -x "$ESBUILD" ] || ESBUILD=/opt/npm-tools/node_modules/esbuild/bin/esbuild
URL="${1:-}"
mkdir -p dist .build
"$ESBUILD" src/main.tsx --bundle --minify --format=iife --target=es2020 --jsx=automatic \
  --define:process.env.NODE_ENV='"production"' --define:__ARTIFACT_URL__="\"$URL\"" \
  --loader:.css=css --outdir=.build --log-level=warning
python3 - <<'PY'
import pathlib
html = pathlib.Path('index.html').read_text(encoding='utf-8')
js = pathlib.Path('.build/main.js').read_text(encoding='utf-8').replace('</script', '<\\/script')
css = pathlib.Path('.build/main.css').read_text(encoding='utf-8')
out = html.replace('/*__CSS__*/', css).replace('/*__JS__*/', js)
pathlib.Path('dist/index.html').write_text(out, encoding='utf-8')
print(f"dist/index.html  {len(out.encode())/1024:.0f} KB")
PY
