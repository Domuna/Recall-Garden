# ADR 0001 · Phase 00 Windows 窗口裁剪

## 决策

以 Electron `BrowserWindow.setShape` 作为首选。绘制和裁剪使用同一套 SVG 逻辑坐标。主进程按窗口实际 DIP 尺寸换算轮廓，把每个 DIP 行上的可见跨度合并为原生矩形区域。外侧取整保留分数边缘，行合并可能在轮廓旁包含约一个 DIP 的空白。多个连续且相同的跨度复用一个矩形。跨显示器比例变化时重新应用区域。只给顶部握柄声明原生拖动区域；导航按钮和 SVG 场景分别用 HTML button 和有焦点的 SVG 按钮处理键盘。面板是单独的普通不透明窗口。 [Electron BrowserWindow](https://www.electronjs.org/docs/latest/api/browser-window) · [自定义窗口交互](https://www.electronjs.org/docs/latest/tutorial/custom-window-interactions)

## 取舍

- 原生区域同时决定 Windows 的绘制裁剪和命中范围。当前没有外扩阴影、悬浮位移或持续动画，聚焦用标签填色和轮廓表示。后续扩大画面前须重新验证区域。
- 原生拖动交给 Windows，拖动期间节流更新面板位置，释放后约束位置并保存。键盘焦点通过窗口恢复及正常 Tab 顺序进入。
- 如果实机发现稳定的边缘缺口或 DPI 裁剪，下一项对照实验是用共享几何和 `screen.getCursorScreenPoint()` 可逆切换 `setIgnoreMouseEvents`。该方案需要单独处理从外部快速进入后点击、握柄拖动期间的鼠标捕获和恢复交互。Windows 的事件转发在前台窗口提权时有已知限制。 [Electron BrowserWindow](https://www.electronjs.org/docs/latest/api/browser-window#winsetignoremouseeventsignore-options)

验收记录以 [实现状态](IMPLEMENTATION_STATUS.md) 为准。
