#!/bin/sh
# 在 n8n 容器启动前，从 Verdaccio 安装 Midscene 节点
set -e

REGISTRY="${VERDACCIO_URL:-http://verdaccio:4873}"
CUSTOM_DIR="/home/node/.n8n/custom"

echo "📦 从 Verdaccio ($REGISTRY) 安装 Midscene 节点..."

# 确保 custom 目录存在
mkdir -p "$CUSTOM_DIR"
cd "$CUSTOM_DIR"

# 初始化 package.json（如果不存在）
if [ ! -f package.json ]; then
  npm init -y --registry "$REGISTRY" 2>/dev/null
fi

# 安装 n8n-nodes-midscene
echo "  → 安装 n8n-nodes-midscene ..."
npm install n8n-nodes-midscene --registry "$REGISTRY" --prefer-online 2>&1

echo "✅ 节点安装完成"
echo ""
echo "📋 已安装的节点包："
ls -la "$CUSTOM_DIR/node_modules/" | grep n8n-nodes

echo ""
echo "🚀 启动 n8n..."
# 调用原始的 docker entrypoint
exec /docker-entrypoint.sh
