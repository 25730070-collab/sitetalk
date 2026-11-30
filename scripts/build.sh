#!/usr/bin/env bash
# SITETALK 데모 빌드: src → dist/index.html + index.html(루트) (JS·CSS를 한 파일에 인라인)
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
# 템플릿은 스크립트 안에 보관 (루트 index.html도 완성본으로 덮어쓰기 때문)
html = r'''<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="theme-color" content="#F8F5EE" />
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='15' fill='%23F5A623'/%3E%3Cpath d='M17 12h30a8 8 0 0 1 8 8v17a8 8 0 0 1-8 8H30l-9.6 8.3a1.2 1.2 0 0 1-2-.9V45H17a8 8 0 0 1-8-8V20a8 8 0 0 1 8-8z' fill='%2325221E'/%3E%3Cpath d='M20 35.6a12 12 0 0 1 24 0z' fill='%23F5A623'/%3E%3Crect x='29.3' y='20.6' width='5.4' height='10' rx='2.7' fill='%23FFD27A'/%3E%3Crect x='15.5' y='34.6' width='33' height='5' rx='2.5' fill='%23F5A623'/%3E%3C/svg%3E" />
<link rel="apple-touch-icon" href="data:image/png;base64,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" />
<title>SITETALK · 현장 AI 안전교육 (데모)</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700;800&display=swap" rel="stylesheet" />
<style>/*__CSS__*/</style>
</head>
<body>
<div id="root"></div>
<noscript>이 데모는 JavaScript가 필요합니다.</noscript>
<script>/*__JS__*/</script>
</body>
</html>
'''
js = pathlib.Path('.build/main.js').read_text(encoding='utf-8').replace('</script', '<\\/script')
css = pathlib.Path('.build/main.css').read_text(encoding='utf-8')
out = html.replace('/*__CSS__*/', css).replace('/*__JS__*/', js)
pathlib.Path('dist/index.html').write_text(out, encoding='utf-8')
pathlib.Path('index.html').write_text(out, encoding='utf-8')  # 루트에서 바로 열어도 보이도록
print(f"dist/index.html  {len(out.encode())/1024:.0f} KB")
PY
