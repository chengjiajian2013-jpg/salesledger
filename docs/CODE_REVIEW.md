# SalesLedger 代码审查标准与流程（v1.0）

> 制定人：火眼眼（Code Reviewer） ｜ 适用项目：SalesLedger（Cloudflare Workers + D1 + 原生前端）  
> 生效日期：2026-08-22 ｜ 适用范围：`src/`、`public/`、`migrations/`、`schema.sql`、`docs/` 的所有变更

---

## 0. 背景与现状速览

本项目采用 **Contract-First + 零构建** 架构：后端是 Cloudflare Workers 原生 ES Module（`src/worker.js` 做路由分发，各 `src/*.js` 做处理器），数据层是 D1（SQLite，`schema.sql` 全量初始化 + `migrations/` 增量迁移），前端是 `public/index.html` + `public/modules/*.js`（原生 ES Module，禁止构建工具）。

起草本标准时，对现有代码做了一次抽样审查，发现以下**真实问题**，已被收录为本标准的反面教材（详见第 2 节对应条目）：

- 🔴 `wrangler.toml` 第 17 行明文写死 `ACCESS_KEY = "0725"`——密钥进了仓库，等于把登录密码公开。
- 🔴 `src/transactions.js` 的 `createTransaction` 直接写入请求体里的 `body.profit`，但业务红线规定「`profit` 永远等于 `price - cost`，禁止手动输入利润」——服务端信任了客户端计算值。
- 🔴 `src/worker.js` 的 CORS 配置 `Access-Control-Allow-Origin: '*'` 配合 `Authorization` 头——认证接口对全部来源开放。
- 🟡 `src/worker.js` 的 `ensureSchema` 在请求路径上自动跑 DDL（CREATE/ALTER + 吞掉重复错误），与 `migrations/` 形成**双轨 schema 真相源**。
- 🟡 `src/worker.js` 路由分发是 150 行 `if/else` 阶梯，无单测覆盖，维护风险高。
- 💭 `jsonError` 在 `worker.js`、`transactions.js`、`auth.js` 等多个文件重复定义。

标准的目标不是挑刺，而是**把"什么叫好代码"钉死，让每次 PR 都有一致的标尺**。

---

## 1. 问题分级（Severity）

每次审查 comment 必须带以下标记之一：

| 标记 | 级别 | 含义 | 合并门槛 |
|------|------|------|----------|
| 🔴 **Blocker** | 阻塞 | 安全漏洞、数据丢失/损坏、破坏契约、缺关键错误处理 | **必须修复**，否则不可合并 |
| 🟡 **Should-fix** | 建议 | 缺输入校验、性能隐患（N+1、无索引）、明显重复、缺重要测试 | **应当修复**；可经 Reviewer 同意延期并登记 TODO |
| 💭 **Nit** | 润色 | 命名、注释、风格一致性（无 linter 覆盖处）、可选优化 | 鼓励修复，不阻塞 |

> 原则：先标级别再写意见；🔴 不超过 3 条时优先处理最高风险；评论要"说清位置 + 为什么 + 怎么改"。

---

## 2. 审查清单（按维度）

下面每条都可直接作为 PR 审阅时的核对项。带「⚑ 现网案例」的是本项目已暴露的真实问题。

### 2.1 安全（Security）— 🔴 最高优先级

- [ ] **密钥/凭证绝不进仓库**：`wrangler.toml`、`.js`、`.sql` 中不得出现明文 `ACCESS_KEY`、API Key、Token。生产用 `wrangler secret put`，开发用本地 `.dev.vars`（已 gitignore）。
  - ⚑ 现网案例：`wrangler.toml:17` `ACCESS_KEY = "0725"` —— **立即改为 Secrets 注入**。
- [ ] **SQL 全部参数化**：D1 查询必须用 `.prepare(sql).bind(...)`，禁止字符串拼接用户输入。
  - ✅ 现网正面案例：`transactions.js` 的 `listTransactions` 用 `?` 占位符 + `bindings`，值得保持。
- [ ] **认证校验不可绕过**：除 `/api/v1/health`、`/api/v1/auth/login` 外，所有接口须经 `requireAuth`；新增路由必须在 `worker.js` 中落入认证分支。
- [ ] **Token 比较用恒定时间**：`auth.js` 的 `verifyToken` 用 `signature === expectedSignature` 是定时攻击风险，应改为 `crypto.subtle.timingSafeEqual`。
- [ ] **CORS 收紧来源**：认证接口禁止 `Access-Control-Allow-Origin: '*'`；应限定为已知前端域名（如 `salesledger.chengjiajian2013.workers.dev`）。
  - ⚑ 现网案例：`worker.js:77` 通配符 + 允许 `Authorization`。
