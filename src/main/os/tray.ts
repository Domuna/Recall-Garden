import { Menu, nativeImage, Tray } from 'electron';
import { join } from 'node:path';
import { islandSizes } from '../../shared/appearance';
import type { IslandSize } from '../../shared/appearance';

function trayIcon() {
  return nativeImage.createFromPath(join(__dirname, 'brand', 'tray.png'));
}

export function createTray(actions: {
  show: () => void; hide: () => void; pin: (flag: boolean) => void; settings: () => void; help: () => void; quit: () => void;
  resize: (size: IslandSize) => void;
}) {
  const tray = new Tray(trayIcon());
  tray.setToolTip('Recall Garden');
  tray.on('click', actions.show);

  return {
    destroy: () => tray.destroy(),
    update(visible: boolean, pinned: boolean, size: IslandSize) {
      tray.setContextMenu(Menu.buildFromTemplate([
        { label: '显示小岛', click: actions.show },
        { label: '隐藏小岛', enabled: visible, click: actions.hide },
        { label: '置顶', type: 'checkbox', checked: pinned, click: (item) => actions.pin(item.checked) },
        { label: '小岛尺寸', submenu: (Object.keys(islandSizes) as IslandSize[]).map((key) => ({
          label: `${islandSizes[key].label} ${islandSizes[key].scale * 100}%`,
          type: 'radio', checked: key === size, click: () => actions.resize(key),
        })) },
        { label: '设置', click: actions.settings },
        { label: '使用引导', click: actions.help },
        { type: 'separator' },
        { label: '退出 Recall Garden', click: actions.quit },
      ]));
    },
  };
}
