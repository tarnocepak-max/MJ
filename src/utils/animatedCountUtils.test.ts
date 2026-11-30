import test from 'node:test';
import assert from 'node:assert/strict';
import {
  easeOutCubic,
  formatAnimatedCountValue,
  interpolateCount,
  parseNumericCount
} from './animatedCountUtils';

test('parseNumericCount handles numbers, formatted strings, and nullish values', () => {
  assert.equal(parseNumericCount(42), 42);
  assert.equal(parseNumericCount('1,234.5'), 1234.5);
  assert.equal(parseNumericCount('  89  '), 89);
  assert.equal(parseNumericCount(null), null);
  assert.equal(parseNumericCount(undefined), null);
  assert.equal(parseNumericCount(''), null);
  assert.equal(parseNumericCount('abc'), null);
  assert.equal(parseNumericCount(NaN), null);
});

test('easeOutCubic is bounded and monotonic across [0, 1]', () => {
  assert.equal(easeOutCubic(-0.5), 0);
  assert.equal(easeOutCubic(0), 0);
  assert.equal(easeOutCubic(1), 1);
  assert.equal(easeOutCubic(1.5), 1);

  const p25 = easeOutCubic(0.25);
  const p50 = easeOutCubic(0.5);
  const p75 = easeOutCubic(0.75);
  assert.ok(p25 > 0.25 && p25 < p50);
  assert.ok(p50 < p75 && p75 < 1);
});

test('interpolateCount transitions smoothly both up and down without resetting to zero', () => {
  assert.equal(interpolateCount(10, 50, 0), 10);
  assert.equal(interpolateCount(10, 50, 1), 50);
  const midUp = interpolateCount(10, 50, 0.5);
  assert.ok(midUp > 10 && midUp < 50);

  assert.equal(interpolateCount(80, 30, 0), 80);
  assert.equal(interpolateCount(80, 30, 1), 30);
  const midDown = interpolateCount(80, 30, 0.5);
  assert.ok(midDown < 80 && midDown > 30);
});

test('formatAnimatedCountValue supports decimals, prefix, suffix, and padStartZero', () => {
  assert.equal(formatAnimatedCountValue(7, { padStartZero: 2 }), '07');
  assert.equal(formatAnimatedCountValue(15, { padStartZero: 2 }), '15');
  assert.equal(
    formatAnimatedCountValue(94.6, { decimals: 1, locale: 'en-US', suffix: '%' }),
    '94.6%'
  );
  assert.equal(
    formatAnimatedCountValue(1250, { locale: 'en-US', prefix: 'Rp ' }),
    'Rp 1,250'
  );
  assert.equal(formatAnimatedCountValue(-0.0001, { decimals: 1, locale: 'en-US' }), '0.0');
});
