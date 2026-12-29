# web-docs 阿里云部署指南（Nginx + PHP-FPM）

> 自托管 Markdown 笔记，PHP 后端、零第三方依赖。
>
> **老旧系统（Ubuntu 14.04 等 EOL 系统）**：请改用 [DEPLOY-ubuntu1404.md](./DEPLOY-ubuntu1404.md)（PHP 5.6 / php5-fpm）。

## 一、服务器准备（阿里云 ECS）

1. 一台 ECS（轻量应用服务器即可，最低配 1C1G 起步够用），操作系统建议 **Ubuntu 22.04 / Debian 12 / Alibaba Cloud Linux 3**。
2. 控制台 **安全组 / 防火墙** 放行：
   - 80（HTTP）、443（HTTPS，如用）
   - 22（SSH，限自己的 IP 更安全）
   - PHP-FPM 走 Unix 套接字，**不需要**对公网开放端口。
3. （可选）备案：若用 **域名** 解析到大陆 ECS，需先完成 ICP 备案；临时用公网 IP 访问可跳过。

## 二、安装运行环境（SSH 登录服务器后执行）

以 Ubuntu 22.04 为例：

```bash
# 1. Nginx
sudo apt-get update
sudo apt-get install -y nginx

# 2. PHP-FPM + mbstring（按系统版本选 php8.1 / php8.0 / php7.4）
sudo apt-get install -y php8.1-fpm php8.1-mbstring

php -v
```

> 其它发行版：Debian 可用 `php-fpm php-mbstring`；Alibaba Cloud Linux 用 `dnf install php-fpm php-mbstring`。记下 FPM 套接字路径（如 `/run/php/php8.1-fpm.sock`），下面 Nginx 配置要用到。

## 三、上传代码

方式 A（GitHub，推荐）：服务器上 `git clone` 仓库到 `/opt/web-docs`。

方式 B（本地上传）：把本机 `D:\Projects\web-docs` 整个目录上传到服务器 `/opt/web-docs`（scp / sftp / 宝塔面板均可）。

```bash
sudo mkdir -p /opt/web-docs
sudo chown -R $USER:$USER /opt/web-docs
cd /opt/web-docs
```

本项目**无需 Composer / 无需 build**。

## 四、目录权限

`docs/` 要让 PHP-FPM 运行用户（通常是 `www-data`）可读写：

```bash
sudo chown -R www-data:www-data /opt/web-docs/docs
sudo chmod -R 755 /opt/web-docs/docs
```

> 上传图片 / 附件需要 `docs/images`、`docs/attachments` 可写；默认 PHP 上传上限较小（`upload_max_filesize=2M`、`post_max_size=8M`），要传大文件请在 `php.ini` 调大后重启 PHP-FPM。Nginx 侧可按需加大 `client_max_body_size`。

## 五、配置 Nginx

```bash
# 复制本项目 Nginx 配置，改两处：server_name、fastcgi_pass 套接字版本
sudo cp /opt/web-docs/deploy/nginx-web-docs.conf /etc/nginx/conf.d/web-docs.conf
sudo vi /etc/nginx/conf.d/web-docs.conf

# 校验语法并 reload
sudo nginx -t
sudo systemctl reload nginx
```

之后通过 `http://服务器公网IP`（80 端口）访问即可。

> 配置里已用 `alias` 把 `docs/` 下的 `images/`、`attachments/`、`我的资源/` 等素材目录对外提供；若你的素材放在别的子目录，在 Nginx 里按同样方式补一条 `location` 即可。`.md` 文档本身不走静态下载，只能经 API 读取。

## 六、验证

```bash
# 命令行自测接口
curl http://127.0.0.1/api/docs
# 浏览器打开 http://服务器公网IP，应看到文档列表，可新建 / 编辑 / 删除
```

## 七、目录与持久化说明

- 所有笔记存在 `/opt/web-docs/docs/` 下，一篇一个 `.md` 文件。
- **备份**：定期打包 `docs/` 目录（可挂 OSS / 自动快照）。
- 更新代码：`git pull` 即可，`docs/` 里的笔记不受影响（不要把 docs 加入 .gitignore）。

## 八、安全建议（公网部署必看）

项目已内置账号密码登录（Session 鉴权），但默认密码 `admin123` 必须先改掉：

1. 编辑 `public/api.php` 顶部的 `WD_AUTH_USER` / `WD_AUTH_PASS`，换成自己的强密码。
2. 确认 PHP-FPM 用户（`www-data`）对 Session 目录可写（默认 `/var/lib/php/sessions`，一般无需额外处理）。
3. 公网仍建议叠加：安全组只放行常用 IP；有条件再上 HTTPS（见下节），避免 Session Cookie 明文传输。
4. 如需更高安全性，可再加 Nginx Basic Auth 或阿里云 WAF。

## 九、可选：HTTPS（域名 + Let's Encrypt）

```bash
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d your.domain.com
```

证书自动续期由 certbot 定时器负责。

## 十、常用排错

| 现象 | 排查 |
| --- | --- |
| 首页 404 | 检查 Nginx `root` 是否指向 `/opt/web-docs/public` |
| 接口 502 / 504 | FPM 没起来：`systemctl status php8.1-fpm`；套接字路径与 Nginx 配置一致 |
| 接口返回空白 / 500 | 看 PHP 错误日志 `/var/log/php8.1-fpm.log`；确认 `mbstring` 已装 |
| 写文档失败 | `docs/` 属主是 `www-data` 且可写 |
| 上传 413 | 调大 Nginx `client_max_body_size` |
| 中文文件名乱码 | 服务器 locale 为 UTF-8（`locale` 查看） |
