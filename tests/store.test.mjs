import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStyleStore, validateIconDataUrl, MAX_ICON_BYTES } from '../lib/store.mjs';

// Ảnh PNG 1x1 pixel hợp lệ
const VALID_PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const VALID_SVG_DATA_URL = 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle cx="8" cy="8" r="6" fill="#a78bfa"/></svg>').toString('base64');

test('lưu và đọc lại màu + emoji cho dự án', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ptmod-ps-test-'));
  try {
    const store = createStyleStore(dir);
    store.saveProjectStyle('proj-1', {
      label: 'BingM-Market',
      color: 'purple',
      colorMode: 'both',
      iconType: 'emoji',
      iconValue: '🛒',
    });

    const reloaded = createStyleStore(dir);
    const styles = reloaded.getStyles();
    assert.equal(styles.enabled, true);
    assert.equal(styles.projects['proj-1'].color, 'purple');
    assert.equal(styles.projects['proj-1'].iconType, 'emoji');
    assert.equal(styles.projects['proj-1'].iconValue, '🛒');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('upload ảnh PNG và SVG hợp lệ, xóa file khi đặt lại dự án', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ptmod-ps-test-'));
  try {
    const store = createStyleStore(dir);
    const res = store.saveProjectStyle('proj-img', {
      label: 'AIVI.Cafe',
      color: 'blue',
      iconType: 'image',
      iconDataUrl: VALID_PNG_DATA_URL,
    });
    assert.equal(res.entry.iconType, 'image');
    assert.ok(res.entry.iconFile.endsWith('.png'));
    const fullIconPath = join(store.iconsDir, res.entry.iconFile);
    assert.equal(existsSync(fullIconPath), true);

    // Đổi sang SVG sẽ xóa PNG cũ
    const res2 = store.saveProjectStyle('proj-img', {
      iconType: 'image',
      iconDataUrl: VALID_SVG_DATA_URL,
    });
    assert.ok(res2.entry.iconFile.endsWith('.svg'));
    assert.equal(existsSync(fullIconPath), false);

    // Đặt lại dự án sẽ xóa SVG
    const svgPath = join(store.iconsDir, res2.entry.iconFile);
    store.deleteProjectStyle('proj-img');
    assert.equal(existsSync(svgPath), false);
    assert.equal(store.getStyles().projects['proj-img'], undefined);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('từ chối dữ liệu ảnh không hợp lệ hoặc quá dung lượng', () => {
  assert.throws(() => validateIconDataUrl('data:text/html;base64,PHNjcmlwdD4='));
  assert.throws(() => validateIconDataUrl('data:image/png;base64,bm90LXBuZw=='));
  const huge = 'data:image/png;base64,' + Buffer.alloc(MAX_ICON_BYTES + 10).toString('base64');
  assert.throws(() => validateIconDataUrl(huge));
  const xssSvg = 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString('base64');
  assert.throws(() => validateIconDataUrl(xssSvg));
  const onClickSvg = 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>').toString('base64');
  assert.throws(() => validateIconDataUrl(onClickSvg));
});

test('đồng bộ danh sách dự án và hợp nhất với dự án đã lưu', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ptmod-ps-test-'));
  try {
    const store = createStyleStore(dir);
    store.saveProjectStyle('saved-only', { label: 'Saved Only', color: 'teal' });
    store.syncProjects([
      { id: 'live-1', label: 'CRM-Tinhhoa', count: 3 },
      { id: 'live-1', label: 'Duplicate', count: 9 },
    ]);
    const list = store.getProjects();
    assert.equal(list.length, 2);
    assert.equal(list[0].label, 'CRM-Tinhhoa');
    assert.equal(list[1].id, 'saved-only');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('lưu, upload PNG và xóa style riêng cho cuộc trò chuyện không đụng tới dự án', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ptmod-ps-test-'));
  try {
    const store = createStyleStore(dir);
    store.saveProjectStyle('proj-1', { label: 'CRM', color: 'purple', iconType: 'emoji', iconValue: '📁' });
    const convRes = store.saveConversationStyle('conv-abc', {
      label: 'Chat quan trọng',
      color: 'amber',
      colorMode: 'both',
      iconType: 'image',
      iconDataUrl: VALID_PNG_DATA_URL,
    });
    assert.equal(convRes.entry.color, 'amber');
    assert.ok(convRes.entry.iconFile.startsWith('conv-'));
    const convIconPath = join(store.iconsDir, convRes.entry.iconFile);
    assert.equal(existsSync(convIconPath), true);

    const reloaded = createStyleStore(dir);
    const styles = reloaded.getStyles();
    assert.equal(styles.projects['proj-1'].color, 'purple');
    assert.equal(styles.conversations['conv-abc'].color, 'amber');

    reloaded.deleteConversationStyle('conv-abc');
    assert.equal(existsSync(convIconPath), false);
    assert.equal(reloaded.getStyles().conversations['conv-abc'], undefined);
    assert.equal(reloaded.getStyles().projects['proj-1'].color, 'purple');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('lưu và giới hạn độ đậm nền gradient (bgIntensity 0..30)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ptmod-ps-test-'));
  try {
    const store = createStyleStore(dir);
    const r1 = store.saveProjectStyle('p-int', { label: 'P', color: 'blue', bgIntensity: 18 });
    assert.equal(r1.entry.bgIntensity, 18);
    const r2 = store.saveProjectStyle('p-int', { bgIntensity: 99 });
    assert.equal(r2.entry.bgIntensity, 30);
    const r3 = store.saveProjectStyle('p-int', { bgIntensity: -5 });
    assert.equal(r3.entry.bgIntensity, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('lưu và chuẩn hóa cấu hình unreadBadge (shape, effect, color, size)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ptmod-ps-test-'));
  try {
    const store = createStyleStore(dir);
    assert.equal(store.getStyles().unreadBadge.enabled, true);
    assert.equal(store.getStyles().unreadBadge.effect, 'ripple');

    store.setGlobalOptions({
      unreadBadge: {
        shape: 'pill',
        color: '#F59E0B',
        size: 99,
        effect: 'glow',
        label: 'Mới xong',
      },
    });
    const reloaded = createStyleStore(dir);
    const ub = reloaded.getStyles().unreadBadge;
    assert.equal(ub.shape, 'pill');
    assert.equal(ub.color, '#f59e0b');
    assert.equal(ub.size, 16);
    assert.equal(ub.effect, 'glow');
    assert.equal(ub.label, 'Mới xong');
    assert.equal(ub.enabled, true);

    reloaded.setGlobalOptions({ unreadBadge: { effect: 'invalid', size: 1 } });
    assert.equal(reloaded.getStyles().unreadBadge.effect, 'ripple');
    assert.equal(reloaded.getStyles().unreadBadge.size, 6);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('lưu và chuẩn hóa cấu hình activeStyle (mặc định bật)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ptmod-ps-test-'));
  try {
    const store = createStyleStore(dir);
    assert.equal(store.getStyles().activeStyle.enabled, true);
    assert.equal(store.getStyles().activeStyle.leftBar, true);
    assert.equal(store.getStyles().activeStyle.textEffect, 'bold');
    assert.equal(store.getStyles().activeStyle.bgEffect, 'aurora');

    store.setGlobalOptions({
      activeStyle: {
        leftBar: false,
        textEffect: 'shimmer',
        bgEffect: 'borderGlow',
        colorMode: 'custom',
        color: '#A855F7',
      },
    });
    const reloaded = createStyleStore(dir);
    const as = reloaded.getStyles().activeStyle;
    assert.equal(as.enabled, true);
    assert.equal(as.leftBar, false);
    assert.equal(as.textEffect, 'shimmer');
    assert.equal(as.bgEffect, 'borderGlow');
    assert.equal(as.colorMode, 'custom');
    assert.equal(as.color, '#a855f7');

    reloaded.setGlobalOptions({ activeStyle: { textEffect: 'invalid', bgEffect: 'bad' } });
    assert.equal(reloaded.getStyles().activeStyle.textEffect, 'bold');
    assert.equal(reloaded.getStyles().activeStyle.bgEffect, 'aurora');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('lưu và đọc lại cờ localOnly (mặc định tắt)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ptmod-ps-test-'));
  try {
    const store = createStyleStore(dir);
    assert.equal(store.getStyles().localOnly, false);
    assert.equal(store.getClientConfig().localOnly, false);

    store.setGlobalOptions({ localOnly: true });
    const reloaded = createStyleStore(dir);
    assert.equal(reloaded.getStyles().localOnly, true);
    assert.equal(reloaded.getClientConfig().localOnly, true);

    reloaded.setGlobalOptions({ localOnly: false });
    assert.equal(reloaded.getStyles().localOnly, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
