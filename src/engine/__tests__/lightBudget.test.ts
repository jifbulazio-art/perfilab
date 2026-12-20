import { describe, expect, it } from 'vitest';
import { lightBudget } from '../leds';
import type { LedStrip } from '../../domain/types';

const strip = (id: string, member: string, len = 1000): LedStrip => ({ id, member, face: '-y', from: 0, to: len, width: 5, color: { kind: 'temp', kelvin: 4000 }, brightness: 0.8, diffuser: false }) as LedStrip;

describe('lightBudget', () => {
  it('cada lámpara recibe luz real aunque haya muchas tiras', () => {
    const lamps = Array.from({ length: 11 }, (_, i) => [`m${i}a`, `m${i}b`]);
    const leds = lamps.flatMap((ks, i) => Array.from({ length: 8 }, (_, j) => strip(`l${i}-${j}`, ks[j % 2], j === 0 ? 1800 : 200)));
    const k = lightBudget(leds, lamps, 24);
    expect(k.size).toBe(24);
    for (let i = 0; i < 11; i++) {
      const mine = [...k.keys()].filter((id) => id.startsWith(`l${i}-`));
      expect(mine.length).toBeGreaterThanOrEqual(2);
      // la tira larga (la principal) siempre ilumina
      expect(k.has(`l${i}-0`)).toBe(true);
    }
    // las elegidas se refuerzan para cubrir las que no iluminan
    expect(k.get('l0-0')!).toBeGreaterThan(1);
  });
  it('pocas tiras: todas iluminan con su intensidad normal', () => {
    const k = lightBudget([strip('a', 'x'), strip('b', 'y')], [['x'], ['y']], 24);
    expect([...k.values()]).toEqual([1, 1]);
  });
});
