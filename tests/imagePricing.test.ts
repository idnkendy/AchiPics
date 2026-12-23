// Unit tests for src/services/ai/imagePricing.ts
// Test cases come from the pricing table in the source (requirements), not from reading the output of the code:
//   Nano Banana 2: 1K/2K/4K = 10/20/30 credits.  Nano Banana 3: 1K/2K/4K/8K = 10/20/40/80 credits.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getNanoBananaCost,
  clampResolutionForVersion,
  needsUpscaleStep,
  NANO_RESOLUTIONS,
} from '../src/services/ai/imagePricing.ts';

// ---- getNanoBananaCost: one test per valid class and per boundary of the price table
test('TC01 NB2 1K costs 10', () => assert.equal(getNanoBananaCost('1K', 'nb2'), 10));
test('TC02 NB2 2K costs 20', () => assert.equal(getNanoBananaCost('2K', 'nb2'), 20));
test('TC03 NB2 4K costs 30', () => assert.equal(getNanoBananaCost('4K', 'nb2'), 30));
test('TC04 NB3 1K costs 10', () => assert.equal(getNanoBananaCost('1K', 'nb3'), 10));
test('TC05 NB3 2K costs 20', () => assert.equal(getNanoBananaCost('2K', 'nb3'), 20));
test('TC06 NB3 4K costs 40', () => assert.equal(getNanoBananaCost('4K', 'nb3'), 40));
test('TC07 NB3 8K costs 80', () => assert.equal(getNanoBananaCost('8K', 'nb3'), 80));
test('TC08 NB2 has no 8K: 8K is charged as 4K (30)', () => assert.equal(getNanoBananaCost('8K', 'nb2'), 30));
// invalid / missing input must fall back to the cheapest valid class, never to 0 or NaN
test('TC09 empty resolution falls back to 1K price', () => assert.equal(getNanoBananaCost('', 'nb3'), 10));
test('TC10 null resolution falls back to 1K price', () => assert.equal(getNanoBananaCost(null, 'nb2'), 10));
test('TC11 unknown text "abc" falls back to 1K price', () => assert.equal(getNanoBananaCost('abc', 'nb3'), 10));
test('TC12 lower-case "4k" is accepted', () => assert.equal(getNanoBananaCost('4k', 'nb3'), 40));
test('TC13 price never decreases when resolution grows (NB3)', () => {
  const order = ['1K', '2K', '4K', '8K'].map((r) => getNanoBananaCost(r, 'nb3'));
  for (let i = 1; i < order.length; i++) assert.ok(order[i] > order[i - 1]);
});

// ---- clampResolutionForVersion
test('TC14 NB2 clamps 8K down to 4K', () => assert.equal(clampResolutionForVersion('8K', 'nb2'), '4K'));
test('TC15 NB3 keeps 8K', () => assert.equal(clampResolutionForVersion('8K', 'nb3'), '8K'));
test('TC16 undefined resolution becomes 1K', () => assert.equal(clampResolutionForVersion(undefined, 'nb3'), '1K'));
test('TC17 text containing "2K" becomes 2K', () => assert.equal(clampResolutionForVersion('Full HD 2K', 'nb2'), '2K'));
test('TC18 NB2 offers exactly 3 resolutions, NB3 exactly 4', () => {
  assert.deepEqual(NANO_RESOLUTIONS.nb2, ['1K', '2K', '4K']);
  assert.deepEqual(NANO_RESOLUTIONS.nb3, ['1K', '2K', '4K', '8K']);
});

// ---- needsUpscaleStep: the rules written in the comment of the source file
test('TC19 1K never needs upscale', () => assert.equal(needsUpscaleStep('1K', 'nb3', 'plenxapi'), false));
test('TC20 NB3 2K via direct provider is generated directly', () => assert.equal(needsUpscaleStep('2K', 'nb3', 'nanopics'), false));
test('TC21 NB3 2K via another provider needs upscale', () => assert.equal(needsUpscaleStep('2K', 'nb3', 'other'), true));
test('TC22 NB2 2K always needs upscale', () => assert.equal(needsUpscaleStep('2K', 'nb2', 'plenxapi'), true));
test('TC23 4K always needs upscale', () => assert.equal(needsUpscaleStep('4K', 'nb3', 'plenxapi'), true));
test('TC24 8K always needs upscale', () => assert.equal(needsUpscaleStep('8K', 'nb3', 'plenxapi'), true));
test('TC25 garbage resolution does not trigger upscale', () => assert.equal(needsUpscaleStep('abc', 'nb3', 'plenxapi'), false));
