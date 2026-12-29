# web-docs

一个自托管的轻量 Markdown 笔记，平替有道云笔记。**每篇文档就是 `docs/` 目录下的一个 `.md` 文件**，通过浏览器即可查看、搜索、新建、编辑、删除，浏览器里保存的内容直接落到 Web 服务器磁盘。后端用 **PHP** 编写，无第三方依赖。

## 功能

- 📋 列出全部文档（按更新时间倒序，带标题、摘要、时间）
- 🔍 按标题 / 内容关键字搜索
- ✏️ 浏览器内新建、编辑 Markdown
- 💾 保存到服务器磁盘（一个文档一个 `.md` 文件，纯文本可直接备份）
- 🗑️ 删除文档
- 📱 电脑 / 手机浏览器自适应
- 🔌 后端零第三方依赖，前端纯静态、断网可用

## 快速开始（PHP 内置服务器，本地/内网验证）

环境要求：**PHP 5.6+**（推荐 7.x / 8.x，需 `mbstring` 扩展）。

```bash
# 1. 进入项目目录
cd web-docs

# 2. 启动内置服务器（端口 8000，可自行改）
php -S 0.0.0.0:8000 router.php

# 3. 浏览器打开
#    http://localhost:8000
```

无需 Composer，无需构建。

## 目录结构

```
web-docs/
├── router.php           # PHP 内置服务器路由（仅本地验证用）
├── public/              # Web 根目录（Nginx/Apache 站点指向这里）
│   ├── index.html       # 页面框架
│   ├── style.css
│   ├── app.js           # 前端交互
│   ├── markdown.js      # 极简 Markdown 渲染器
│   └── api.php          # 后端 REST API
├── docs/                # 运行时笔记（每篇一个 .md，本地数据，已被 .gitignore 排除）
├── examples/            # 示例文档（入库参考）
└── README.md
```

> `docs/` 是个人笔记与附件的存放目录，默认不纳入 Git 版本库；公开仓库请勿提交含账号、密码、密钥等敏感信息的笔记。

## HTTP API

| 方法   | 路径                | 说明                            |
| ------ | ------------------- | ------------------------------- |
| GET    | `/api/docs`         | 列出全部文档；`?search=关键字`  |
| GET    | `/api/docs/{name}`  | 读取单篇文档内容                |
| POST   | `/api/docs`         | 新建或覆盖保存（JSON：`name`, `content`） |
| DELETE | `/api/docs/{name}`  | 删除文档                        |

示例：

```bash
# 新建/保存
curl -X POST http://localhost:8000/api/docs \
  -H 'Content-Type: application/json' \
  -d '{"name":"我的笔记","content":"# 我的笔记\n\n正文…"}'

# 读取
curl http://localhost:8000/api/docs/我的笔记

# 删除
curl -X DELETE http://localhost:8000/api/docs/我的笔记
```

## 部署

- 现代系统（Ubuntu 22.04/24.04 等）：见 [`deploy/DEPLOY.md`](./deploy/DEPLOY.md)（Nginx + PHP-FPM）。
- Ubuntu 14.04 老旧系统：见 [`deploy/DEPLOY-ubuntu1404.md`](./deploy/DEPLOY-ubuntu1404.md)（PHP 5.6/5-fpm）。

## 说明与限制

- 文档名不支持 `\ / : * ? " < > |` 等文件系统非法字符；服务端已做路径穿越防护。
- 当前为单人本地 / 内网使用，**未做登录鉴权**；公网部署请在 Nginx 层加 Basic Auth 或访问白名单。
- Markdown 渲染器为内置简化版，覆盖常用语法；如需 GFM 全量语法（任务列表、脚注等）可自行替换渲染库。

## 许可

MIT
