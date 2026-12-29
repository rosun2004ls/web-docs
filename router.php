<?php
/**
 * PHP 内置开发服务器路由（仅用于本地/内网快速验证，生产用 Nginx + PHP-FPM）。
 *
 * 启动：
 *   php -S 0.0.0.0:8000 router.php
 * 访问：
 *   http://localhost:8000/
 */

$uri  = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$path = $uri === '/' ? '/index.html' : $uri;

// API 交给 public/api.php
if (strpos($path, '/api/') === 0 || $path === '/api') {
    require __DIR__ . '/public/api.php';
    return true;
}

// 静态资源：内置服务器 docroot 是项目根，需自行定位 public/ 并输出
$file = __DIR__ . '/public' . $path;
if (is_file($file)) {
    $ext = strtolower(pathinfo($file, PATHINFO_EXTENSION));
    $mime = array(
        'html' => 'text/html; charset=utf-8',
        'css'  => 'text/css; charset=utf-8',
        'js'   => 'application/javascript; charset=utf-8',
        'svg'  => 'image/svg+xml',
        'png'  => 'image/png',
        'ico'  => 'image/x-icon',
    );
    header('Content-Type: ' . (isset($mime[$ext]) ? $mime[$ext] : 'application/octet-stream'));
    readfile($file);
    return true;
}

// 其余路径回退到前端单页
require __DIR__ . '/public/index.html';
return true;
