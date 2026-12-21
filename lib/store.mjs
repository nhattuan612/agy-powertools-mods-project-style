import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { SUPPORTED_LANGUAGES, getLocale } from './i18n.mjs';

export const PLUGIN_ID = 'agy-powertools-mods-project-style';
export const PLUGIN_VERSION = '1.0.0';
export const MAX_ICON_BYTES = 512 * 1024; // 512 KB

export const COLOR_MODES = ['text', 'bg', 'both'];
export const UNREAD_SHAPES = ['dot', 'pill', 'icon'];
export const UNREAD_EFFECTS = ['none', 'pulse', 'ripple', 'glow', 'blink'];
export const DEFAULT_UNREAD_BADGE = {
  enabled: true,
  shape: 'dot',
  color: '#22c55e',
  size: 10,
  effect: 'ripple',
  label: 'Xong',
  icon: '✓',
};
export const ACTIVE_TEXT_EFFECTS = ['none', 'bold', 'glow', 'shimmer'];
export const ACTIVE_BG_EFFECTS = ['none', 'static', 'aurora', 'borderGlow'];
export const ACTIVE_COLOR_MODES = ['auto', 'custom'];
export const DEFAULT_ACTIVE_STYLE = {
  enabled: true,
  leftBar: true,
  textEffect: 'bold',
  bgEffect: 'aurora',
  colorMode: 'auto',
  color: '#3b82f6',
};

export const PALETTE = [
  { id: 'purple', name: 'Tím dịu', darkFg: '#c4b5fd', lightFg: '#6d28d9', darkBg: 'rgba(167,139,250,0.13)', lightBg: 'rgba(124,58,237,0.10)', accent: '#a78bfa' },
  { id: 'indigo', name: 'Chàm', darkFg: '#a5b4fc', lightFg: '#4338ca', darkBg: 'rgba(129,140,248,0.13)', lightBg: 'rgba(79,70,229,0.10)', accent: '#818cf8' },
  { id: 'blue', name: 'Xanh dương', darkFg: '#93c5fd', lightFg: '#1d4ed8', darkBg: 'rgba(96,165,250,0.13)', lightBg: 'rgba(37,99,235,0.10)', accent: '#60a5fa' },
  { id: 'sky', name: 'Xanh trời', darkFg: '#7dd3fc', lightFg: '#0369a1', darkBg: 'rgba(56,189,248,0.13)', lightBg: 'rgba(2,132,199,0.10)', accent: '#38bdf8' },
  { id: 'teal', name: 'Xanh ngọc', darkFg: '#5eead4', lightFg: '#0f766e', darkBg: 'rgba(45,212,191,0.12)', lightBg: 'rgba(13,148,136,0.10)', accent: '#2dd4bf' },
  { id: 'emerald', name: 'Xanh lá', darkFg: '#6ee7b7', lightFg: '#047857', darkBg: 'rgba(52,211,153,0.12)', lightBg: 'rgba(5,150,105,0.10)', accent: '#34d399' },
  { id: 'lime', name: 'Xanh cốm', darkFg: '#bef264', lightFg: '#4d7c0f', darkBg: 'rgba(163,230,53,0.12)', lightBg: 'rgba(101,163,13,0.10)', accent: '#a3e635' },
  { id: 'amber', name: 'Vàng ấm', darkFg: '#fcd34d', lightFg: '#b45309', darkBg: 'rgba(251,191,36,0.12)', lightBg: 'rgba(217,119,6,0.10)', accent: '#fbbf24' },
  { id: 'orange', name: 'Cam nhẹ', darkFg: '#fdba74', lightFg: '#c2410c', darkBg: 'rgba(251,146,60,0.13)', lightBg: 'rgba(234,88,12,0.10)', accent: '#fb923c' },
  { id: 'rose', name: 'Hồng phấn', darkFg: '#fda4af', lightFg: '#be123c', darkBg: 'rgba(251,113,133,0.13)', lightBg: 'rgba(225,29,72,0.10)', accent: '#fb7185' },
  { id: 'pink', name: 'Hồng tím', darkFg: '#f9a8d4', lightFg: '#be185d', darkBg: 'rgba(244,114,182,0.13)', lightBg: 'rgba(219,39,119,0.10)', accent: '#f472b6' },
  { id: 'slate', name: 'Xám xanh', darkFg: '#cbd5e1', lightFg: '#334155', darkBg: 'rgba(148,163,184,0.14)', lightBg: 'rgba(100,116,139,0.11)', accent: '#94a3b8' },
];

