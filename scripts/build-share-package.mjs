import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync, spawnSync } from 'node:child_process';

const root = process.cwd();
const args = process.argv.slice(2);

function argValue(name) {
  const prefix = `${name}=`;
  const eq = args.find((a) => a.startsWith(prefix));
  if (eq) return eq.slice(prefix.length);
  const idx = args.indexOf(name);
  if (idx >= 0 && idx + 1 < args.length) return args[idx + 1];
  return '';
}

function siteUrlFromGitRemote() {
  try {
    const remote = execFileSync('git', ['remote', 'get-url', 'origin'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    const m = remote.match(/github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?$/i);
    if (!m) return '';
    const owner = m[1];
    const repo = m[2];
    if (repo.toLowerCase() === `${owner}.github.io`.toLowerCase()) {
      return `https://${owner}.github.io/`;
    }
    return `https://${owner}.github.io/${repo}/`;
  } catch {
    return '';
  }
}

let rawSiteUrl = argValue('--site-url') || process.env.SITE_URL || siteUrlFromGitRemote();
if (!rawSiteUrl) {
  console.error('缺少线上地址。请传入 --site-url，例如：');
  console.error('  npm.cmd run release:pages -- --site-url=https://你的用户名.github.io/仓库名/');
  process.exit(1);
}

let url;
try {
  url = new URL(rawSiteUrl);
} catch {
  console.error(`线上地址格式不正确：${rawSiteUrl}`);
  process.exit(1);
}
if (url.protocol !== 'https:') {
  console.error('线上地址必须使用 https://（Word 加载项要求 HTTPS）。');
  process.exit(1);
}
url.hash = '';
url.search = '';
let pathname = url.pathname || '/';
if (!pathname.endsWith('/')) pathname += '/';
const basePath = pathname;
const siteBase = `${url.origin}${pathname}`;
const siteNoTrailing = siteBase.replace(/\/$/, '');

console.log(`[release] 线上站点：${siteBase}`);
console.log(`[release] Vite base：${basePath}`);

const build =
  process.platform === 'win32'
    ? spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'npm run build'], {
        cwd: root,
        stdio: 'inherit',
        env: { ...process.env, VITE_BASE_PATH: basePath },
      })
    : spawnSync('npm', ['run', 'build'], {
        cwd: root,
        stdio: 'inherit',
        env: { ...process.env, VITE_BASE_PATH: basePath },
      });
if (build.status !== 0) {
  console.error('[release] 构建失败。');
  process.exit(build.status ?? 1);
}

const distDir = path.join(root, 'dist');
const downloadDir = path.join(distDir, 'download');
fs.mkdirSync(downloadDir, { recursive: true });

// 1) 生成线上 manifest.xml（替换 localhost 地址）
const manifestSourcePath = path.join(root, 'manifest.xml');
const manifestSource = fs.readFileSync(manifestSourcePath, 'utf8');
let manifest = manifestSource.split('https://localhost:3000').join(siteNoTrailing);
if (manifest.includes('localhost:3000')) {
  console.error('[release] manifest 中仍有 localhost:3000 地址，请检查模板。');
  process.exit(1);
}
if (!manifest.includes(`${siteNoTrailing}/`)) {
  console.error('[release] manifest 中未发现线上站点地址，请检查 manifest.xml。');
  process.exit(1);
}
fs.writeFileSync(path.join(distDir, 'manifest.xml'), manifest, 'utf8');
fs.writeFileSync(path.join(downloadDir, 'manifest.xml'), manifest, 'utf8');

