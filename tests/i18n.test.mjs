import test from 'node:test';
import assert from 'node:assert/strict';
import { SUPPORTED_LANGUAGES, LOCALES, getLocale } from '../lib/i18n.mjs';

test('hỗ trợ đầy đủ 13 ngôn ngữ của Agy Powertools với 100% key parity', () => {
  assert.equal(SUPPORTED_LANGUAGES.length, 13);
  const enKeys = Object.keys(LOCALES.en).sort();
  assert.ok(enKeys.length >= 90);

  for (const lang of SUPPORTED_LANGUAGES) {
    const pack = LOCALES[lang];
    assert.ok(pack, `Thiếu gói ngôn ngữ: ${lang}`);
    const keys = Object.keys(pack).sort();
    assert.deepEqual(keys, enKeys, `Lệch key ở ngôn ngữ: ${lang}`);
    for (const k of enKeys) {
      assert.equal(typeof pack[k], 'string', `Giá trị không phải string: ${lang}.${k}`);
      assert.ok(pack[k].trim().length > 0, `Chuỗi rỗng: ${lang}.${k}`);
    }
  }
});

test('getLocale fallback về tiếng Anh khi gặp mã ngôn ngữ không hỗ trợ', () => {
  assert.equal(getLocale('unknown-lang').unreadSectionTitle, LOCALES.en.unreadSectionTitle);
  assert.equal(getLocale('vi').unreadSectionTitle, LOCALES.vi.unreadSectionTitle);
  assert.equal(getLocale('zh-CN').unreadSectionTitle, LOCALES['zh-CN'].unreadSectionTitle);
});