export const DEFAULT_EMOJIS = [
  '🚀', '💻', '🔥', '✨', '📊', '📈', '💰', '🛒',
  '🎨', '🧩', '⚙️', '🛠️', '📱', '🌐', '🤖', '🧠',
  '☕', '🌿', '⭐', '💎', '📌', '🏷️', '🔒', '🎯',
];

const PALETTE_BY_ID = new Map(PALETTE.map(p => [p.id, p]));
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const ALLOWED_MIME = new Map([
  ['image/png', 'png'],
  ['image/jpeg', 'jpg'],
  ['image/webp', 'webp'],
  ['image/svg+xml', 'svg'],
]);

export function defaultDataDir() {
  return join(homedir(), '.gemini', 'antigravity', 'plugin_data', PLUGIN_ID);
}

export function normalizeUnreadBadge(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const enabled = src.enabled !== false;
  const shape = UNREAD_SHAPES.includes(src.shape) ? src.shape : DEFAULT_UNREAD_BADGE.shape;
  const color = typeof src.color === 'string' && HEX_RE.test(src.color.trim())
    ? src.color.trim().toLowerCase()
    : DEFAULT_UNREAD_BADGE.color;
  const rawSize = Number(src.size);
  const size = Number.isFinite(rawSize)
    ? Math.max(6, Math.min(16, Math.round(rawSize)))
    : DEFAULT_UNREAD_BADGE.size;
  const effect = UNREAD_EFFECTS.includes(src.effect) ? src.effect : DEFAULT_UNREAD_BADGE.effect;
  const label = typeof src.label === 'string' && src.label.trim()
    ? src.label.trim().slice(0, 16)
    : DEFAULT_UNREAD_BADGE.label;
  const icon = typeof src.icon === 'string' && src.icon.trim()
    ? src.icon.trim().slice(0, 8)
    : DEFAULT_UNREAD_BADGE.icon;
  return { enabled, shape, color, size, effect, label, icon };
}

export function normalizeActiveStyle(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const enabled = src.enabled !== false;
  const leftBar = src.leftBar !== false;
  const textEffect = ACTIVE_TEXT_EFFECTS.includes(src.textEffect) ? src.textEffect : DEFAULT_ACTIVE_STYLE.textEffect;
  const bgEffect = ACTIVE_BG_EFFECTS.includes(src.bgEffect) ? src.bgEffect : DEFAULT_ACTIVE_STYLE.bgEffect;
  const colorMode = ACTIVE_COLOR_MODES.includes(src.colorMode) ? src.colorMode : DEFAULT_ACTIVE_STYLE.colorMode;
  const color = typeof src.color === 'string' && HEX_RE.test(src.color.trim())
    ? src.color.trim().toLowerCase()
    : DEFAULT_ACTIVE_STYLE.color;
  return { enabled, leftBar, textEffect, bgEffect, colorMode, color };
}

function emptyStyles() {
  return {
    version: 1,
    enabled: true,
    localOnly: false,
    defaultColorMode: 'both',
    unreadBadge: { ...DEFAULT_UNREAD_BADGE },
    activeStyle: { ...DEFAULT_ACTIVE_STYLE },
    projects: {},
    conversations: {},
  };
}

function safeFileSlug(projectId) {
  return createHash('sha256').update(String(projectId)).digest('hex').slice(0, 16);
}

function atomicWriteJson(filePath, data) {
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmpPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  renameSync(tmpPath, filePath);
}

