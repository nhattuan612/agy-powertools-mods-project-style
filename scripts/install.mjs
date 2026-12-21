import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PLUGIN_ID = 'agy-powertools-mods-project-style';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PLUGINS_DIR = join(homedir(), '.gemini', 'config', 'plugins');
const TARGET_DIR = join(PLUGINS_DIR, PLUGIN_ID);
const CONFIG_PATH = join(homedir(), '.gemini', 'config', 'config.json');

const isUninstall = process.argv.includes('--uninstall');

const COPY_ITEMS = ['plugin.json', 'package.json', 'lib', 'sidecars', 'README.md', 'LICENSE', 'install.sh', 'uninstall.sh', 'install.ps1', 'uninstall.ps1'];

function readConfig() {
  if (!existsSync(CONFIG_PATH)) return {};
  return JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));
}

function writeConfig(cfg) {
  mkdirSync(dirname(CONFIG_PATH), { recursive: true });
  writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
}

if (isUninstall) {
  if (existsSync(TARGET_DIR)) {
    rmSync(TARGET_DIR, { recursive: true, force: true });
  }
  const cfg = readConfig();
  if (cfg.plugins && typeof cfg.plugins === 'object' && PLUGIN_ID in cfg.plugins) {
    delete cfg.plugins[PLUGIN_ID];
  }
  if (cfg.sidecars && typeof cfg.sidecars === 'object') {
    for (const key of Object.keys(cfg.sidecars)) {
      if (key.startsWith(`${PLUGIN_ID}/`)) delete cfg.sidecars[key];
    }
  }
  writeConfig(cfg);
  console.log(`Đã gỡ cài đặt ${PLUGIN_ID}. (Dữ liệu màu & icon vẫn được giữ ở ~/.gemini/antigravity/plugin_data/${PLUGIN_ID})`);
  process.exit(0);
}

mkdirSync(TARGET_DIR, { recursive: true });
for (const item of COPY_ITEMS) {
  const src = join(ROOT, item);
  if (!existsSync(src)) continue;
  const dest = join(TARGET_DIR, item);
  rmSync(dest, { recursive: true, force: true });
  cpSync(src, dest, { recursive: true });
}

const cfg = readConfig();
if (!cfg.plugins || typeof cfg.plugins !== 'object') cfg.plugins = {};
cfg.plugins[PLUGIN_ID] = { ...(cfg.plugins[PLUGIN_ID] || {}), enabled: true };
writeConfig(cfg);

console.log(`Đã cài đặt ${PLUGIN_ID} vào ${TARGET_DIR}`);
console.log('Đã bật plugin trong ~/.gemini/config/config.json (không sửa bất kỳ file nào của agy-powertools).');
console.log('Vui lòng tải lại cửa sổ Antigravity (Cmd+Shift+P -> Developer: Reload Window) để kích hoạt sidecar.');
