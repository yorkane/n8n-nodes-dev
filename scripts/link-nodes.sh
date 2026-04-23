#!/bin/bash
set -e

# 将所有编译好的 node 包链接到 n8n 的 custom 目录
N8N_CUSTOM_DIR="./n8n-data/custom/node_modules"

echo "🔗 链接 node 包到 n8n custom 目录..."

mkdir -p "$N8N_CUSTOM_DIR"

for pkg_dir in packages/*/; do
  if [ -f "$pkg_dir/package.json" ]; then
    pkg_name=$(node -e "console.log(require('./$pkg_dir/package.json').name)")
    target_dir="$N8N_CUSTOM_DIR/$pkg_name"

    # 删除旧链接
    rm -rf "$target_dir"

    # 创建符号链接 (使用绝对路径)
    abs_pkg_dir=$(cd "$pkg_dir" && pwd)
    ln -sf "$abs_pkg_dir" "$target_dir"
    echo "  ✅ $pkg_name → $target_dir"
  fi
done

echo "🔗 链接完成"
