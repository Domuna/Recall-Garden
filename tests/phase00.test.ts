import { describe, expect, it } from 'vitest';
import { clampBounds, islandRegion, panelBounds, widgetBounds } from '../src/main/windows/geometry';
import { parsePreferences } from '../src/main/preferences';
import { isPanelRoute } from '../src/shared/ipc-contract';
import { islandHeight, islandWidth, sceneModules } from '../src/shared/island';

describe('native window geometry', () => {
  it('leaves the widget corners and the gap below the navigation outside the region', () => {
    const region = islandRegion(islandWidth, islandHeight);
    const hit = (x: number, y: number) => region.some((r) => x >= r.x && x < r.x + r.width
      && y >= r.y && y < r.y + r.height);
    for (const [x, y] of [[0, 0], [459, 0], [0, 353], [459, 353], [230, 63], [60, 102]] as const) {
      expect(hit(x, y)).toBe(false);
    }
    for (const { label } of sceneModules) expect(hit(label.x + 5, label.y + 6)).toBe(true);
    for (const [x, y] of [[80, 25], [128, 152], [230, 160], [297, 221], [145, 240]] as const) {
      expect(hit(x, y)).toBe(true);
    }
  });

  it('keeps an integer native region inside a compact widget', () => {
    const area = { x: -310, y: -200, width: 225, height: 165 };
    const bounds = widgetBounds(area);
    expect(bounds).toEqual(clampBounds(bounds, area));
    const region = islandRegion(bounds.width, bounds.height);
    expect(region.length).toBeGreaterThan(0);
    for (const rect of region) {
      expect(Object.values(rect).every(Number.isInteger)).toBe(true);
      expect(rect.width).toBeGreaterThan(0);
      expect(rect.height).toBeGreaterThan(0);
      expect(rect).toEqual(clampBounds(rect, { x: 0, y: 0, width: bounds.width, height: bounds.height }));
    }
  });

  it('prefers left, then right or below, and keeps both windows in the work area', () => {
    const area = { x: -1200, y: 30, width: 1200, height: 900 };
    const leftEdge = widgetBounds(area, { x: -1500, y: 790 });
    const rightEdge = widgetBounds(area, { x: 30, y: 0 });
    expect(leftEdge).toEqual({ x: -1200, y: 576, width: 460, height: 354 });
    expect(panelBounds(leftEdge, area).x).toBe(-732);
    expect(panelBounds(rightEdge, area)).toEqual({ x: -868, y: 30, width: 400, height: 510 });
    const narrow = { x: 0, y: 0, width: 700, height: 1000 };
    const widget = widgetBounds(narrow);
    expect(panelBounds(widget, narrow).y).toBe(widget.y + widget.height + 8);
    for (const bounds of [leftEdge, rightEdge]) {
      const panel = panelBounds(bounds, area);
      expect(panel).toEqual(clampBounds(panel, area));
    }
  });
});

describe('IPC routes and saved window settings', () => {
  it('allows only declared panel routes', () => {
    expect(sceneModules.every(({ route }) => isPanelRoute(route))).toBe(true);
    expect(isPanelRoute('settings')).toBe(true);
    for (const value of ['home', '__proto__', 'constructor', 'https://example.com', ['post'], null]) {
      expect(isPanelRoute(value)).toBe(false);
    }
  });

  it('validates persisted values and allows negative multi-monitor coordinates', () => {
    const state = { alwaysOnTop: false, position: { displayId: 12, bounds: { x: -600, y: 40, width: 460, height: 354 } } };
    expect(parsePreferences(state)).toEqual(state);
    expect(parsePreferences({ alwaysOnTop: true })).toEqual({ alwaysOnTop: true });
    expect(parsePreferences({ alwaysOnTop: 'false' })).toBeUndefined();
    expect(parsePreferences({ ...state, position: { ...state.position, bounds: { ...state.position.bounds, height: -1 } } })).toBeUndefined();
  });
});
