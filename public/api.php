<?php
/**
 * web-docs —— PHP 后端（平替有道云笔记的自托管富文本文档）
 *
 * 兼容 PHP 5.5 / 5.6 / 7.x / 8.x，无第三方依赖。
 * 每篇文档 = 上级目录 docs/ 下的一个 .html 文件（Quill 富文本输出 HTML）。
 *
 * 接口（与前端 app.js 约定一致）：
 *   GET    /api/docs?search=关键字   列出全部文档（可按标题/内容过滤）
 *   GET    /api/docs/{name}          读取单篇文档
 *   POST   /api/docs                 新建或覆盖保存，JSON：{name, content}
 *   DELETE /api/docs/{name}          删除文档
 */

error_reporting(E_ALL & ~E_DEPRECATED & ~E_NOTICE);

// 统一内部编码为 UTF-8，避免 mbstring 默认 ISO-8859-1 导致隐式转码
if (function_exists('mb_internal_encoding')) {
    mb_internal_encoding('UTF-8');
}

define('DOCS_DIR', dirname(__DIR__) . DIRECTORY_SEPARATOR . 'docs');
define('WD_IS_WIN', strtoupper(substr(PHP_OS, 0, 3)) === 'WIN');

// 兼容 PHP 5.5：hash_equals 自 5.6 引入，旧版本缺失时补一个等值比较实现
if (!function_exists('hash_equals')) {
    function hash_equals($known, $user)
    {
        if (!is_string($known) || !is_string($user)) {
            return false;
        }
        if (strlen($known) !== strlen($user)) {
            return false;
        }
        $diff = 0;
        for ($i = 0; $i < strlen($known); $i++) {
            $diff |= ord($known[$i]) ^ ord($user[$i]);
        }
        return $diff === 0;
    }
}

// ---------- 登录账号（上线前务必修改成自己的强密码） ----------
define('WD_AUTH_USER', 'admin');
define('WD_AUTH_PASS', 'admin123');

// 启动 Session（用于保存登录态）
if (session_status() === PHP_SESSION_NONE) {
    session_start();
}

if (!is_dir(DOCS_DIR)) {
    @mkdir(DOCS_DIR, 0755, true);
}

/** 把可能是 GBK/CP936 的字节规范化为 UTF-8（已是 UTF-8 则原样返回）。 */
function wd_to_utf8($s)
{
    if ($s === '' || mb_check_encoding($s, 'UTF-8')) {
        return $s;
    }
    $t = mb_convert_encoding($s, 'UTF-8', array('GBK', 'CP936', 'BIG5'));
    return ($t === false || $t === '') ? $s : $t;
}

/** 把 UTF-8 文档名转成文件系统可用的编码（仅 Windows 中文区需要 GBK 往返）。 */
function wd_to_fs($s)
{
    if (!WD_IS_WIN) {
        return $s;
    }
    $t = mb_convert_encoding($s, 'GBK', 'UTF-8');
    return ($t === false || $t === '') ? $s : $t;
}

// ---------- 工具函数 ----------

function wd_json($status, $data)
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function wd_input()
{
    $raw = file_get_contents('php://input');
    $payload = json_decode($raw, true);
    if (!is_array($payload)) {
        $payload = array();
    }
    return $payload;
}

/** 登录态判断 */
function wd_is_logged_in()
{
    return !empty($_SESSION['wd_auth']);
}

/** 未登录直接返回 401 */
function wd_require_auth()
{
    if (!wd_is_logged_in()) {
        wd_json(401, array('error' => '未登录或登录已过期'));
    }
}

/** 清洗文档名：去掉文件系统非法字符与首尾空格/点，阻止目录穿越。 */
function wd_sanitize_name($raw)
{
    if (!is_string($raw)) {
        return '';
    }
    $name = trim($raw);
    $name = str_replace(array('\\', '/', ':', '*', '?', '"', '<', '>', '|'), ' ', $name);
    $name = trim($name, " \t\n\r\0.");
    if ($name === '' || $name === '.' || $name === '..') {
        return '';
    }
    return $name;
}

/** 由文档名得到 docs 下的绝对路径，并校验不越出 docs 目录。富文本内容一律存为 .html。 */
function wd_resolve_file($name)
{
    $docsDir = DOCS_DIR;
    $name = preg_replace('/\.html$/i', '', $name);
    $candidate = $docsDir . DIRECTORY_SEPARATOR . wd_to_fs($name);
    $file = $candidate . '.html';
    $realFile = realpath($file);
    $realDir = realpath($docsDir);
    if ($realDir !== false && $realFile !== false && strpos($realFile, $realDir . DIRECTORY_SEPARATOR) !== 0) {
        return null;
    }
    // 文件尚不存在：校验父目录仍在 docs 内
    if ($realDir === false) {
        return null;
    }
    $parent = realpath(dirname($file));
    if ($parent !== $realDir) {
        return null;
    }
    return $file;
}

