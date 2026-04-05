/**
 * 清理 CRA / ESLint 缓存，避免已删除代码仍被旧缓存报错（如 no-undef 幽灵错误）。
 * 由 npm prebuild / prestart 自动执行。
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const targets = [
  path.join(root, 'node_modules', '.cache'),
  path.join(root, '.eslintcache'),
];

for (const p of targets) {
  try {
    if (fs.existsSync(p)) {
      fs.rmSync(p, { recursive: true, force: true });
      console.log('[clear-cache] removed', path.relative(root, p));
    }
  } catch (e) {
    console.warn('[clear-cache] skip', p, e.message);
  }
}
