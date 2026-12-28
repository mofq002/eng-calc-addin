import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const manifestPath = path.join(process.cwd(), 'manifest.xml');
let manifestId = '8c4e9b21-7a3f-4d6e-91c2-5b0f3e8a1d47';
try {
  const match = fs.readFileSync(manifestPath, 'utf8').match(/<Id>([^<]+)<\/Id>/);
  if (match) manifestId = match[1].trim();
} catch {
  // 使用默认 Id
}

const regKey = 'HKCU\\Software\\Microsoft\\Office\\16.0\\WEF\\Developer';
try {
  execFileSync('reg', ['delete', regKey, '/v', manifestId, '/f'], { stdio: 'ignore' });
  console.log('已从 Microsoft Word 移除本插件的调试注册（重启 Word 后生效）。');
} catch {
  console.log('Word 里没有找到本插件的注册项，可能已经移除。');
}
