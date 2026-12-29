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
$path = urldecode($path);

$wdIsWin = strtoupper(substr(PHP_OS, 0, 3)) === 'WIN';
function wd_router_to_fs($s)
{
    global $wdIsWin;
    if (!$wdIsWin) {
        return $s;
    }
    $t = mb_convert_encoding($s, 'GBK', 'UTF-8');
    return ($t === false || $t === '') ? $s : $t;
}

// API 交给 public/api.php
if (strpos($path, '/api/') === 0 || $path === '/api') {
    require __DIR__ . '/public/api.php';
    return true;
}

$mime = array(
    'html' => 'text/html; charset=utf-8',
    'css'  => 'text/css; charset=utf-8',
    'js'   => 'application/javascript; charset=utf-8',
    'svg'  => 'image/svg+xml',
    'png'  => 'image/png',
    'gif'  => 'image/gif',
    'jpg'  => 'image/jpeg',
    'jpeg' => 'image/jpeg',
    'webp' => 'image/webp',
    'ico'  => 'image/x-icon',
    'mp4'  => 'video/mp4',
    'pdf'  => 'application/pdf',
    'zip'  => 'application/zip',
    'rar'  => 'application/x-rar-compressed',
    'xls'  => 'application/vnd.ms-excel',
    'xlsx' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'json' => 'application/json; charset=utf-8',
);

// 静态资源：先在 public/ 下找
$file = __DIR__ . '/public' . wd_router_to_fs($path);
if (is_file($file)) {
    $ext = strtolower(pathinfo($file, PATHINFO_EXTENSION));
    header('Content-Type: ' . (isset($mime[$ext]) ? $mime[$ext] : 'application/octet-stream'));
    readfile($file);
    return true;
}

// 文档附件（图片 / 视频 / PDF / 压缩包 / 表格等）：从 docs/ 目录提供；文档 .html 不走静态下载，只能经 API 读取
$assetExt = array('png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'ico', 'mp4', 'pdf', 'zip', 'rar', 'xls', 'xlsx', 'csv', 'json');
$ext = strtolower(pathinfo($path, PATHINFO_EXTENSION));
if (in_array($ext, $assetExt, true)) {
    $realDocs = realpath(__DIR__ . '/docs');
    if ($realDocs !== false) {
        $candidate = $realDocs . DIRECTORY_SEPARATOR . wd_router_to_fs(ltrim($path, '/\\'));
        $realFile = realpath($candidate);
        if ($realFile !== false && is_file($realFile)
            && strpos($realFile, $realDocs . DIRECTORY_SEPARATOR) === 0) {
            header('Content-Type: ' . (isset($mime[$ext]) ? $mime[$ext] : 'application/octet-stream'));
            readfile($realFile);
            return true;
        }
    }
}

// 其余路径回退到前端单页
require __DIR__ . '/public/index.html';
return true;
