# app.js 拆分设计

**日期**: 2026-08-10  
**范围**: 拆分 `public/app.js`（2458 行）为 6 个 ES Module  
**目标**: 保持功能不变，按职责分模块，降低单文件复杂度

---

## 背景

`public/app.js` 是上帝文件：`initApp` 单函数 2336 行，混合了状态管理、DOM 操作、交易 CRUD、AI 聊天、AI 解析、事件绑定。难以阅读、难以测试、难以并行开发。

## 设计决策

| 决策 | 选择 | 理由 |
|------|------|------|
| 共享状态管理 | 集中到 `ui-state.js` | 依赖清晰，改 DOM 只改一处 |
| 模块数量 | 6 个 | 职责清晰不过度拆分 |
| 模块间通信 | 直接 import | 6 个模块依赖图可控，单向无环 |
| `el` DOM 对象 | 放 `ui-state.js` | 和状态绑定紧密 |

## 模块设计

### `modules/ui-state.js`

**职责**: DOM 引用、共享状态、UI 辅助函数

**导出**:
- `el` — 所有 DOM 元素引用对象
- `currentSeller` | `selectedChannel` | `editingId` | `currentView` | `adjusting` — 状态变量（getter/setter 或直接 export let）
- `showToast(msg, type)` — Toast 通知
- `updateProfitPreview()` — 利润实时预览
- `adjustRate(delta)` — 佣金比例步进器
- `selectChannel(channel)` — 渠道切换
- `updateFieldRules(channel)` — 渠道相关字段显隐
- `selectSeller(seller, skipRefresh)` — 公司/个人切换
- `updateSellerIndicator()` — 卖家指示器 UI 更新
- `getMonthFromFilter()` | `getCurrentMonth()` | `setMonth(ym)` | `adjustMonth(delta)` — 月份导航
- `syncSourceField(seller)` — 货源字段联动
- `loadOptions()` — 加载货源/品牌下拉

### `modules/transactions.js`

**职责**: 交易 CRUD、模态框、列表渲染

**导入**: `ui-state.js`、`api.js`、`format.js`、`commission.js`

**导出**:
- `openCreateModal()` — 新建交易
- `openEditModal(id)` — 编辑交易
- `openCopyToPersonalModal(id)` — 复制到个人
- `closeModal()` — 关闭模态框
- `clearErrors()` — 清除表单错误
- `loadTransactions()` — 加载交易列表
- `refreshAll()` — 刷新全部数据
- `handleSubmit(e)` — 表单提交
- `renderList(data, pg)` — 渲染交易列表
- `renderSummary(s)` — 渲染统计摘要
- `loadSummary()` — 加载汇总统计
- `openTransactionModal(result, formInfo, goodsList)` — AI 解析后打开交易模态框

### `modules/monthly-stats.js`

**职责**: 月度统计视图

**导入**: `ui-state.js`、`api.js`

**导出**:
- `loadMonthlyStats()` — 加载月度统计数据
- `renderMonthlyStats(months)` — 渲染月度卡片列表
- `updateHeaderMonthlyTotal()` — 更新头部月度合计

### `modules/ai-chat.js`

**职责**: AI 聊天视图、表单数据持久化

**导入**: `ui-state.js`、`aiStorageApi.js`、`format.js`

**导出**:
- `loadAIView()` — 加载 AI 聊天视图
- `renderChatList()` — 渲染聊天列表
- `renderMessages()` — 渲染消息
- `handleNewChat()` — 新建聊天
- `handleSendMessage()` — 发送消息
- `loadSavedFormData()` | `clearFormData()` | `saveCurrentFormData()` — 表单数据持久化
- `createGoodsItem(name, amount)` | `updateTotalGoods()` — 商品明细
- `restrictNumberInput(input)` — 数字输入限制

### `modules/ai-parse.js`

**职责**: 智能解析（自然语言 → 表单数据）

**导入**: `ui-state.js`、`api.js`、`ai-chat.js`（`openTransactionModal`）

**导出**:
- `toggleParse(open)` — 展开/折叠解析面板
- `resetParse()` — 重置解析
- `runParse()` — 执行解析
- `applyParseResult(d)` — 应用解析结果到表单
- `extractAIData(content)` | `removeAIDataTag(content)` — AI 数据提取/清理
- `parseAIResponse(content)` — 解析 AI 响应
- `parseTransactionTypeFromAI(aiResponse)` — 解析交易类型
- `parseGoodsFromAIResponse(aiResponse)` — 解析商品列表
- `parseFormFromQuestion(question)` | `parseGoodsFromQuestion(question)` — 从问题解析表单/商品

### `modules/events.js`

**职责**: 事件绑定 + 应用启动

**导入**: 所有模块 + `ui-state.js`、`fenghua.js`

**导出**:
- `bindEvents()` — 绑定所有事件
- `startApp()` — 应用启动入口
- `switchView(view)` — 视图切换

## 依赖图

```
ui-state.js  ←──  transactions.js
             ←──  monthly-stats.js
             ←──  ai-chat.js
             ←──  ai-parse.js
             ←──  events.js
```

`ui-state.js` 是唯一根，无循环依赖。

## app.js 拆分后

```js
// app.js — 入口文件（~30 行）
import { initApp } from './modules/events.js';
import { isAuthenticated } from './modules/auth.js';

if (!isAuthenticated()) {
  // 登录页逻辑保持不动（~120 行）
} else {
  initApp();
}
```

## 迁移步骤

1. 建 `ui-state.js`，搬 `el` + 状态变量 + UI 辅助函数
2. 建 `transactions.js`，搬交易 CRUD + 模态框 + 渲染
3. 建 `monthly-stats.js`，搬月度统计
4. 建 `ai-chat.js`，搬 AI 聊天 + 表单持久化
5. 建 `ai-parse.js`，搬智能解析
6. 建 `events.js`，搬事件绑定 + 启动
7. `app.js` 瘦身为纯入口

每步完成后跑功能测试，确保无回归。

## 风险

- `openTransactionModal` 跨 `ai-parse.js` 和 `transactions.js` 边界 — 放 `transactions.js`，`ai-parse.js` 通过 import 调用
- `switchView` 被多处调用 — 放 `events.js`，其他模块 import
- `adjusting` 防抖变量 — 放 `ui-state.js`
