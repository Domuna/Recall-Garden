import icon from './assets/brand/application.png';

export function WelcomeGuide() {
  const desktop = window.recallGarden;
  return <section className="welcome-guide knowledge" aria-label="使用引导">
    <img className="brand-icon" src={icon} alt="" width={64} height={64} />
    <p>点击小岛上的建筑或顶部导航，打开对应的功能面板。</p>
    <ul>
      <li><strong>邮局</strong>　把网页寄给稍后的自己。</li>
      <li><strong>草坪</strong>　摘录知识并安排间隔复习。</li>
      <li><strong>池塘</strong>　抛竿回忆到期卡片，也可用普通模式。</li>
      <li><strong>图书馆</strong>　检索阅读档案、知识卡片与复习记录，查看知识足迹。</li>
      <li><strong>设置</strong>　管理外观、提醒与本地备份。</li>
    </ul>
    <p>拖动导航左端移动小岛，拖动面板标题可自由摆放。用 Windows 托盘菜单隐藏、恢复或退出小岛。</p>
    <footer>
      <button type="button" className="knowledge-primary" onClick={() => void desktop.hidePanel()}>开始使用</button>
      <button type="button" onClick={() => void desktop.hidePanel()}>跳过</button>
    </footer>
  </section>;
}