// 2) 生成安装说明
const today = new Date().toISOString().slice(0, 10);
const guideText = `工程计算书公式助手 - Word 插件安装说明
========================================
插件页面地址：${siteBase}
生成日期：${today}

一、安装前准备
1. 必须使用微软 Word（Windows 版 Microsoft 365 / Word 2021 / Word 2019），不能用 WPS。
2. 电脑需要能访问联网地址：${siteBase}
3. 把本安装包解压到任意文件夹，保留里面的 manifest.xml 文件（不要修改文件名）。

二、在 Word 中加载插件（每台电脑只需一次）
1. 打开 Microsoft Word，新建或打开任意文档。
2. 在顶部“开始”选项卡中找到“加载项”（或“我的加载项”/“获取加载项”）。
3. 打开“我的加载项”，点击“上传我的加载项”（Upload My Add-in）。
4. 选择解压出来的 manifest.xml，点击上传。
5. 回到 Word，“开始”选项卡会出现“工程计算”分组，点击“公式计算”，右侧会打开插件面板。

三、验证安装
在“公式输入”里输入 1+2，点击“= 计算”，结果显示 3.00 即安装成功。

四、常见问题
1. 找不到“上传我的加载项”：不同版本入口可能略有差异，也可以在“插入 → 获取加载项 → 我的加载项”里找；公司统一安装可请 Microsoft 365 管理员在管理中心集中部署 manifest.xml。
2. 打开插件是空白/报错：先检查浏览器能否打开 ${siteBase}，并确认用的是微软 Word 而不是 WPS。
3. 发给同事：把本压缩包发给对方即可；对方也需要能联网访问插件页面，并按上面步骤上传 manifest.xml。
4. 换电脑：在新电脑的 Word 里重新上传一次 manifest.xml 即可，计算书里的数据仍保存在 Word 文档内部。

五、数据与隐私
变量、结论、正文模板、常用公式等数据保存在当前 Word 文档内部；插件页面只提供静态网页文件，不会上传你的计算书内容。
`;

const guideWithBom = Buffer.from(`\uFEFF${guideText}`, 'utf8');
fs.writeFileSync(path.join(downloadDir, '安装说明.txt'), guideWithBom);
fs.writeFileSync(path.join(downloadDir, 'README.txt'), guideWithBom);

