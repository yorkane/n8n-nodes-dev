# n8n Custom Nodes 开发工作区

基于 [`ghcr.io/deluxebear/n8n:chs`](https://github.com/deluxebear/n8n) 中文 n8n 镜像，使用 **Monorepo + Docker Compose** 进行多 custom node 包的开发、测试与发布。

## 技术栈

| 组件 | 说明 |
|------|------|
| **n8n** | `ghcr.io/deluxebear/n8n:chs` 中文版，端口 `5678` |
| **Verdaccio** | 私有 npm registry，端口 `4873` |
| **esbuild** | 极速 TypeScript 编译（~2ms），开发 watch 模式 |
| **tsc** | TypeScript 官方编译器，用于生产构建与类型检查 |
| **npm workspaces** | Monorepo 多包管理 |
| **Docker Compose** | 一键编排 n8n + Verdaccio 容器 |

## 项目结构

```
n8n-nodes-dev/
├── docker-compose.yml            # Docker 编排：n8n + Verdaccio
├── package.json                  # Monorepo 根配置 (npm workspaces)
├── .npmrc                        # npm registry 指向本地 Verdaccio
├── .env.example                  # 环境变量模板
│
├── packages/                     # 🔧 所有 node 包（每个子目录 = 一个 npm 包）
│   └── n8n-nodes-starter/        # 示例 node 包
│       ├── nodes/                # 节点源码 (TypeScript)
│       │   └── Example/
│       │       └── Example.node.ts
│       ├── credentials/          # 凭证定义 (可选)
│       ├── icons/                # 节点图标 (可选，支持 SVG/PNG)
│       ├── dist/                 # 编译输出 (gitignore)
│       ├── package.json          # 包配置 (含 n8n.nodes 注册)
│       ├── tsconfig.json         # TypeScript 配置
│       └── esbuild.config.mjs    # esbuild 快速构建配置
│
├── scripts/                      # 🛠 开发辅助脚本
│   ├── dev.sh                    # 一键启动开发环境
│   ├── restart-n8n.sh            # 重启 n8n 加载最新节点
│   ├── link-nodes.sh             # 链接 node 包到 n8n custom 目录
│   └── publish-all.sh            # 批量发布到 Verdaccio
│
├── verdaccio/
│   └── config.yaml               # Verdaccio 配置 (npmmirror 代理)
│
├── n8n-data/                     # n8n 运行时数据 (SQLite DB, gitignore)
└── node_modules/                 # 依赖 (gitignore)
```

## 快速开始

### 前置条件

- **Node.js** ≥ v22 + npm
- **Docker** + Docker Compose 插件
- 当前用户需要 `sudo` 权限执行 docker 命令

### 1. 安装依赖

```bash
# 使用 npmmirror 加速（首次安装时 Verdaccio 还未启动）
npm install --registry https://registry.npmmirror.com/
```

### 2. 启动开发环境

```bash
# 一键启动 (Docker 服务 + 构建 + watch)
npm run dev

# 或手动分步执行：
sudo docker compose up -d          # 启动 n8n + Verdaccio
npm run build:fast --workspaces    # esbuild 快速构建
sudo docker compose restart n8n    # 重启 n8n 加载节点
```

启动后访问：
- **n8n 编辑器**: http://localhost:5678
- **Verdaccio**: http://localhost:4873

### 3. 开发循环

```
修改 .ts 源码 → esbuild 自动编译 (~2ms) → npm run restart → 刷新浏览器
```

---

## 新建节点包

### 方式一：复制模板（推荐）

```bash
# 1. 复制 starter 包
cp -r packages/n8n-nodes-starter packages/n8n-nodes-myservice

# 2. 修改 package.json
cd packages/n8n-nodes-myservice
```

编辑 `package.json`，修改以下字段：

```jsonc
{
  "name": "n8n-nodes-myservice",           // ⬅ 必须以 n8n-nodes- 开头
  "description": "My custom n8n nodes",
  "n8n": {
    "nodes": [
      "dist/nodes/MyNode/MyNode.node.js"   // ⬅ 指向编译后的 .js 文件
    ],
    "credentials": [
      "dist/credentials/MyApi.credentials.js"  // ⬅ 如有凭证
    ]
  }
}
```

```bash
# 3. 在 docker-compose.yml 中添加 volume 挂载
#    在 n8n 服务的 volumes 下新增一行：
#    - ./packages/n8n-nodes-myservice:/home/node/.n8n/custom/node_modules/n8n-nodes-myservice

# 4. 安装依赖 + 构建
npm install --registry https://registry.npmmirror.com/
npm run build:fast --workspaces

# 5. 重启 n8n
npm run restart
```

### 方式二：使用官方脚手架

```bash
cd packages/
npm create @n8n/node
# 按提示填写包名、节点名等信息
# 然后同样需要在 docker-compose.yml 中添加 volume 挂载
```

---

## 开发节点

### 节点文件结构

每个节点由以下文件组成：

```
nodes/
└── MyNode/
    ├── MyNode.node.ts       # 节点主逻辑（必需）
    ├── MyNode.node.json     # 节点文档描述（可选，codex）
    └── mynode.svg           # 节点图标（可选）
```

> ⚠️ **注意事项**
> - 使用 `import type` 导入 `n8n-workflow` 中的接口（避免运行时引用错误）
> - `inputs` / `outputs` 使用字符串 `['main']`，不要使用 `NodeConnectionType.Main`
> - 类名必须与文件名一致：`MyNode.node.ts` → `export class MyNode`
> - esbuild 不做类型检查，如需检查请运行 `npx tsc --noEmit`

---

## 本地测试

### 构建 & 加载

```bash
# 快速构建（esbuild, ~2ms）
npm run build:fast --workspaces

# 重启 n8n 加载最新节点
npm run restart

# 打开浏览器验证
# http://localhost:5678 → 搜索你的节点名
```

### Watch 模式

```bash
# 启动 esbuild watch，文件保存后自动编译
npm run build:watch --workspaces

# 另开终端，修改代码后执行：
npm run restart
```

### 查看日志

```bash
# 查看 n8n 启动日志（确认节点是否加载成功）
sudo docker logs n8n-dev

# 实时跟踪日志
sudo docker logs -f n8n-dev

# 如需 debug 详细日志，修改 docker-compose.yml：
# N8N_LOG_LEVEL=debug
```

### 类型检查

```bash
# esbuild 不做类型检查，手动运行 tsc 验证
cd packages/n8n-nodes-myservice
npx tsc --noEmit
```

---

## 发布到 Verdaccio

### 首次配置

```bash
# 1. 在 Verdaccio 注册用户（首次）
npm adduser --registry http://localhost:4873/
# 输入用户名、密码、邮箱

# 2. 发布所有包
npm run publish:all
```

### 发布单个包

```bash
cd packages/n8n-nodes-myservice
npm publish --registry http://localhost:4873/
```

### 版本更新

```bash
cd packages/n8n-nodes-myservice

# 更新版本号
npm version patch    # 0.1.0 → 0.1.1
# 或
npm version minor    # 0.1.0 → 0.2.0

# 发布
npm publish --registry http://localhost:4873/
```

---

## 生产部署

### 方式一：从 Verdaccio 安装（推荐）

在生产环境的 n8n 容器中通过 npm 安装已发布的包：

```bash
# 进入 n8n 容器
sudo docker exec -it n8n-prod sh

# 安装 custom node
cd /home/node/.n8n/custom
npm init -y
npm install n8n-nodes-myservice --registry http://<verdaccio-host>:4873/

# 重启 n8n
exit
sudo docker restart n8n-prod
```

### 方式二：Volume 挂载（开发/预发布）

在 `docker-compose.yml` 中直接挂载编译好的包：

```yaml
services:
  n8n:
    volumes:
      - ./packages/n8n-nodes-myservice:/home/node/.n8n/custom/node_modules/n8n-nodes-myservice
```

---

## 常用命令速查

| 命令 | 说明 |
|------|------|
| `npm run dev` | 🚀 一键启动开发环境 |
| `npm run build:fast --workspaces` | ⚡ esbuild 快速构建所有包 |
| `npm run build:watch --workspaces` | 👀 esbuild watch 模式 |
| `npm run build --workspaces` | 🔨 tsc 完整构建（含类型检查） |
| `npm run restart` | 🔄 重启 n8n 加载最新节点 |
| `npm run publish:all` | 📦 发布所有包到 Verdaccio |
| `npm run lint --workspaces` | 🔍 ESLint 代码检查 |
| `sudo docker compose up -d` | 启动容器 |
| `sudo docker compose down` | 停止容器 |
| `sudo docker compose ps` | 查看容器状态 |
| `sudo docker logs n8n-dev` | 查看 n8n 日志 |
| `sudo docker logs -f n8n-dev` | 实时跟踪 n8n 日志 |

---

## 开发流程图

```
┌──────────────────────────────────────────────────────────┐
│                      开发阶段                             │
│                                                          │
│   编写 .ts ──→ esbuild watch ──→ dist/ ──→ restart n8n   │
│      │            (~2ms)           │          (~5s)       │
│      │                             │                      │
│      └─── 浏览器验证 ←─────────────┘                      │
│             localhost:5678                                 │
└───────────────────────┬──────────────────────────────────┘
                        │ 开发完成
                        ▼
┌──────────────────────────────────────────────────────────┐
│                      发布阶段                             │
│                                                          │
│   npm version patch ──→ npm publish ──→ Verdaccio        │
│                           │              localhost:4873   │
│                           ▼                               │
│                   生产 n8n 容器                            │
│                   npm install ──→ 重启 n8n                │
└──────────────────────────────────────────────────────────┘
```

## 参考资料

- [n8n 官方文档 - 创建节点](https://docs.n8n.io/integrations/creating-nodes/)
- [n8n-nodes-starter (官方模板)](https://github.com/n8n-io/n8n-nodes-starter)
- [n8n 内置节点源码](https://github.com/n8n-io/n8n/tree/master/packages/nodes-base/nodes)
- [Verdaccio 文档](https://verdaccio.org/docs/what-is-verdaccio)
