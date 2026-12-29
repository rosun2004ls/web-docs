# web-docs

一个自托管的轻量 Markdown 笔记，平替有道云笔记。**每篇文档就是 `docs/` 目录下的一个 `.md` 文件**，通过浏览器即可查看、搜索、新建、编辑、删除，浏览器里保存的内容直接落到 Web 服务器磁盘。

## 功能

- 📋 列出全部文档（按更新时间倒序，带标题、摘要、时间）
- 🔍 按标题 / 内容关键字搜索
- ✏️ 浏览器内新建、编辑 Markdown
- 💾 保存到服务器磁盘（一个文档一个 `.md` 文件，纯文本可直接备份）
- 🗑️ 删除文档
- 📱 电脑 / 手机浏览器自适应
- 🔌 零第三方运行时依赖，仅用 Node.js 内置模块，断网可用

## 快速开始

环境要求：Node.js 18+（开发验证用 v22）。

```bash
# 1. 进入项目目录
cd web-docs

# 2. 启动服务（默认端口 3000，可用 PORT 环境变量覆盖）
node server.js

# 3. 浏览器打开
#    http://localhost:3000
```

无需 `npm install`，无需构建。

## 目录结构

```
web-docs/
├── server.js            # 后端：HTTP 服务 + REST API（零依赖）
├── public/              # 前端静态资源
│   ├── index.html
│   ├── style.css
│   ├── app.js           # 前端交互
│   └── markdown.js      # 极简 Markdown 渲染器
├── docs/                # 所有笔记文档（每篇一个 .md）
└── README.md
```

## HTTP API

| 方法   | 路径                  | 说明                          |
| ------ | --------------------- | ----------------------------- |
| GET    | `/api/docs`           | 列出全部文档；`?search=关键字` |
| GET    | `/api/docs/:name`     | 读取单篇文档内容              |
| POST   | `/api/docs`           | 新建或覆盖保存（JSON：`name`, `content`）|
| DELETE | `/api/docs/:name`     | 删除文档                      |

示例：

```bash
# 新建/保存
curl -X POST http://localhost:3000/api/docs \
  -H 'Content-Type: application/json' \
  -d '{"name":"我的笔记","content":"# 我的笔记\n\n正文…"}'

# 读取
curl http://localhost:3000/api/docs/我的笔记

# 删除
curl -X DELETE http://localhost:3000/api/docs/我的笔记
```

## 说明与限制

- 文档名不支持 `\ / : * ? " < > |` 等文件系统非法字符；服务端已做路径穿越防护。
- 当前为单人本地 / 内网使用，**未做登录鉴权**；如需公网部署，请前置反向代理并加上认证（如 Basic Auth / 登录态）。
- Markdown 渲染器为内置简化版，覆盖常用语法；如需 GFM 全量语法（任务列表、脚注等）可自行替换渲染库。

## 许可

MIT
