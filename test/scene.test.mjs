import test from 'node:test';
import assert from 'node:assert/strict';

// The page modules read the language of the document when they load.
globalThis.document ??= { documentElement: { lang: 'en' }, getElementById: () => null, querySelector: () => null };
const { motion } = await import('../docs/js/scene.js');

test('the bow and the stern move as much as each other, in any sea', () => {
  for (const amplitude of [1, 5, 11, 16]) {
    const { heave, pitch, heavePhase, pitchPhase } = motion(amplitude);
    const range = (arm) => {
      const y = Array.from({ length: 100 }, (_, i) => {
        const wave = (phase) => -Math.cos(2 * Math.PI * (i / 100 + phase));
        return heave * wave(heavePhase) + arm * Math.sin((pitch * wave(pitchPhase) * Math.PI) / 180);
      });
      return Math.max(...y) - Math.min(...y);
    };
    assert.ok(Math.abs(range(-150) / range(150) - 1) < 0.02);
    assert.ok(range(150) > range(0), 'the ends move more than the middle');
    assert.ok(pitch <= 7);
  }
});
