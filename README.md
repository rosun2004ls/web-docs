# web-docs

一个自托管的轻量富文本笔记，平替有道云笔记。**每篇文档就是 `docs/` 目录下的一个 `.html` 文件**（Quill 所见即所得编辑器输出 HTML），通过浏览器即可查看、搜索、新建、编辑、删除，浏览器里保存的内容直接落到 Web 服务器磁盘。后端用 **PHP** 编写，无第三方依赖。

## 功能

- 📋 列出全部文档（按更新时间倒序，带标题、摘要、时间）
- 🔍 按标题 / 内容关键字搜索
- ✏️ 浏览器内新建、编辑富文本，内置 **Quill** 工具栏编辑器（标题/字体/字号/加粗/斜体/下划线/删除线/文字颜色/高亮/对齐/有序无序与待办列表/引用/代码块/上下标/缩进/链接/图片/附件/清除格式）
- 🖼 上传图片、📎 插入附件（自动存到 `docs/images`、`docs/attachments`）
- 💾 保存到服务器磁盘（一个文档一个 `.html` 文件，纯文本可直接备份）
- 🗑️ 删除文档
- 🔐 账号密码登录（Session 鉴权，未登录无法访问文档接口）
- 📱 电脑 / 手机浏览器自适应
- 🔌 后端零第三方依赖；前端编辑器为**本地离线拷贝**，不依赖 CDN，断网可用

## 快速开始（PHP 内置服务器，本地/内网验证）

环境要求：**PHP 5.6+**（推荐 7.x / 8.x，需 `mbstring` 扩展）。

```bash
# 1. 进入项目目录
cd web-docs

# 2. 启动内置服务器（端口 8000，可自行改）
php -S 0.0.0.0:8000 router.php

# 3. 浏览器打开，先登录
#    http://localhost:8000
#    默认账号 admin / 密码 admin123（上线前务必在 public/api.php 顶部修改）
```

无需 Composer，无需构建。

## 目录结构

```
web-docs/
├── router.php           # PHP 内置服务器路由（仅本地验证用）
├── public/              # Web 根目录（Nginx/Apache 站点指向这里）
│   ├── index.html       # 页面框架
│   ├── style.css
│   ├── app.js           # 前端交互（Quill 初始化 / 上传 / 读写）
│   ├── api.php          # 后端 REST API
│   └── lib/             # 本地离线第三方库（不联网加载）
│       └── quill/       # Quill 1.3.7（snow 主题，UMD 单包）
├── docs/                # 运行时笔记（每篇一个 .html，本地数据，已被 .gitignore 排除）
└── README.md
```

> `docs/` 是个人笔记与附件的存放目录，默认不纳入 Git 版本库；公开仓库请勿提交含账号、密码、密钥等敏感信息的笔记。

## HTTP API

| 方法   | 路径                | 说明                            |
| ------ | ------------------- | ------------------------------- |
| POST   | `/api/login`        | 登录，JSON：`username`, `password` |
| POST   | `/api/logout`       | 退出登录                        |
| GET    | `/api/me`          | 查询当前登录态                  |
| POST   | `/api/upload`      | 上传图片 / 附件（需登录，multipart 字段 `file`），返回 `url`、`name` |
| GET    | `/api/docs`         | 列出全部文档；`?search=关键字`（需登录） |
| GET    | `/api/docs/{name}`  | 读取单篇文档内容（需登录）       |
| POST   | `/api/docs`         | 新建或覆盖保存（需登录，JSON：`name`, `content`） |
| DELETE | `/api/docs/{name}`  | 删除文档（需登录）              |

除 `login / logout / me` 外，其余接口未登录一律返回 `401`。

**上传说明**：图片支持 `png/jpg/jpeg/gif/webp`，附件支持 `pdf/zip/rar/xls/xlsx/csv/mp4`；应用层上限 10MB。若需传更大文件，还要调大 PHP 的 `upload_max_filesize` 和 `post_max_size`。上传文件用随机 ASCII 文件名落盘，避免中文文件名问题。

示例：

```bash
# 新建/保存（content 为 HTML）
curl -X POST http://localhost:8000/api/docs \
  -H 'Content-Type: application/json' \
  -d '{"name":"我的笔记","content":"<h1>我的笔记</h1><p>正文 <strong>加粗</strong>…</p>"}'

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
- 登录账号在 `public/api.php` 顶部的 `WD_AUTH_USER` / `WD_AUTH_PASS`，**公网部署前务必改成强密码**；Session 依赖服务器可写的 Session 目录。
- 正文以 HTML 存储，阅读视图直接渲染；这是登录鉴权的自托管系统，请勿在公开匿名部署中允许他人写入 HTML。新文档一律存为 `.html`。

## 许可

MIT
