import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';

const root = process.cwd();
const manifestPath = path.join(root, 'manifest.xml');

if (!fs.existsSync(manifestPath)) {
  console.error('未找到 manifest.xml，请先在项目文件夹内运行本命令。');
  process.exit(1);
}

const manifestXml = fs.readFileSync(manifestPath, 'utf8');
const idMatch = manifestXml.match(/<Id>([^<]+)<\/Id>/);
if (!idMatch) {
  console.error('manifest.xml 中缺少 <Id>，无法注册插件。');
  process.exit(1);
}
const manifestId = idMatch[1].trim();
const versionMatch = manifestXml.match(/<Version>([^<]+)<\/Version>/);
const manifestVersion = versionMatch ? versionMatch[1].trim() : '1.0.0.0';

const regKey = 'HKCU\\Software\\Microsoft\\Office\\16.0\\WEF\\Developer';
try {
  execFileSync(
    'reg',
    ['add', regKey, '/v', manifestId, '/t', 'REG_SZ', '/d', manifestPath, '/f'],
    { stdio: 'ignore' }
  );
} catch (err) {
  console.error('写入 Word 插件注册表失败：', err instanceof Error ? err.message : err);
  process.exit(1);
}

const templatePath = path.join(
  root,
  'node_modules',
  'office-addin-dev-settings',
  'templates',
  'WordDocumentWithTaskPane.docx'
);
if (!fs.existsSync(templatePath)) {
  console.error('缺少插件测试文档模板。请先在项目文件夹运行 npm.cmd install。');
  process.exit(1);
}

const outDir = path.join(os.tmpdir(), 'engcalc-sideload');
fs.mkdirSync(outDir, { recursive: true });
let docxPath = path.join(outDir, 'engcalc-test.docx');
for (let i = 2; fs.existsSync(docxPath); i++) {
  if (i > 20) {
    docxPath = path.join(outDir, `engcalc-test-${Date.now()}.docx`);
    break;
  }
  docxPath = path.join(outDir, `engcalc-test-${i}.docx`);
}

const zip = new AdmZip(templatePath);
const extEntry = zip.getEntry('word/webextensions/webextension.xml');
if (!extEntry) {
  console.error('插件测试文档模板格式异常。');
  process.exit(1);
}
let extXml = zip.readAsText(extEntry);
extXml = extXml
  .replace(/00000000-0000-0000-0000-000000000000/g, manifestId)
  .replace(/1\.0\.0\.0/g, manifestVersion);
zip.updateFile('word/webextensions/webextension.xml', Buffer.from(extXml, 'utf8'));
zip.writeZip(docxPath);

const candidates = [
  process.env.WINWORD_PATH,
  'C:\\Program Files\\Microsoft Office\\Root\\Office16\\WINWORD.EXE',
  'C:\\Program Files (x86)\\Microsoft Office\\Root\\Office16\\WINWORD.EXE',
  'C:\\Program Files\\Microsoft Office\\Office16\\WINWORD.EXE',
  'C:\\Program Files (x86)\\Microsoft Office\\Office16\\WINWORD.EXE',
].filter(Boolean);

const winword = candidates.find((p) => fs.existsSync(p));
if (!winword) {
  console.error('没有找到 Microsoft Word（WINWORD.EXE）。请确认电脑已安装微软 Office Word，而不是只有 WPS。');
  process.exit(1);
}

const child = spawn(winword, [docxPath], { detached: true, stdio: 'ignore' });
child.unref();

console.log('已把插件注册到 Microsoft Word，并用微软 Word 打开插件测试文档：');
console.log(docxPath);
console.log('Word 打开后，插件侧边栏会先弹出“是否加载插件”确认框，点“同意加载”后进入面板；也可查看“开始”选项卡右侧“工程计算 / 公式计算”按钮。');
console.log('请保持 npm.cmd run dev 窗口运行；结束调试可运行 npm.cmd run stop 移除注册。');
