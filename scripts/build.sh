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
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 32 32%22%3E%3Crect width=%2232%22 height=%2232%22 rx=%228%22 fill=%22%23F5A623%22/%3E%3Ctext x=%2216%22 y=%2222%22 font-size=%2216%22 text-anchor=%22middle%22 font-family=%22Arial%22 font-weight=%22700%22 fill=%22%2325221E%22%3ES%3C/text%3E%3C/svg%3E" />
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
