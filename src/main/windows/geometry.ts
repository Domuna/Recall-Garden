import { islandHeight, islandWidth, windowPixels } from '../../shared/island';
import type { Rect } from '../../shared/island';
import type { PanelEdge } from '../../shared/ipc-contract';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function clampBounds(bounds: Rect, area: Rect): Rect {
  const width = Math.min(bounds.width, area.width);
  const height = Math.min(bounds.height, area.height);
  return {
    x: clamp(bounds.x, area.x, area.x + area.width - width),
    y: clamp(bounds.y, area.y, area.y + area.height - height),
    width,
    height,
  };
}

export function widgetBounds(area: Rect, anchor?: { x: number; y: number }, preferredScale = 1): Rect {
  const scale = Math.min(preferredScale, area.width / islandWidth, area.height / islandHeight);
  const width = Math.max(1, Math.floor(islandWidth * scale));
  const height = Math.max(1, Math.floor(islandHeight * scale));
  return clampBounds({ ...anchor ?? { x: area.x + area.width - width - 24, y: area.y + 24 }, width, height }, area);
}

export const defaultPanelSize = { width: 400, height: 510 };
export const minimumPanelSize = { width: 320, height: 360 };

export function fitPanelBounds(bounds: Rect, area: Rect): Rect {
  return clampBounds({ ...bounds, width: Math.max(minimumPanelSize.width, bounds.width),
    height: Math.max(minimumPanelSize.height, bounds.height) }, area);
}

export function resizePanelBounds(bounds: Rect, area: Rect, edge: PanelEdge, dx: number, dy: number): Rect {
  const before = fitPanelBounds(bounds, area);
  let { x, y, width, height } = before;
  const right = x + width;
  const bottom = y + height;
  const minWidth = Math.min(minimumPanelSize.width, area.width);
  const minHeight = Math.min(minimumPanelSize.height, area.height);
  if (edge.includes('left')) {
    x = clamp(x + dx, area.x, right - minWidth);
    width = right - x;
  } else if (edge.includes('right')) width = clamp(width + dx, minWidth, area.x + area.width - x);
  if (edge.includes('top')) {
    y = clamp(y + dy, area.y, bottom - minHeight);
    height = bottom - y;
  } else if (edge.includes('bottom')) height = clamp(height + dy, minHeight, area.y + area.height - y);
  return { x, y, width, height };
}

export function panelBounds(widget: Rect, area: Rect, preferredSize = defaultPanelSize): Rect {
  const { width, height } = fitPanelBounds({ x: area.x, y: area.y, ...preferredSize }, area);
  const gap = 8;
  const left = widget.x - width - gap;
  const right = widget.x + widget.width + gap;
  const below = widget.y + widget.height + gap;
  let x = left;
  let y = widget.y;
  if (left < area.x) {
    x = right;
    if (right + width > area.x + area.width) {
      x = widget.x;
      y = below;
    }
  }
  return clampBounds({ x, y, width, height }, area);
}

export function islandRegion(width: number, height: number): Rect[] {
  const rows = Array.from({ length: height }, () => [] as [number, number][]);
  for (const tile of windowPixels) {
    const left = Math.floor(tile.x * width / islandWidth);
    const right = Math.ceil((tile.x + tile.width) * width / islandWidth);
    const top = Math.floor(tile.y * height / islandHeight);
    const bottom = Math.ceil((tile.y + tile.height) * height / islandHeight);
    for (let y = top; y < bottom; y++) rows[y]?.push([left, right]);
  }
  const region: Rect[] = [];
  let previous = new Map<string, Rect>();
  for (const [y, intervals] of rows.entries()) {
    intervals.sort(([left], [otherLeft]) => left - otherLeft);
    const merged: [number, number][] = [];
    for (const [left, right] of intervals) {
      const last = merged.at(-1);
      if (last && left <= last[1]) last[1] = Math.max(last[1], right);
      else merged.push([left, right]);
    }
    const current = new Map<string, Rect>();
    for (const [left, right] of merged) {
      const key = `${left},${right}`;
      const existing = previous.get(key);
      const rect = existing ?? { x: left, y, width: right - left, height: 0 };
      rect.height++;
      if (!existing) region.push(rect);
      current.set(key, rect);
    }
    previous = current;
  }
  return region;
}
