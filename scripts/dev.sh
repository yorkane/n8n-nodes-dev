#!/bin/bash
set -e

echo "🚀 启动 n8n 开发环境..."

# 1. 自动生成 docker-compose.override.yml (发现所有 node 包)
bash scripts/gen-volumes.sh

# 2. 确保 Docker 服务启动
sudo docker compose up -d verdaccio n8n

# 2. 安装依赖 (如果还没有)
if [ ! -d "node_modules" ]; then
  echo "📦 安装依赖..."
  npm install --registry https://registry.npmmirror.com/
fi

# 3. 首次构建
echo "🔨 构建所有 node 包..."
npm run build:fast --workspaces

# 4. 确保 custom 目录存在并链接 node 包
echo "🔗 链接 node 包到 n8n..."
bash scripts/link-nodes.sh

# 5. 重启 n8n 加载 nodes
sudo docker compose restart n8n

echo ""
echo "============================================"
echo "  ✅ 开发环境已启动"
echo "  📍 n8n UI:     http://localhost:5678"
echo "  📍 Verdaccio:  http://localhost:4873"
echo "============================================"
echo ""
echo "👀 启动 watch 模式..."
echo "   修改代码后，运行 npm run restart 重启 n8n"
echo ""

npm run build:watch --workspaces