// 3) 生成下载页
const escapeHtml = (text) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const downloadHtml = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>工程计算书公式助手 - 下载安装</title>
  <style>
    body{margin:0;background:#f3f6fb;color:#1f2d3d;font-family:"Microsoft YaHei","PingFang SC",sans-serif;line-height:1.7;}
    .wrap{max-width:760px;margin:0 auto;padding:28px 18px 48px;}
    .card{background:#fff;border:1px solid #d9e3f0;border-radius:12px;padding:22px 24px;margin-bottom:16px;box-shadow:0 6px 20px rgba(30,60,110,.06);}
    h1{margin:0 0 8px;font-size:22px;color:#173a6b;}
    h2{font-size:16px;margin:18px 0 8px;color:#173a6b;}
    .muted{color:#66788f;font-size:13px;}
    .btn{display:inline-block;background:#1e5aba;color:#fff;text-decoration:none;font-weight:700;padding:11px 20px;border-radius:8px;margin:8px 8px 8px 0;}
    .btn.secondary{background:#fff;color:#1e5aba;border:1px solid #1e5aba;}
    code{background:#eef3fb;border-radius:4px;padding:1px 5px;font-size:12px;}
    ol{padding-left:22px;} li{margin:5px 0;}
    .tip{background:#eef7ef;border:1px solid #c7e3cc;color:#255e33;border-radius:8px;padding:10px 12px;font-size:13px;}
    .warn{background:#fff7e8;border:1px solid #f0d3a2;color:#7a5200;border-radius:8px;padding:10px 12px;font-size:13px;}
    a{color:#1e5aba;}
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <h1>工程计算书公式助手（Word 插件）</h1>
      <div class="muted">类 MathType 公式输入 · 一键计算 · 变量联动 · 常用工程公式 · Word 原生公式</div>
      <p>
        <a class="btn" href="engcalc-addin-share.zip" download>下载安装包（zip）</a>
        <a class="btn secondary" href="manifest.xml" download>单独下载 manifest.xml</a>
        <a class="btn secondary" href="${escapeHtml(siteBase)}">打开网页预览</a>
      </p>
      <div class="tip">安装包内包含 <code>manifest.xml</code> 和 <code>安装说明.txt</code>，解压后按说明在 Word 里上传一次即可。</div>
    </div>

    <div class="card">
      <h2>安装步骤</h2>
      <ol>
        <li>下载并解压上面的安装包，得到 <code>manifest.xml</code> 和 <code>安装说明.txt</code>。</li>
        <li>打开 <b>Microsoft Word</b>（必须是微软 Word，不能用 WPS）。</li>
        <li>在顶部“开始”选项卡中打开“加载项” → “我的加载项” → “上传我的加载项”（Upload My Add-in）。</li>
        <li>选择解压出来的 <code>manifest.xml</code> 上传。</li>
        <li>回到 Word，“开始”选项卡会出现“工程计算 → 公式计算”，点击即可打开右侧面板。</li>
      </ol>
      <div class="warn">插件页面由 GitHub Pages 提供，电脑需要能访问 <a href="${escapeHtml(siteBase)}">${escapeHtml(siteBase)}</a>。变量和结论数据保存在你打开的 Word 文档内部，不会上传计算书内容。</div>
    </div>

    <div class="card">
      <h2>常见问题</h2>
      <p><b>找不到“上传我的加载项”？</b> 部分版本在“插入 → 获取加载项 → 我的加载项”里；公司统一安装可请 Microsoft 365 管理员在管理中心集中部署 <code>manifest.xml</code>。</p>
      <p><b>插件面板空白？</b> 先确认浏览器能直接打开 <a href="${escapeHtml(siteBase)}">${escapeHtml(siteBase)}</a>；如不能，检查网络或代理。</p>
      <p><b>能发给别人吗？</b> 可以，把本页面链接或 zip 安装包发给同事，对方同样需要微软 Word 并联网加载插件页面。</p>
    </div>
  </div>
</body>
</html>
`;
fs.writeFileSync(path.join(downloadDir, 'index.html'), downloadHtml, 'utf8');

// 4) 纯 Node 生成 zip：manifest.xml + 安装说明.txt
function buildCrcTable() {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
}
const CRC_TABLE = buildCrcTable();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function createZip(entries) {
  const now = new Date();
  const dosTime = ((now.getHours() & 0x1f) << 11) | ((now.getMinutes() & 0x3f) << 5) | ((now.getSeconds() >> 1) & 0x1f);
  const dosDate = (((now.getFullYear() - 1980) & 0x7f) << 9) | (((now.getMonth() + 1) & 0x0f) << 5) | (now.getDate() & 0x1f);
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const dataBuf = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data, 'utf8');
    const compressed = zlib.deflateRawSync(dataBuf);
    const crc = crc32(dataBuf);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(dataBuf.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, nameBuf, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(dataBuf.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBuf);

    offset += 30 + nameBuf.length + compressed.length;
  }

  const centralSize = centralParts.reduce((sum, b) => sum + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

const zipFileName = 'engcalc-addin-share.zip';
const zipBuffer = createZip([
  { name: 'manifest.xml', data: Buffer.from(manifest, 'utf8') },
  { name: '安装说明.txt', data: guideWithBom },
]);
fs.writeFileSync(path.join(downloadDir, zipFileName), zipBuffer);

console.log('');
console.log('[release] 发布完成：');
console.log(`  站点首页：${siteBase}`);
console.log(`  下载安装页：${siteBase}download/`);
console.log(`  安装包文件：${path.join(downloadDir, zipFileName)}`);
console.log(`  线上清单：${path.join(distDir, 'manifest.xml')}`);
console.log('');
console.log('把“下载安装页”链接发给同事即可下载安装；首次部署请确认 GitHub Pages 已启用。');
