import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const srcFonts = path.join(root, 'node_modules', 'mathlive', 'fonts');
const srcDistFonts = path.join(root, 'node_modules', 'mathlive', 'dist', 'fonts');
const destFonts = path.join(root, 'public', 'mathlive', 'fonts');

const source = fs.existsSync(srcFonts)
  ? srcFonts
  : fs.existsSync(srcDistFonts)
    ? srcDistFonts
    : null;

if (source) {
  fs.rmSync(destFonts, { recursive: true, force: true });
  fs.mkdirSync(destFonts, { recursive: true });
  fs.cpSync(source, destFonts, { recursive: true });
  console.log(`[copy-mathlive-assets] Copied fonts from ${source} to ${destFonts}`);
} else {
  console.warn('[copy-mathlive-assets] MathLive fonts directory not found yet.');
}
