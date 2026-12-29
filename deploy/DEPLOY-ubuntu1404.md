# Ubuntu 14.04（64 位）适配部署指南

> 仅用于**必须留在 14.04** 的场景。14.04 已 EOL、Node 16 也已 EOL，本方案只建议内网 / 安全组白名单访问，**不要裸奔公网**。
>
> 现代系统（Ubuntu 22.04/24.04）请走 [`DEPLOY.md`](./DEPLOY.md)。

## 0. 兼容性结论（先看）

- 代码未使用可选链 `?.`、空值合并 `??` 等 ES2020+ 语法，可在 **Node 16** 上运行。
- 14.04 自带 **glibc 2.19**：Node 18+ 预编译包要求 glibc 2.28，**装不上**；本机可用上限是 **Node 16.20.2**（预编译包基于 glibc 2.17 构建）。
- 14.04 没有 systemd，开机自启用 **upstart**（或 nohup 兜底）。
- trusty 的 apt 源已归档，需先切到 `old-releases.ubuntu.com`。

## 1. 更换归档 apt 源

```bash
sudo cp /etc/apt/sources.list /etc/apt/sources.list.bak
sudo sed -i -E 's/[a-z]+\.archive\.ubuntu\.com/old-releases.ubuntu.com/g; s/security\.ubuntu\.com/old-releases.ubuntu.com/g' /etc/apt/sources.list
sudo apt-get update
```

> 若 update 仍报 404，手动把 `/etc/apt/sources.list` 里的 `trusty` 仓库地址改为 `http://old-releases.ubuntu.com/ubuntu trusty main restricted universe multiverse`。

## 2. 安装 git、Nginx

```bash
sudo apt-get install -y git nginx curl
nginx -v
```

14.04 仓库里的 Nginx 为 1.4.x，`proxy_pass` 反代功能足够用。

## 3. 手动安装 Node 16（不用 nodesource，避免拉到新 Node）

Node 16 最后版本 **16.20.2**，下载 Linux x64 预编译包解压到 `/usr/local`：

```bash
cd /tmp
curl -fsSLO https://nodejs.org/dist/v16.20.2/node-v16.20.2-linux-x64.tar.xz
sudo tar -xJf node-v16.20.2-linux-x64.tar.xz -C /usr/local --strip-components=1

# 校验
node -v    # 应输出 v16.20.2
npm -v
```

> 若 `tar` 不支持 `.xz`，先 `sudo apt-get install -y xz-utils`；或改用 `.tar.gz` 包：
> `https://nodejs.org/dist/v16.20.2/node-v16.20.2-linux-x64.tar.gz`，解压参数 `-xzf`。

### 可能的报错与处理

- **`node: bad ELF interpreter` / `requires GLIBC_2.xx`**：说明 glibc 不满足，Node 16 已是 14.04 上限，无法再高版本；只能换系统。
- **npm 安装慢 / 报错**：换淘宝镜像
  ```bash
  npm config set registry https://registry.npmmirror.com
  ```

## 4. 安装 PM2（锁定兼容版本）

最新 PM2 对 Node 版本要求偏高，14.04 上用 **pm2@5.3.1**（支持 Node 16）：

```bash
sudo npm i -g pm2@5.3.1
pm2 -v
```

## 5. 拉取代码并启动

```bash
sudo mkdir -p /opt/web-docs
sudo chown -R $USER:$USER /opt/web-docs
git clone https://github.com/rosun2004ls/web-docs.git /opt/web-docs
cd /opt/web-docs

# 本项目零第三方依赖，无需 npm install

# 先手动跑一次验证
PORT=3000 node server.js
# 另开 SSH：curl http://127.0.0.1:3000/api/docs 应返回文档列表；验证后 Ctrl+C 停掉

# PM2 常驻
pm2 start ecosystem.config.js
pm2 save
```

## 6. 开机自启（upstart，14.04 无 systemd）

14.04 默认 init 是 upstart。新建服务文件：

```bash
sudo tee /etc/init/web-docs.conf > /dev/null <<'EOF'
description "web-docs markdown notes"
author "rosun2004ls"

start on started mountall
stop on shutdown

respawn
respawn limit 10 5

# 按实际 Node 路径调整（which node 查看）
env NODE_ENV=production
env PORT=3000

script
    export PATH=/usr/local/bin:$PATH
    cd /opt/web-docs
    exec /usr/local/bin/node server.js >> /var/log/web-docs.log 2>&1
end script
EOF
```

启动 / 查看状态：

```bash
sudo initctl reload-configuration
sudo start web-docs
sudo status web-docs
```

> 说明：upstart 方式由系统直接拉起 Node，**不依赖 PM2 开机自启**；PM2 只负责平时的重启/日志管理。
> 如果不想用 upstart，兜底方案是 nohup：
> ```bash
> nohup node /opt/web-docs/server.js > /var/log/web-docs.log 2>&1 &
> ```
> 但 nohup 开机不会自动拉起，重启服务器后需手动执行。

## 7. 配置 Nginx 反代

```bash
sudo cp /opt/web-docs/deploy/nginx-web-docs.conf /etc/nginx/conf.d/web-docs.conf
# 编辑 server_name 为你的域名 / 公网 IP
sudo vi /etc/nginx/conf.d/web-docs.conf

sudo nginx -t
sudo nginx -s reload
```

安全组只放行 **80 / 443 / 22**，**3000 不对公网开放**。

## 8. 备份与更新

- 笔记持久化在 `/opt/web-docs/docs/`，定期打包备份该目录。
- 更新代码：
  ```bash
  cd /opt/web-docs && git pull
  pm2 restart web-docs
  ```

## 9. 安全红线（14.04 + 无鉴权叠加）

1. **务必加访问控制**：在 Nginx 上配 Basic Auth，或安全组只放行你自己的 IP；不要把 3000 端口暴露公网。
2. 不要在这台机器上跑其它敏感服务；老系统 + 老 Node 的漏洞不会再修。
3. 条件允许时，尽快迁移到 Ubuntu 22.04/24.04 等现代 LTS。

## 10. 排错

| 现象 | 排查 |
| --- | --- |
| `node` 命令找不到 | 确认 `/usr/local/bin/node` 存在，`echo $PATH` 含 `/usr/local/bin` |
| PM2 起不来 | `pm2 logs web-docs`；手动 `node server.js` 看报错 |
| 502 | Node 未运行，或端口不是 3000；`sudo status web-docs` / `pm2 status` |
| upstart 不自动拉起 | `cat /var/log/web-docs.log`；确认 `/etc/init/web-docs.conf` 路径与 Node 路径正确 |
| 中文文件名乱码 | `locale` 确认是 UTF-8（`zh_CN.UTF-8` 或 `en_US.UTF-8`） |