export function hexToRgba(hex, alpha) {
  if (!HEX_RE.test(String(hex || ''))) return '';
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

export function validateIconDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string') {
    throw new Error('Dữ liệu ảnh không hợp lệ.');
  }
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|webp|svg\+xml));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    throw new Error('Chỉ hỗ trợ ảnh định dạng PNG, JPG, WebP hoặc SVG.');
  }
  const mime = match[1];
  const ext = ALLOWED_MIME.get(mime);
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0) {
    throw new Error('File ảnh bị rỗng.');
  }
  if (buffer.length > MAX_ICON_BYTES) {
    throw new Error('Ảnh quá lớn (tối đa 512 KB).');
  }
  // Kiểm tra magic bytes cơ bản cho định dạng ảnh nhị phân
  if (mime === 'image/png') {
    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    if (buffer.length < 8 || !buffer.subarray(0, 8).equals(pngSig)) {
      throw new Error('File không đúng định dạng PNG.');
    }
  } else if (mime === 'image/jpeg') {
    if (buffer.length < 3 || buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[2] !== 0xff) {
      throw new Error('File không đúng định dạng JPG.');
    }
  } else if (mime === 'image/webp') {
    if (buffer.length < 12 || buffer.subarray(0, 4).toString('ascii') !== 'RIFF' || buffer.subarray(8, 12).toString('ascii') !== 'WEBP') {
      throw new Error('File không đúng định dạng WebP.');
    }
  } else if (mime === 'image/svg+xml') {
    const text = buffer.toString('utf8');
    if (!/<svg[\s>]/i.test(text)) {
      throw new Error('File không đúng định dạng SVG.');
    }
    if (/<script\b|<foreignObject\b|javascript:|data:text\/html|\son[a-z]+\s*=/i.test(text)) {
      throw new Error('SVG chứa nội dung không an toàn.');
    }
  }
  return { mime, ext, buffer, dataUrl: `data:${mime};base64,${buffer.toString('base64')}` };
}

export function normalizeEntry(raw = {}) {
  const color = typeof raw.color === 'string' && (raw.color === 'custom' || PALETTE_BY_ID.has(raw.color))
    ? raw.color
    : '';
  const customHex = typeof raw.customHex === 'string' && HEX_RE.test(raw.customHex.trim())
    ? raw.customHex.trim().toLowerCase()
    : '';
  const colorMode = raw.colorMode === 'inherit' || COLOR_MODES.includes(raw.colorMode)
    ? raw.colorMode
    : 'inherit';
  const rawIntensity = Number(raw.bgIntensity);
  const bgIntensity = Number.isFinite(rawIntensity)
    ? Math.max(0, Math.min(30, Math.round(rawIntensity)))
    : 10;
  const iconType = raw.iconType === 'emoji' || raw.iconType === 'image' ? raw.iconType : 'none';
  const iconValue = iconType === 'emoji' ? String(raw.iconValue || '').trim().slice(0, 16) : '';
  const iconDataUrl = iconType === 'image' && typeof raw.iconDataUrl === 'string' ? raw.iconDataUrl : '';
  const iconFile = iconType === 'image' && typeof raw.iconFile === 'string' ? raw.iconFile : '';
  const label = typeof raw.label === 'string' ? raw.label.trim().slice(0, 120) : '';
  return {
    label,
    color: color === 'custom' && !customHex ? '' : color,
    customHex,
    colorMode,
    bgIntensity,
    iconType: (iconType === 'emoji' && !iconValue) || (iconType === 'image' && !iconDataUrl) ? 'none' : iconType,
    iconValue,
    iconDataUrl,
    iconFile,
  };
}

export function isEntryEmpty(entry) {
  return !entry.color && entry.iconType === 'none';
}

export function detectPowertoolsLanguage() {
  try {
    const ptSettings = join(homedir(), '.gemini', 'antigravity', 'plugin_data', 'agy-powertools', 'settings.json');
    if (!existsSync(ptSettings)) return 'en';
    const parsed = JSON.parse(readFileSync(ptSettings, 'utf8'));
    if (typeof parsed?.language === 'string' && SUPPORTED_LANGUAGES.includes(parsed.language)) {
      return parsed.language;
    }
  } catch {
    // Fallback an toàn về tiếng Anh nếu không đọc được cài đặt Powertools
  }
  return 'en';
}

