# Ubuntu 14.04（64 位）适配部署指南（PHP）

> 仅用于**必须留在 14.04** 的场景。14.04 已 EOL，本方案只建议内网 / 安全组白名单访问，**不要裸奔公网**。
>
> 现代系统（Ubuntu 22.04/24.04）请走 [`DEPLOY.md`](./DEPLOY.md)。

## 0. 兼容性结论（先看）

- 后端为 **PHP**，代码兼容 **PHP 5.6 / 7.x**：未用标量类型声明、返回类型、箭头函数、`??` 等新语法。
- 14.04 官方源自带 **PHP 5.5.9**；推荐用 ondrej PPA 装 **PHP 5.6**（`php5-fpm` + `php5.6-mbstring`）。
- 无需 Node、无需 PM2、无需编译；PHP-FPM 由 upstart 托管。

## 1. 更换归档 apt 源

```bash
sudo cp /etc/apt/sources.list /etc/apt/sources.list.bak
sudo sed -i -E 's/[a-z]+\.archive\.ubuntu\.com/old-releases.ubuntu.com/g; s/security\.ubuntu\.com/old-releases.ubuntu.com/g' /etc/apt/sources.list
sudo apt-get update
```

> 若 update 仍报 404，手动把 `/etc/apt/sources.list` 里的仓库地址改为 `http://old-releases.ubuntu.com/ubuntu trusty main restricted universe multiverse`。

## 2. 安装 Nginx 与 PHP-FPM

```bash
sudo apt-get install -y nginx git curl

# 方式一：官方源自带 php5（5.5.9）
sudo apt-get install -y php5-fpm php5-mbstring

# 方式二：若要 PHP 5.6（PPA 可用时）
# sudo add-apt-repository ppa:ondrej/php
# sudo apt-get update
# sudo apt-get install -y php5.6-fpm php5.6-mbstring
```

确认 FPM 套接字路径（二选一，按实际）：

```bash
ls /var/run/php5-fpm.sock        # php5-fpm
ls /var/run/php/php5.6-fpm.sock  # php5.6-fpm
```

## 3. 上传代码

```bash
sudo mkdir -p /opt/web-docs
sudo chown -R $USER:$USER /opt/web-docs
git clone https://github.com/rosun2004ls/web-docs.git /opt/web-docs
# 或本地上传整个目录到 /opt/web-docs
cd /opt/web-docs
```

无需 Composer。

## 4. 目录权限

```bash
# FPM 用户通常是 www-data
sudo chown -R www-data:www-data /opt/web-docs/docs
sudo chmod -R 755 /opt/web-docs/docs
```

## 5. 配置 Nginx

复制配置并按本机 FPM 套接字修改：

```bash
sudo cp /opt/web-docs/deploy/nginx-web-docs.conf /etc/nginx/conf.d/web-docs.conf
sudo vi /etc/nginx/conf.d/web-docs.conf
```

把 `fastcgi_pass` 改成第 2 步确认的套接字，例如：

```nginx
fastcgi_pass unix:/var/run/php5-fpm.sock;
```

> 14.04 的 Nginx 为 1.4.x，`try_files`、`location ~ \.php$` 均支持；配置里的 `root` 指向 `/opt/web-docs/public`。

生效：

```bash
sudo nginx -t
sudo service nginx reload
```

## 6. 启动 / 开机自启

PHP-FPM 与 Nginx 在 14.04 由 upstart 托管，安装后通常已自动开机启动：

```bash
sudo service php5-fpm status      # 或 php5.6-fpm
sudo service nginx status

# 若未自启
sudo update-rc.d php5-fpm defaults
sudo update-rc.d nginx defaults
```

## 7. 验证

```bash
curl http://127.0.0.1/api/docs
# 浏览器访问 http://服务器公网IP，确认列表 / 新建 / 编辑 / 删除正常
```

## 8. 安全红线（14.04 老系统，务必收紧）

1. 先把 `public/api.php` 顶部默认密码 `admin123` 改成强密码；项目内置 Session 登录，但老 PHP 漏洞不会再修。
2. **务必再加访问控制**：Nginx 配 Basic Auth，或安全组只放行自己的 IP；不要把任何端口暴露公网。
3. 不要在这台机器跑其它敏感服务。
4. 条件允许时尽快迁移到 Ubuntu 22.04/24.04 等现代 LTS。

## 9. 备份与更新

- 笔记在 `/opt/web-docs/docs/`，定期打包备份。
- 更新：`cd /opt/web-docs && git pull`，PHP 无需重启（FPM 直接读取新文件）。

## 10. 排错

| 现象 | 排查 |
| --- | --- |
| 接口 502 | FPM 未运行：`service php5-fpm status`；套接字路径与 Nginx 一致 |
| 接口空白 / 500 | 看 `/var/log/php5-fpm.log`；确认 `mbstring` 已装 |
| 写文档失败 | `docs/` 属主 `www-data`、可写 |
| 中文乱码 | `locale` 为 UTF-8；文件名以 UTF-8 落盘 |
| PPA 添加失败 | trusty 的 ondrej PPA 可能已下线，直接用官方 php5 即可 |
