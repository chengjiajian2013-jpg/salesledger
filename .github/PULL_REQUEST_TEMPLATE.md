<!--
SalesLedger PR 模板（代码审查标准 v1.0）
提交前请逐项自审，Reviewer 将对照 docs/CODE_REVIEW.md 评审。
-->

## 变更说明

<!-- 改了什么、为什么改、影响范围 -->

- 类型：<!-- [ ] 新功能 [ ] Bug 修复 [ ] 重构 [ ] 文档 [ ] 配置/迁移 -->
- 关联契约文档：`docs/api-contract.md` / `docs/data-models.md` / `CLAUDE.md`（如适用请标注已更新）

## 自审清单（Author 必填）

### 安全 🔴
- [ ] 无明文密钥/Token/API Key 进入仓库（生产用 `wrangler secret put`，开发用 `.dev.vars`）
- [ ] 所有 SQL 使用 `.prepare().bind()` 参数化，无字符串拼接
- [ ] 新接口已落入 `worker.js` 的认证分支（或显式列入免认证白名单）
- [ ] CORS 来源已收紧为已知域名（非 `*`）
- [ ] 生产环境不回传内部错误详情（`ENV !== 'development'`）

### 正确性与业务规则 🔴
- [ ] 派生值（如 `profit`）由服务端计算，不信任客户端
- [ ] 枚举/约束值在白名单内校验
- [ ] 分页、空值、超长输入有定义行为

### 数据库与迁移 🟡
- [ ] 生产 schema 以 `migrations/NNN_*.sql` 为准；未让 `ensureSchema` 承担线上 ALTER
- [ ] 迁移非破坏性（新增列带默认值，不 DROP/RENAME 在用列）
- [ ] 新增高频查询字段已加索引

### 后端 API 🟡
- [ ] 错误统一走 `{ error: { code, message } }` 包络
- [ ] 请求体 `JSON.parse` 有 `try/catch` → `MALFORMED_JSON` 400
- [ ] 资源不存在返回 404、参数非法返回 422

### 前端 🟡
- [ ] `public/` 未引入构建工具/框架（零构建红线）
- [ ] 状态仅限本 module，无跨工作区可变全局
- [ ] 用户输入用 `textContent` 渲染（防 XSS），校验错误用 `showToast`

### 测试与文档 🟡
- [ ] `npm test`（`node --test tests/*.test.mjs`）全绿，附结果
- [ ] 新增/修改接口带 handler 级测试
- [ ] 契约文档（`docs/`、`CLAUDE.md`、`schema.sql`/`migrations/`）已同步

## 测试结果

```
$ npm test
<!-- 粘贴输出末几行 -->
```

## Reviewer 结论

<!-- 由 Reviewer 填写：🔴/🟡/💭 分级意见、Approved / Changes requested -->
