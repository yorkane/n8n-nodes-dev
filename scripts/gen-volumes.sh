#!/bin/bash
set -e

# 自动扫描 packages/ 下所有 n8n node 包，生成 docker-compose.override.yml
# 这样新增包时无需手动编辑 docker-compose.yml

OVERRIDE_FILE="docker-compose.override.yml"

echo "🔍 扫描 packages/ 目录..."

# 开始生成 override 文件
cat > "$OVERRIDE_FILE" << 'HEADER'
# ⚠️ 自动生成，请勿手动编辑！
# 由 scripts/gen-volumes.sh 生成
# 运行 npm run gen-volumes 重新生成
services:
  n8n:
    volumes:
HEADER

count=0
for pkg_dir in packages/*/; do
  if [ -f "$pkg_dir/package.json" ]; then
    # 检查是否是 n8n node 包 (package.json 中有 n8n 字段)
    has_n8n=$(node -e "const p=require('./$pkg_dir/package.json'); console.log(p.n8n ? 'yes' : 'no')" 2>/dev/null || echo "no")
    if [ "$has_n8n" = "yes" ]; then
      pkg_name=$(node -e "console.log(require('./$pkg_dir/package.json').name)")
      echo "      - ./${pkg_dir%/}:/home/node/.n8n/custom/node_modules/${pkg_name}" >> "$OVERRIDE_FILE"
      echo "  ✅ ${pkg_name}"
      count=$((count + 1))
    fi
  fi
done

echo ""
echo "📝 已生成 $OVERRIDE_FILE ($count 个 node 包)"
echo "   docker compose 会自动合并 override 文件"
