// Unit tests for src/services/ai/promptSanitizer.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizePromptText } from '../src/services/ai/promptSanitizer.ts';

test('TC26 empty string returns empty string', () => assert.equal(sanitizePromptText(''), ''));
test('TC27 non-string input returns empty string', () => assert.equal(sanitizePromptText(undefined as unknown as string), ''));
test('TC28 ordinary prompt is unchanged', () => {
  const p = 'Modern villa at sunset, minimalist style';
  assert.equal(sanitizePromptText(p), p);
});
test('TC29 Vietnamese "chữ vạn" is replaced', () => {
  const out = sanitizePromptText('Biệt thự có họa tiết chữ vạn');
  assert.ok(!/chữ\s*vạn/i.test(out));
  assert.ok(out.includes('họa tiết kỷ hà'));
});
test('TC30 English "swastika" is replaced, case-insensitive', () => {
  const out = sanitizePromptText('A gate with SWASTIKA pattern');
  assert.ok(!/swastika/i.test(out));
});
test('TC31 CJK symbol 卍 is replaced', () => assert.ok(!sanitizePromptText('cổng 卍').includes('卍')));
test('TC32 extra spaces are collapsed and the text is trimmed', () => assert.equal(sanitizePromptText('   a     b   '), 'a b'));
test('TC33 a word that only contains "wan" is not touched', () => assert.equal(sanitizePromptText('Taiwan villa'), 'Taiwan villa'));
test('TC34 the result is idempotent', () => {
  const once = sanitizePromptText('chữ thọ và manji');
  assert.equal(sanitizePromptText(once), once);
});