- [ ] **不要泄露内部错误**：生产环境（`ENV !== 'development'`）的 500 响应只返回通用文案，不回传 `err.message`（现有 `isDev` 判断是对的，新增错误分支须沿用）。
- [ ] **XSS 防御**：前端渲染用户输入（商品名、备注、类目名）必须用 `textContent` / `createTextNode`，禁止 `innerHTML` 拼接用户数据。
  - ⚑ 现网案例：`fenghua-validation.test.mjs` 已测 `<img src=x>` 类目名，说明类目名会进 DOM，渲染层务必防 XSS。

### 2.2 正确性与业务规则（Correctness）

- [ ] **服务端计算派生值**：凡是可由其他字段推导的数据，服务端必须重算，**不信任客户端**。
  - ⚑ 现网案例：`transactions.js:105` 直接写入 `body.profit`；应改为 `profit = round2(price - cost)`（并按佣金模型扣除），客户端传来的一律忽略或断言一致。
- [ ] **契约一致**：响应字段命名（camelCase 出 / snake_case 入）、状态码、错误码与 `docs/api-contract.md` 一致。
- [ ] **枚举与约束**：`channel`、`seller`、`type` 等枚举值须校验在白名单内（现有 `validateTransaction` 模式要保持并覆盖新增枚举）。
- [ ] **边界与空值**：分页 `page/pageSize` 有上下限（`transactions.js` 已做 `Math.max/min`，保持）；`null/undefined`、空字符串、超长输入都要有定义行为。
- [ ] **DELETE 语义**：本项目的删除是物理删除且无审计（CLAUDE.md 红线），PR 若涉及删除须显式确认符合该约定，不可静默加软删。

### 2.3 数据库与迁移（D1 / SQLite）

- [ ] **单一真相源**：生产环境 schema 以 `migrations/NNN_*.sql` 为准；`src/worker.js` 的 `ensureSchema` 仅作本地全新库引导，**不应**在已上线环境承担 ALTER 职责。
  - ⚑ 现网案例：`ensureSchema` 自动跑 DDL 并吞掉 `duplicate column` 错误，与 `migrations/` 双轨，极易漂移——建议本地外移除自动 DDL。
- [ ] **迁移必须非破坏性**：新增列用 `ADD COLUMN`（带默认值），不 `DROP`/`RENAME` 线上在用列；改类型走"加列 + 回填 + 删旧列"三步走。
- [ ] **索引对齐查询**：新增高频 `WHERE/ORDER BY` 字段时，确认有对应索引（参考 `schema.sql` 的 `idx_transactions_*`）。
- [ ] **金额单位**：存储 `REAL` 元、显示 2 位小数；`round2` 在写入与读出都应用，避免浮点漂移。

### 2.4 后端 API（Workers）

- [ ] **路由集中注册**：`worker.js` 的 `if/else` 阶梯已过长（>150 行）。新接口建议收敛为路由表（`[{method, pattern, handler}]` + 正则匹配），降低漏审认证分支的风险。
  - 💭 该重构本身可作为技术债专项，不阻塞日常 PR。
- [ ] **错误包络统一**：所有错误走 `{ error: { code, message } }`；`jsonError` 应提为 `src/` 下的共享工具，消除多文件重复定义。
- [ ] **请求体解析容错**：`JSON.parse` 必须 `try/catch` 并返回 `MALFORMED_JSON` 400（现有 `transactions.js` 写法正确，保持）。
- [ ] **资源不存在返回 404**，参数非法返回 `VALIDATION_ERROR` 422（区分于 400）。

### 2.5 前端（原生 ES Module）

- [ ] **零构建红线**：`public/` 下不得引入打包器/转译器/外部框架；只能用浏览器原生 ES Module。
- [ ] **状态隔离**：各工作区只在自己的 module 内维护私有状态，禁止跨工作区共享可变全局（CLAUDE.md 架构约束）。
- [ ] **表单体验**：校验错误用 `showToast` 而非 `alert()`（现网已修，保持）；输入做 `maxlength`、数字格式限制。
- [ ] **加载态统一**：所有 API 请求经 `modules/api.js` 的 `showLoading/hideLoading` 控制。

### 2.6 测试（Testing）

- [ ] **关键路径有测试**：校验函数（已有 `tests/fenghua-validation.test.mjs` 优秀范例）、佣金计算、利润推导、认证分支必须有单测。
- [ ] **处理器需补测试**：当前 `tests/` 只覆盖 validation 与部分 fenghua handler，`src/worker.js` 路由与 `transactions.js` 的 CRUD 缺覆盖——新增接口必须带 handler 级测试。
- [ ] **可本地跑**：`npm test`（`node --test tests/*.test.mjs`）全绿才算通过；PR 描述须附测试结果与命令。