/** 从正文提取纯文本摘要：HTML 去标签，统一压缩空白。 */
function wd_preview_text($text)
{
    $t = strip_tags($text);
    $t = html_entity_decode($t, ENT_QUOTES, 'UTF-8');
    $t = preg_replace('/[#>*`~|_-]/', ' ', $t);
    $t = preg_replace('/\s+/', ' ', $t);
    return trim($t);
}

/** 归一化 HTML：解码实体、去掉 <br>/空段落、压缩空白，用于判断正文是否真的变化。 */
function wd_norm_html($s)
{
    if ($s === null) {
        return '';
    }
    $s = html_entity_decode($s, ENT_QUOTES, 'UTF-8');
    $s = preg_replace('/<br\s*\/?>/i', '', $s);
    $s = preg_replace('/<p>\s*<\/p>/i', '', $s);
    $s = preg_replace('/\s+/', '', $s);
    return $s;
}

function wd_list_docs($keyword)
{
    $docs = array();
    $items = scandir(DOCS_DIR);
    if ($items === false) {
        return $docs;
    }
    foreach ($items as $f) {
        if ($f === '.' || $f === '..') {
            continue;
        }
        $full = DOCS_DIR . DIRECTORY_SEPARATOR . $f;
        if (!is_file($full)) {
            continue;
        }
        $ext = strtolower(pathinfo($f, PATHINFO_EXTENSION));
        if ($ext !== 'html') {
            continue;
        }
        $title = wd_to_utf8(substr($f, 0, -(strlen($ext) + 1)));
        $text = wd_to_utf8(file_get_contents($full));
        $preview = wd_preview_text($text);
        $docs[] = array(
            'name'      => $title,
            'updatedAt' => gmdate('c', filemtime($full)),
            'size'      => filesize($full),
            'preview'   => mb_substr($preview, 0, 120, 'UTF-8'),
        );
    }
    usort($docs, function ($a, $b) {
        return strcmp($b['updatedAt'], $a['updatedAt']);
    });
    if ($keyword !== '') {
        $kw = mb_strtolower($keyword, 'UTF-8');
        $docs = array_filter($docs, function ($d) use ($kw) {
            return mb_strtolower($d['name'], 'UTF-8') === $kw
                || mb_strpos(mb_strtolower($d['name'], 'UTF-8'), $kw) !== false
                || mb_strpos(mb_strtolower($d['preview'], 'UTF-8'), $kw) !== false;
        });
        $docs = array_values($docs);
    }
    return $docs;
}

// ---------- 上传：图片 / 附件 ----------

function wd_handle_upload()
{
    if (!isset($_FILES['file'])) {
        wd_json(400, array('error' => '未收到上传文件'));
    }
    $uploadErr = (int)$_FILES['file']['error'];
    if ($uploadErr !== UPLOAD_ERR_OK) {
        if ($uploadErr === UPLOAD_ERR_INI_SIZE || $uploadErr === UPLOAD_ERR_FORM_SIZE) {
            wd_json(400, array('error' => '文件超过服务器上传大小限制，请调大 PHP 的 upload_max_filesize 和 post_max_size'));
        }
        wd_json(400, array('error' => '上传失败，错误码 ' . $uploadErr));
    }

    $maxSize = 1000 * 1024 * 1024; // 10MB
    if ($_FILES['file']['size'] > $maxSize) {
        wd_json(400, array('error' => '文件超过 1000MB 限制'));
    }

    $origBase = basename(isset($_FILES['file']['name']) && $_FILES['file']['name'] !== '' ? (string)$_FILES['file']['name'] : 'file');
    $ext = strtolower(pathinfo($origBase, PATHINFO_EXTENSION));
    // 文件名缺扩展名（如剪贴板粘贴的图片）时，按 MIME 推断
    if ($ext === '') {
        $mimeMap = array(
            'image/png' => 'png', 'image/jpeg' => 'jpg', 'image/gif' => 'gif',
            'image/webp' => 'webp', 'application/pdf' => 'pdf',
            'application/zip' => 'zip', 'application/x-rar-compressed' => 'rar',
            'application/vnd.ms-excel' => 'xls',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' => 'xlsx',
            'text/csv' => 'csv', 'video/mp4' => 'mp4',
        );
        $mime = isset($_FILES['file']['type']) ? strtolower((string)$_FILES['file']['type']) : '';
        if (isset($mimeMap[$mime])) {
            $ext = $mimeMap[$mime];
        }
    }

    $images = array('png', 'jpg', 'jpeg', 'gif', 'webp');
    $attach = array('pdf', 'zip', 'rar', 'xls', 'xlsx', 'csv', 'mp4');

    if (in_array($ext, $images, true)) {
        $sub = 'images';
        $prefix = 'img';
    } elseif (in_array($ext, $attach, true)) {
        $sub = 'attachments';
        $prefix = 'att';
    } else {
        wd_json(400, array('error' => '不支持的文件类型：.' . $ext));
    }

    $dir = DOCS_DIR . DIRECTORY_SEPARATOR . $sub;
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }

    $rand = substr(md5(uniqid('', true) . mt_rand(1000, 9999)), 0, 8);
    $saveName = $prefix . '_' . $rand . '.' . $ext;
    $dest = $dir . DIRECTORY_SEPARATOR . wd_to_fs($saveName);

    if (!move_uploaded_file($_FILES['file']['tmp_name'], $dest)) {
        wd_json(500, array('error' => '保存失败，请检查目录权限'));
    }

    wd_json(200, array(
        'ok'   => true,
        'url'  => '/' . $sub . '/' . $saveName,
        'name' => $origBase,
    ));
}

