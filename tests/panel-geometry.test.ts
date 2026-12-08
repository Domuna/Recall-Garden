import { describe, expect, it } from 'vitest';
import { fitPanelBounds, panelBounds, resizePanelBounds } from '../src/main/windows/geometry';

describe('panel placement in Windows work-area DIPs', () => {
  const work = { x: -1200, y: -30, width: 1200, height: 790 };
  const bounds = { x: -950, y: 70, width: 400, height: 510 };

  it('fits a free panel after a smaller work area replaces its saved display', () => {
    const primary = { x: 0, y: 0, width: 360, height: 440 };
    expect(fitPanelBounds(bounds, primary)).toEqual(primary);
  });

  it('keeps independent dimensions when docking by the widget', () => {
    expect(panelBounds({ x: -500, y: 100, width: 345, height: 265 }, work, { width: 470, height: 410 }))
      .toEqual({ x: -978, y: 100, width: 470, height: 410 });
  });

  it('holds the opposite corner and constrains a resize from negative monitor coordinates', () => {
    expect(resizePanelBounds(bounds, work, 'top-left', 900, 700))
      .toEqual({ x: -870, y: 220, width: 320, height: 360 });
    expect(resizePanelBounds(bounds, work, 'bottom-right', 2000, 2000))
      .toEqual({ x: -950, y: 70, width: 950, height: 690 });
  });
});
