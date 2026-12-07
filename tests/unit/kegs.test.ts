import { describe, it, expect } from 'vitest';
import {
  pourFromKeg,
  getKegLevelPct,
  isKegLow,
  findActiveKegForBeer,
  type Keg,
} from '../../src/lib/kegs';

const makeKeg = (overrides: Partial<Keg> = {}): Keg => ({
  id: 1,
  tapNumber: 1,
  beerName: 'IPA Honey',
  style: 'IPA',
  capacityMl: 50000,
  remainingMl: 50000,
  wasteMl: 0,
  status: 'active',
  ...overrides,
});

describe('kegs pure helpers', () => {
  it('pourFromKeg deducts ml and foam percentage accurately', () => {
    const keg = makeKeg({ remainingMl: 10000, wasteMl: 100 });
    const updated = pourFromKeg(keg, 500, 10); // 500ml + 50ml foam = 550ml

    expect(updated.remainingMl).toBe(9450);
    expect(updated.wasteMl).toBe(150);
    expect(updated.status).toBe('active');
    expect(updated.updatedAt).toBeDefined();
  });

  it('pourFromKeg marks keg empty when remainingMl reaches 0', () => {
    const keg = makeKeg({ remainingMl: 400 });
    const updated = pourFromKeg(keg, 500, 0);

    expect(updated.remainingMl).toBe(0);
    expect(updated.status).toBe('empty');
    expect(updated.emptiedAt).toBeDefined();
  });

  it('getKegLevelPct returns clamped percentage 0-100', () => {
    expect(getKegLevelPct(makeKeg({ capacityMl: 50000, remainingMl: 25000 }))).toBe(50);
    expect(getKegLevelPct(makeKeg({ capacityMl: 50000, remainingMl: 0 }))).toBe(0);
    expect(getKegLevelPct(makeKeg({ capacityMl: 0, remainingMl: 100 }))).toBe(0);
    expect(getKegLevelPct(makeKeg({ capacityMl: 50000, remainingMl: 60000 }))).toBe(100);
  });

  it('isKegLow detects active kegs at or below threshold', () => {
    const lowKeg = makeKeg({ capacityMl: 50000, remainingMl: 10000 }); // 20%
    const okKeg = makeKeg({ capacityMl: 50000, remainingMl: 15000 }); // 30%
    const reserveKeg = makeKeg({
      status: 'reserve',
      capacityMl: 50000,
      remainingMl: 5000,
    });

    expect(isKegLow(lowKeg)).toBe(true);
    expect(isKegLow(okKeg)).toBe(false);
    expect(isKegLow(okKeg, 35)).toBe(true);
    expect(isKegLow(reserveKeg)).toBe(false);
  });

  it('findActiveKegForBeer finds matching active keg case-insensitively', () => {
    const kegs: Keg[] = [
      makeKeg({ id: 1, tapNumber: 1, beerName: 'Golden Ale', status: 'empty', remainingMl: 0 }),
      makeKeg({ id: 2, tapNumber: 2, beerName: 'IPA Honey', status: 'active', remainingMl: 20000 }),
      makeKeg({ id: 3, tapNumber: 3, beerName: 'Stout', status: 'reserve', remainingMl: 50000 }),
    ];

    expect(findActiveKegForBeer(kegs, ' ipa honey ')?.id).toBe(2);
    expect(findActiveKegForBeer(kegs, 'Golden Ale')).toBeUndefined();
    expect(findActiveKegForBeer(kegs, 'Stout')).toBeUndefined();
    expect(findActiveKegForBeer(kegs, '')).toBeUndefined();
  });
});