// ---------- 路由 ----------

$uri  = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$parts = array_values(array_filter(explode('/', $uri)));
// $parts[0] == 'api'
$method = isset($_SERVER['REQUEST_METHOD']) ? $_SERVER['REQUEST_METHOD'] : 'GET';

// POST /api/login  登录
if ($method === 'POST' && isset($parts[1]) && $parts[1] === 'login' && count($parts) === 2) {
    $p = wd_input();
    $u = isset($p['username']) ? (string)$p['username'] : '';
    $pw = isset($p['password']) ? (string)$p['password'] : '';
    if (hash_equals(WD_AUTH_USER, $u) && hash_equals(WD_AUTH_PASS, $pw)) {
        session_regenerate_id(true);
        $_SESSION['wd_auth'] = true;
        wd_json(200, array('ok' => true));
    }
    wd_json(401, array('error' => '账号或密码错误'));
}

// POST /api/logout  退出登录
if ($method === 'POST' && isset($parts[1]) && $parts[1] === 'logout' && count($parts) === 2) {
    $_SESSION = array();
    session_destroy();
    wd_json(200, array('ok' => true));
}

// GET /api/me  查询当前登录态
if ($method === 'GET' && isset($parts[1]) && $parts[1] === 'me' && count($parts) === 2) {
    wd_json(200, array('authed' => wd_is_logged_in()));
}

// 其余接口一律需要登录
wd_require_auth();

// POST /api/upload  上传图片 / 附件（需登录）
if ($method === 'POST' && isset($parts[1]) && $parts[1] === 'upload' && count($parts) === 2) {
    wd_handle_upload();
}

// GET /api/docs
if ($method === 'GET' && isset($parts[1]) && $parts[1] === 'docs' && count($parts) === 2) {
    $kw = isset($_GET['search']) ? trim($_GET['search']) : '';
    wd_json(200, array('docs' => wd_list_docs($kw)));
}

// GET /api/docs/{name}
if ($method === 'GET' && isset($parts[1]) && $parts[1] === 'docs' && count($parts) === 3) {
    $name = urldecode($parts[2]);
    $file = wd_resolve_file(wd_sanitize_name($name));
    if ($file === null || !file_exists($file)) {
        wd_json(404, array('error' => '文档不存在'));
    }
    wd_json(200, array('name' => $name, 'format' => 'html', 'content' => wd_to_utf8(file_get_contents($file))));
}

// POST /api/docs  新建 / 覆盖保存
if ($method === 'POST' && isset($parts[1]) && $parts[1] === 'docs' && count($parts) === 2) {
    $payload = wd_input();
    $name = wd_sanitize_name(isset($payload['name']) ? $payload['name'] : '');
    $name = wd_to_utf8($name);
    if ($name === '') {
        wd_json(400, array('error' => '文档名不能为空且不能含 \\ / : * ? " < > | 等字符'));
    }
    $content = isset($payload['content']) && is_string($payload['content']) ? $payload['content'] : '';
    $file = wd_resolve_file($name);
    if ($file === null) {
        wd_json(400, array('error' => '非法的文档名'));
    }
    $existing = file_exists($file) ? file_get_contents($file) : null;
    // 内容与磁盘等价（归一化后一致）时不写盘，避免刷新修改时间、把文档顶到列表顶部
    if ($existing === null || wd_norm_html($existing) !== wd_norm_html($content)) {
        $len = file_put_contents($file, $content);
        if ($len === false) {
            wd_json(500, array('error' => '写入磁盘失败，请检查 docs 目录权限'));
        }
    }
    wd_json(200, array('ok' => true, 'name' => $name));
}

// DELETE /api/docs/{name}
if ($method === 'DELETE' && isset($parts[1]) && $parts[1] === 'docs' && count($parts) === 3) {
    $name = urldecode($parts[2]);
    $file = wd_resolve_file(wd_sanitize_name($name));
    if ($file === null || !file_exists($file)) {
        wd_json(404, array('error' => '文档不存在'));
    }
    if (!@unlink($file)) {
        wd_json(500, array('error' => '删除失败，请检查 docs 目录权限'));
    }
    wd_json(200, array('ok' => true, 'name' => $name));
}

wd_json(404, array('error' => '接口不存在'));
