# Recall Garden 项目作品集

Recall Garden 是驻留在 Windows 桌面上的离线像素知识岛，面向常把网页留在标签页、读完却难以再回忆的学习者。阅读提醒、知识摘录和主动复习共用本地数据。需要时点开建筑，日常可以把面板收起或从托盘隐藏小岛。

Recall Garden is an offline Windows desktop widget for people who save more reading than they return to. Its pixel-art island links scheduled reading, spaced repetition, and active recall. A local SQLite database keeps reading history, cards, and review sessions consistent across its views.

## 产品演示 / Product Demo

59 秒实录串起桌面小岛、阅读归档、知识卡片与钓鱼复习，并展示图书馆和独立面板。演示使用隔离的示例资料。

[完整视频（MP4）](https://github.com/Domuna/Recall-Garden/raw/refs/heads/main/portfolio/demo/Recall-Garden-Demo.mp4) · [钓鱼复习 GIF](demo/Recall-Garden-Preview.gif) · [正式封面](demo/Recall-Garden-Cover.png) · [视频制作记录](demo/VIDEO_PRODUCTION.md)

## 产品与交互

| 功能 | 使用过程 | 设计选择 |
|---|---|---|
| 明日快递 | 录入网页 → 寄出 → 签收 → 浏览器阅读 → 手动归档 | 送达时机由用户决定。打开链接与完成阅读分开记录。 |
| 知识回旋镖 | 摘录 → 提问 → 选择返回时间 → 回想并评分 | 把阅读来源带入知识卡片。评分从实际复习时间安排下一次返回。 |
| 知识钓鱼池 | 抛竿 → 回想问题 → 翻开答案 → 评分 | 用场景表现待复习队列。钓鱼和普通模式共用业务服务，两种模式都可以减少动效。 |

图书馆把已读文章、卡片和复习历史集中在一起。场景内的小岛池塘最多绘制 3 条鱼，独立池塘最多绘制 8 条鱼，完整任务数和复习队列始终保留。用户在 Phase 04 验收后提出减少小岛拥挤，随后实机确认了这一规则。

## 运行画面

截图来自 Windows 上的 Electron 窗口，使用隔离的合成学习资料。邮局流程和草坪答题沿用阶段运行证据，日夜场景与档案来自集成测试窗口。

| 场景 | 截图 |
|---|---|
| 桌面小岛 | [白天](screenshots/01-island-day.png) · [夜晚](screenshots/02-island-night.png) |
| 明日快递 | [录入](screenshots/03-parcel-create.png) · [寄出](screenshots/04-parcel-transit.png) · [送达](screenshots/05-parcel-delivered.png) · [阅读](screenshots/06-parcel-reading.png) · [归档](screenshots/07-parcel-archived.png) |
| 知识回旋镖 | [普通复习问题](screenshots/08-knowledge.png) |
| 知识钓鱼池 | [白天](screenshots/09-pond-day.png) · [夜晚](screenshots/10-pond-night.png) · [翻开答案](screenshots/11-pond-answer.png) |
| 图书馆与设置 | [统一档案](screenshots/12-library.png) · [知识足迹](screenshots/13-footprints.png) · [桌面设置](screenshots/14-settings.png) |

## 系统架构

```mermaid
flowchart LR
  W[透明小岛窗口] --> P[受限 preload 和 IPC]
  U[独立功能面板] --> P
  P --> M[Electron 主进程]
  M --> A[邮局与档案查询]
  M --> B[草坪和池塘共用的复习服务]
  M --> T[主进程到期扫描与通知]
  M --> X[备份校验和恢复事务]
  A --> D[(本地 SQLite)]
  B --> D
  T --> D
  X --> D
  M --> S[窗口位置与本机偏好]
```

- 小岛用像素绘制范围生成原生窗口形状，DIP 尺寸、建筑热区和 PNG 坐标共同变化。Windows 透明区域可把点击交给下层窗口。
- 同一张卡片的评分和间隔更新使用一笔 SQLite 事务。草坪和池塘的令牌校验阻止迟到或重复评分，图书馆直接读取同一份复习历史。
- JSON 恢复在线校验版本、字段、外键及复习状态。预览确认后先形成替换前备份，再执行数据库事务。
- 用户主导阶段授权、实机验收和视觉反馈。Codex 辅助实现、绘制像素素材、编写测试并整理证据。各阶段的实机通过与仍未验证项保存在验收记录。 [实现状态](../docs/IMPLEMENTATION_STATUS.md)

| 阶段 | 工作及验证 |
|---|---|
| 00 | 验证透明穿透、建筑点击、Windows 拖动和双窗口、托盘与睡眠恢复。 |
| 01 | 统一制作像素岛，保留透明轮廓，开发尺寸、离线昼夜与动效开关。 |
| 02 | 交付网页录入、快递送达、系统通知、外链签收及归档。 |
| 03 | 实现来源快照、复习队列、令牌和间隔算法。 |
| 04 | 以像素钓鱼交互复用同一复习业务，验证取消、评分及动效。 |
| 05 | 统一档案与统计，交付设置、备份校验、恢复事务和通知配置。 |
| 06 | 加入可移动面板、品牌图标与引导，完成候选分发方式、回归和性能对比。 |

[测试证据](../docs/FINAL_TEST_REPORT.md) · [性能实测与边界](../docs/PERFORMANCE.md) · [产品演示与简历草稿](DEMO_AND_RESUME.md)
