#!/bin/bash
set -e

REGISTRY="https://npm.ai-t.wtvdev.com"

echo "📦 发布所有 node 包到 Verdaccio ($REGISTRY)..."

for pkg in packages/*/; do
  if [ -f "$pkg/package.json" ]; then
    pkg_name=$(node -e "console.log(require('./$pkg/package.json').name)")
    echo "  → 发布 $pkg_name"
    (cd "$pkg" && npx -y npm@8 publish --registry "$REGISTRY" 2>&1 || echo "    ⚠️  可能已存在相同版本，跳过")
  fi
done

echo "✅ 发布完成"