### 2.7 文档与契约（Contract-First）

- [ ] **先改契约再写码**：新增/修改 API 或数据模型，先更新 `docs/api-contract.md` / `docs/data-models.md`，再实现，最后同步 `CLAUDE.md` 路由清单。
- [ ] **变更须文档化**：`schema.sql`（全量结构）、`migrations/`、`CLAUDE.md`「API 路由清单」三处与新代码保持一致。

### 2.8 性能（Performance）

- [ ] **避免 N+1**：列表接口用单条聚合/分页查询，不在循环里逐条查库（参考 `listTransactions` 的 `COUNT + LIMIT/OFFSET` 单次查询）。
- [ ] **分页必带**：任何可能增长的列表都必须分页，默认 `pageSize` 上限 100。
- [ ] **冷启动轻量**：`ensureSchema` 等启动逻辑不得阻塞首请求过久。

---

## 3. 审查流程（Process）

### 3.1 分支模型

```
main   ← 生产（GitHub Actions 自动 migration + 部署；受保护，禁止直接 push）
  ▲
dev    ← 集成分支（推送自动部署测试环境 salesledger-test.*）
  ▲
feature/<topic>  ← 个人开发分支（从 dev 切出）
```

### 3.2 时间线（何时审）

1. **作者自审**：开 PR 前，作者按第 2 节清单自行逐项核对，并跑 `npm test`。
2. **提 PR**：从 `feature/*` → `dev`，必须填 PR 模板（见第 5 节）。
3. **CI 门禁（建议新增）**：在 GitHub Actions 部署步骤**之前**插入 `npm test`，测试不绿则阻断部署。
   - 当前 Actions 仅有「合并 main 后自动 migration + 部署」，缺测试门禁——这是流程首要补强项。
4. **人工审查**：至少 1 名 Reviewer 对照清单评审；🔴 必须清零，🟡 经同意可登记 TODO 延期。
5. **合并**：审查通过 + CI 绿 → 合并 `dev` → 自动部署测试环境。
6. **上线**：`dev` 经验证后 PR → `main`，触发生产部署。

### 3.3 角色与责任

| 角色 | 责任 |
|------|------|
| Author | 自审清单、跑测试、写清 PR 描述、回复每条 comment |
| Reviewer | 按清单给分级意见、确认 🔴 清零、最终 Approved |
| Maintainer | 守护 `main`、处理 Secrets、裁决延期 TODO |

### 3.4 SLA（建议）

- Reviewer 在 PR 提交后 **1 个工作日内** 给出首轮意见。
- 作者针对 🔴 在 **1 个工作日内** 修复或说明。
- 单 PR 体量建议 **≤ 400 行**；超大体量请拆 PR。

### 3.5 合并门槛（Definition of Done）

一个 PR 可以合并，当且仅当：

- [ ] `npm test` 全绿（本地 + CI）
- [ ] 🔴 级问题清零，🟡 级已修复或登记 TODO
- [ ] 契约文档（`docs/`、`CLAUDE.md`、`schema.sql`/`migrations/`）已同步
- [ ] 无明文密钥/凭证进仓库
- [ ] Reviewer 已 Approved

---

## 4. 立即要修的 3 件事（Punch List）

以下为起草本标准时发现的 🔴 级现网问题，建议作为首个审查专项优先处理：

1. **移除 `wrangler.toml` 明文 `ACCESS_KEY`**，改用 `wrangler secret put ACCESS_KEY`（生产/测试分别设置）。
2. **`profit` 改为服务端计算**：`transactions.js` 的 `createTransaction` / `handleTransactionItem` 用 `round2(price - cost - 佣金)` 重算，丢弃 `body.profit`。
3. **收紧 CORS**：`worker.js` 将 `Access-Control-Allow-Origin` 从 `*` 改为前端已知域名常量。

---

## 5. PR 模板（落地用）

见仓库根 `.github/PULL_REQUEST_TEMPLATE.md`，提交时自动带出第 2 节清单的勾选框。

## 6. 审查记录模板

沿用现有 `BUG_REVIEW.md` 风格，每次专项审查产出一份 `docs/review-<YYYYMMDD>-<topic>.md`，包含：范围、🔴/🟡/💭 分级结论、修复统计、TODO 登记。

---

**维护说明**：本标准随架构演进由 Maintainer 更新；重大修订（如引入新框架、改数据库）须重新评审第 2 节。
