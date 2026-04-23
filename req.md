本项目主要基于 ghcr.io/deluxebear/n8n:chs 为基础，进行多个n8n custom nodes的开发
使用docker-compose 进行组织和部署

要求 私有 npm registry + 自动发布
如果没有 配置 私有Npm 则需要帮我配置一个私有的npm
使用verdaccio进行私有npm registry /测试使用


带 Rollup / esbuild（更快构建）
自动生成 n8n node 描述
✅ 自动发布 + Docker CI
✅ Dev 热加载（无需重启 n8n）