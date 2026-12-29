# web-docs 阿里云部署指南

> 自托管 Markdown 笔记，Node 零依赖，PM2 守护 + Nginx 反向代理。
>
> **老旧系统（Ubuntu 14.04 等 EOL 系统）**：请改用 [DEPLOY-ubuntu1404.md](./DEPLOY-ubuntu1404.md)（Node 16 + 归档源 + upstart 常驻）。

## 一、服务器准备（阿里云 ECS）

1. 一台 ECS（轻量应用服务器即可，最低配 1C1G 起步够用），操作系统建议 **Ubuntu 22.04 / Debian 12 / Alibaba Cloud Linux 3**。
2. 控制台 **安全组 / 防火墙** 放行：
   - 80（HTTP）、443（HTTPS，如用）
   - 22（SSH，限自己的 IP 更安全）
   - **不要**把 3000 直接对公网开放，只走 Nginx 反代。
3. （可选）备案：若用 **域名** 解析到大陆 ECS，需先完成 ICP 备案；临时用公网 IP 访问可跳过。

## 二、安装运行环境（SSH 登录服务器后执行）

```bash
# 1. Node.js 22（Node 18+ 即可）
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
node -v && npm -v

# 2. PM2 进程守护
sudo npm i -g pm2

# 3. Nginx
sudo apt-get install -y nginx
```

## 三、上传代码

方式 A（GitHub，推荐）：服务器上 `git clone` 你的仓库到 `/opt/web-docs`。

方式 B（本地上传）：把本机 `D:\Projects\web-docs` 整个目录上传到服务器 `/opt/web-docs`（可用 scp / sftp / 宝塔面板）。

```bash
sudo mkdir -p /opt/web-docs
sudo chown -R $USER:$USER /opt/web-docs
# 把代码放进 /opt/web-docs 后：
cd /opt/web-docs
```

本项目**无需 `npm install`**（零第三方依赖）。

## 四、启动服务

```bash
cd /opt/web-docs

# 先手动跑一次验证
node server.js
# 浏览器访问 http://服务器公网IP:3000 应能打开（验证后 Ctrl+C 停掉）

# PM2 后台常驻并开机自启
pm2 start ecosystem.config.js
pm2 save
pm2 startup    # 按输出提示再执行一次那条 sudo 命令，注册开机自启
```

常用 PM2 命令：

```bash
pm2 status              # 查看状态
pm2 logs web-docs       # 看日志
pm2 restart web-docs    # 重启
pm2 stop web-docs       # 停止
```

## 五、配置 Nginx 反代

```bash
# 复制本项目的 Nginx 配置（按需改 server_name 为你的域名/IP）
sudo cp /opt/web-docs/deploy/nginx-web-docs.conf /etc/nginx/conf.d/web-docs.conf

# 测试配置语法
sudo nginx -t
# 生效
sudo systemctl reload nginx
```

之后通过 `http://服务器公网IP`（80 端口）访问即可。

## 六、目录与持久化说明

- 所有笔记存在服务器 `/opt/web-docs/docs/` 下，一篇一个 `.md` 文件。
- **备份**：定期打包 `docs/` 目录即可（可挂到 OSS / 自动快照）。
- 更新代码后，`docs/` 里的笔记不会被覆盖（记得别把 docs 加入 .gitignore，或单独备份）。

## 七、安全建议（公网部署必看）

当前项目**没有内置登录鉴权**，任何人拿到地址都能增删改文档。公网部署建议至少做其一：

1. **Nginx Basic Auth**（最简单）：在 Nginx 的 `location /` 里加 `auth_basic`，用 `htpasswd` 生成账号密码。
2. **只绑定内网 / 加 VPN / 安全组白名单**：安全组只放行你自己的 IP。
3. 后续可在服务端加登录态 / Token 校验，或接阿里云 WAF。

## 八、可选：HTTPS（域名 + Let's Encrypt）

```bash
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d your.domain.com
```

证书自动续期由 certbot 定时器负责。

## 九、常用排错

| 现象 | 排查 |
| --- | --- |
| 打不开 | `pm2 status` 看进程是否在线；`pm2 logs web-docs` 看报错；`sudo nginx -t` 检查 Nginx 配置 |
| 502 Bad Gateway | Node 没起来，或监听端口不是 3000；确认 `server.js` 能手动启动 |
| 写文档 413 | 调大 Nginx `client_max_body_size` |
| 中文文件名乱码 | 服务器 locale 用 UTF-8（`locale` 查看），文件名本身是 UTF-8 即可 |
