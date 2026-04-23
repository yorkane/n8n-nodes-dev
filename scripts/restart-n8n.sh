#!/bin/bash
echo "🔄 重启 n8n 容器以加载最新 nodes..."
sudo docker compose restart n8n
echo "⏳ 等待 n8n 启动..."
sleep 5
echo "✅ n8n 已重启"
echo "📍 n8n UI: http://localhost:5678"