export function createStyleStore(dataDir = defaultDataDir()) {
  const iconsDir = join(dataDir, 'icons');
  const stylesPath = join(dataDir, 'styles.json');
  const runtimePath = join(dataDir, 'runtime.json');

  mkdirSync(iconsDir, { recursive: true });

  function load() {
    if (!existsSync(stylesPath)) return emptyStyles();
    try {
      const parsed = JSON.parse(readFileSync(stylesPath, 'utf8'));
      const result = emptyStyles();
      result.enabled = parsed.enabled !== false;
      result.localOnly = parsed.localOnly === true;
      result.defaultColorMode = COLOR_MODES.includes(parsed.defaultColorMode) ? parsed.defaultColorMode : 'both';
      result.unreadBadge = normalizeUnreadBadge(parsed.unreadBadge);
      result.activeStyle = normalizeActiveStyle(parsed.activeStyle);
      if (parsed.projects && typeof parsed.projects === 'object') {
        for (const [id, raw] of Object.entries(parsed.projects)) {
          if (!id || typeof raw !== 'object' || !raw) continue;
          const entry = normalizeEntry(raw);
          if (!isEntryEmpty(entry)) {
            result.projects[id] = entry;
          }
        }
      }
      if (parsed.conversations && typeof parsed.conversations === 'object') {
        for (const [id, raw] of Object.entries(parsed.conversations)) {
          if (!id || typeof raw !== 'object' || !raw) continue;
          const entry = normalizeEntry(raw);
          if (!isEntryEmpty(entry)) {
            result.conversations[id] = entry;
          }
        }
      }
      return result;
    } catch {
      return emptyStyles();
    }
  }

  let state = load();
  let discoveredProjects = [];

  function save() {
    mkdirSync(dataDir, { recursive: true });
    atomicWriteJson(stylesPath, state);
  }

  function removeIconFile(iconFile) {
    if (!iconFile || /[\\/]/.test(iconFile)) return;
    try {
      const full = join(iconsDir, iconFile);
      if (existsSync(full)) rmSync(full, { force: true });
    } catch {
      // Bỏ qua nếu file đã bị xóa
    }
  }

  function getStyles() {
    return structuredClone(state);
  }

  function getClientConfig() {
    const language = detectPowertoolsLanguage();
    return {
      version: PLUGIN_VERSION,
      language,
      i18n: getLocale(language),
      enabled: state.enabled,
      localOnly: state.localOnly === true,
      defaultColorMode: state.defaultColorMode,
      unreadBadge: normalizeUnreadBadge(state.unreadBadge),
      activeStyle: normalizeActiveStyle(state.activeStyle),
      palette: PALETTE,
      emojis: DEFAULT_EMOJIS,
      projects: structuredClone(state.projects),
      conversations: structuredClone(state.conversations),
    };
  }

  function setGlobalOptions(patch = {}) {
    if (typeof patch.enabled === 'boolean') state.enabled = patch.enabled;
    if (typeof patch.localOnly === 'boolean') state.localOnly = patch.localOnly;
    if (COLOR_MODES.includes(patch.defaultColorMode)) {
      state.defaultColorMode = patch.defaultColorMode;
    }
    if (patch.unreadBadge && typeof patch.unreadBadge === 'object') {
      state.unreadBadge = normalizeUnreadBadge({ ...(state.unreadBadge || DEFAULT_UNREAD_BADGE), ...patch.unreadBadge });
    }
    if (patch.activeStyle && typeof patch.activeStyle === 'object') {
      state.activeStyle = normalizeActiveStyle({ ...(state.activeStyle || DEFAULT_ACTIVE_STYLE), ...patch.activeStyle });
    }
    save();
    return getStyles();
  }

  function saveScopedStyle(bucket, filePrefix, entityId, patch = {}, missingMsg = 'Thiếu mã đối tượng.') {
    const id = String(entityId || '').trim();
    if (!id) throw new Error(missingMsg);
    const map = state[bucket];
    const current = map[id] ? { ...map[id] } : normalizeEntry({});
    const next = { ...current };

    if (typeof patch.label === 'string') next.label = patch.label.trim().slice(0, 120);
    if ('color' in patch) next.color = patch.color || '';
    if ('customHex' in patch) next.customHex = patch.customHex || '';
    if ('colorMode' in patch) next.colorMode = patch.colorMode || 'inherit';
    if ('bgIntensity' in patch) next.bgIntensity = patch.bgIntensity;

    if ('iconType' in patch) {
      if (patch.iconType === 'none') {
        if (current.iconFile) removeIconFile(current.iconFile);
        next.iconType = 'none';
        next.iconValue = '';
        next.iconDataUrl = '';
        next.iconFile = '';
      } else if (patch.iconType === 'emoji') {
        if (current.iconFile) removeIconFile(current.iconFile);
        next.iconType = 'emoji';
        next.iconValue = String(patch.iconValue || '').trim().slice(0, 16);
        next.iconDataUrl = '';
        next.iconFile = '';
      } else if (patch.iconType === 'image' && patch.iconDataUrl) {
        const validated = validateIconDataUrl(patch.iconDataUrl);
        if (current.iconFile) removeIconFile(current.iconFile);
        const filename = `${filePrefix}${safeFileSlug(id)}.${validated.ext}`;
        writeFileSync(join(iconsDir, filename), validated.buffer);
        next.iconType = 'image';
        next.iconValue = '';
        next.iconDataUrl = validated.dataUrl;
        next.iconFile = filename;
      }
    } else if (patch.iconDataUrl) {
      const validated = validateIconDataUrl(patch.iconDataUrl);
      if (current.iconFile) removeIconFile(current.iconFile);
      const filename = `${filePrefix}${safeFileSlug(id)}.${validated.ext}`;
      writeFileSync(join(iconsDir, filename), validated.buffer);
      next.iconType = 'image';
      next.iconValue = '';
      next.iconDataUrl = validated.dataUrl;
      next.iconFile = filename;
    }

    const normalized = normalizeEntry(next);
    if (isEntryEmpty(normalized)) {
      if (current.iconFile) removeIconFile(current.iconFile);
      delete map[id];
    } else {
      map[id] = normalized;
    }
    save();
    return { entry: map[id] || null, styles: getStyles() };
  }

  function saveProjectStyle(projectId, patch = {}) {
    const res = saveScopedStyle('projects', '', projectId, patch, 'Thiếu mã dự án (projectId).');
    return { projectId: String(projectId || '').trim(), ...res };
  }

  function deleteProjectStyle(projectId) {
    const id = String(projectId || '').trim();
    if (!id) throw new Error('Thiếu mã dự án (projectId).');
    const current = state.projects[id];
    if (current?.iconFile) removeIconFile(current.iconFile);
    delete state.projects[id];
    save();
    return { projectId: id, styles: getStyles() };
  }

  function saveConversationStyle(conversationId, patch = {}) {
    const res = saveScopedStyle('conversations', 'conv-', conversationId, patch, 'Thiếu mã cuộc trò chuyện (conversationId).');
    return { conversationId: String(conversationId || '').trim(), ...res };
  }

  function deleteConversationStyle(conversationId) {
    const id = String(conversationId || '').trim();
    if (!id) throw new Error('Thiếu mã cuộc trò chuyện (conversationId).');
    const current = state.conversations[id];
    if (current?.iconFile) removeIconFile(current.iconFile);
    delete state.conversations[id];
    save();
    return { conversationId: id, styles: getStyles() };
  }

  function syncProjects(list) {
    if (!Array.isArray(list)) return discoveredProjects;
    const seen = new Set();
    const cleaned = [];
    for (const item of list) {
      const id = String(item?.id || '').trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      cleaned.push({
        id,
        label: String(item?.label || id).trim().slice(0, 120),
        count: Number.isFinite(Number(item?.count)) ? Number(item.count) : 0,
      });
    }
    discoveredProjects = cleaned;
    return discoveredProjects;
  }

  function getProjects() {
    // Hợp nhất danh sách dự án mới nhất từ Antigravity với các dự án đã lưu style
    const map = new Map();
    for (const p of discoveredProjects) {
      map.set(p.id, { ...p });
    }
    for (const [id, entry] of Object.entries(state.projects)) {
      if (!map.has(id)) {
        map.set(id, { id, label: entry.label || id, count: 0 });
      }
    }
    return [...map.values()];
  }

  function writeRuntime(info) {
    try {
      mkdirSync(dataDir, { recursive: true });
      atomicWriteJson(runtimePath, { ...info, pid: process.pid, updatedAt: new Date().toISOString() });
    } catch {
      // Không chặn sidecar nếu ghi runtime.json thất bại
    }
  }

  return {
    dataDir,
    iconsDir,
    stylesPath,
    getStyles,
    getClientConfig,
    setGlobalOptions,
    saveProjectStyle,
    deleteProjectStyle,
    saveConversationStyle,
    deleteConversationStyle,
    syncProjects,
    getProjects,
    writeRuntime,
  };
}
