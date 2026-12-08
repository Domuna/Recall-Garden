import { describe, expect, it } from 'vitest';
import { DayNightEngine } from '../src/main/day-night-engine';
import { islandRegion, panelBounds, widgetBounds } from '../src/main/windows/geometry';
import { parsePreferences } from '../src/main/preferences';
import { defaultAppearance, islandSizes, parseAppearance } from '../src/shared/appearance';
import { islandHeight, islandWidth, navBounds, sceneModules } from '../src/shared/island';

describe('DayNightEngine', () => {
  it.each([[5, 59, 'night'], [6, 0, 'day'], [17, 59, 'day'], [18, 0, 'night']] as const)(
    'uses the local clock at %i:%i', (hour, minute, theme) => {
      expect(DayNightEngine.resolve(defaultAppearance, new Date(2026, 5, 21, hour, minute))).toBe(theme);
    },
  );

  it('honors fixed day and night independently of the location', () => {
    const time = new Date('2026-12-21T16:00:00Z');
    const location = { mode: 'city', city: 'beijing' } as const;
    expect(DayNightEngine.resolve({ theme: 'day', location }, time)).toBe('day');
    expect(DayNightEngine.resolve({ theme: 'night', location }, time)).toBe('night');
  });

  it('distinguishes cities at the same UTC instant and resolves both polar seasons', () => {
    const time = new Date('2026-06-21T18:00:00Z');
    expect(DayNightEngine.resolve({ theme: 'auto', location: { mode: 'city', city: 'london' } }, time)).toBe('day');
    expect(DayNightEngine.resolve({ theme: 'auto', location: { mode: 'city', city: 'beijing' } }, time)).toBe('night');
    const location = { mode: 'coordinates', latitude: 69.65, longitude: 18.96 } as const;
    expect(DayNightEngine.resolve({ theme: 'auto', location }, new Date('2026-06-21T00:00:00Z'))).toBe('day');
    expect(DayNightEngine.resolve({ theme: 'auto', location }, new Date('2026-12-21T12:00:00Z'))).toBe('night');
  });
});

describe('Phase 01 appearance and geometry', () => {
  it('validates location and scale while preserving old pin and position data', () => {
    const legacy = { alwaysOnTop: true, position: { displayId: 7, bounds: { x: -15, y: 70, width: 460, height: 354 } } };
    expect(parsePreferences(legacy)).toEqual(legacy);
    expect(parsePreferences({ ...legacy, appearance: { ...defaultAppearance, size: 'invalid' } })).toEqual(legacy);
    for (const location of [
      { mode: 'city', city: '__proto__' }, { mode: 'geo' },
      { mode: 'coordinates', latitude: 90.01, longitude: 0 },
      { mode: 'coordinates', latitude: 1, longitude: -181 }, { mode: 'coordinates', latitude: 0, longitude: Infinity },
    ]) expect(parseAppearance({ ...defaultAppearance, location })).toBeUndefined();
    expect(parseAppearance({ ...defaultAppearance, location: { mode: 'coordinates', latitude: 0, longitude: 0 } })?.location)
      .toEqual({ mode: 'coordinates', latitude: 0, longitude: 0 });
  });

  it('keeps foreground pixels and transparent corners aligned at all four application sizes', () => {
    const area = { x: -200, y: 20, width: 1440, height: 900 };
    for (const { scale } of Object.values(islandSizes)) {
      const bounds = widgetBounds(area, { x: 1300, y: 920 }, scale);
      expect(bounds.width).toBe(Math.floor(islandWidth * scale));
      expect(bounds.height).toBe(Math.floor(islandHeight * scale));
      const region = islandRegion(bounds.width, bounds.height);
      const hit = (logicalX: number, logicalY: number) => {
        const x = logicalX * bounds.width / islandWidth;
        const y = logicalY * bounds.height / islandHeight;
        return region.some((r) => r.x <= x && x < r.x + r.width && r.y <= y && y < r.y + r.height);
      };
      expect(hit(1, 1)).toBe(false);
      expect(hit(230, 62)).toBe(false);
      expect(hit(navBounds.x + 4, navBounds.y + 4)).toBe(true);
      for (const { point, label } of sceneModules) {
        expect(hit(...point)).toBe(true);
        expect(hit(label.x + 10, label.y + 8)).toBe(true);
      }
      const panel = panelBounds(bounds, area);
      expect(panel.x + panel.width).toBeLessThanOrEqual(area.x + area.width);
      expect(panel.y + panel.height).toBeLessThanOrEqual(area.y + area.height);
    }
  });

  it('fits the 150% preference to a small work area without stretching the design', () => {
    const bounds = widgetBounds({ x: 0, y: 0, width: 400, height: 300 }, undefined, 1.5);
    expect(bounds).toEqual({ x: 0, y: 0, width: 389, height: 300 });
  });
});
