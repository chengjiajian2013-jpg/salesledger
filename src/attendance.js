// SalesLedger — 打卡记录路由处理器（v1.1）

import { jsonError } from './worker.js';

// GET /api/v1/attendance?year=2026&month=8
export async function handleGetAttendance(request, env) {
  const url = new URL(request.url);
  const params = url.searchParams;

  const year = parseInt(params.get('year'), 10);
  const month = parseInt(params.get('month'), 10);

  if (!year || !month || month < 1 || month > 12) {
    return jsonError('INVALID_QUERY', '必须提供有效的 year 和 month 参数', 400);
  }

  // 计算月份的开始和结束日期
  const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
  const endDate = new Date(year, month, 0); // 获取当月最后一天
  const endDateStr = `${year}-${String(month).padStart(2, '0')}-${String(endDate.getDate()).padStart(2, '0')}`;

  const rows = await env.DB
    .prepare(`
      SELECT id, date, note, created_at, updated_at
      FROM attendance
      WHERE date >= ? AND date <= ?
      ORDER BY date DESC
    `)
    .bind(startDate, endDateStr)
    .all();

  return Response.json({
    data: rows.results.map(formatAttendance),
    meta: {
      count: rows.results.length,
      period: { year, month }
    }
  });
}

// POST /api/v1/attendance
export async function handleCreateAttendance(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonError('MALFORMED_JSON', '请求体 JSON 解析失败', 400);
  }

  const errors = validateAttendance(body);
  if (errors.length) {
    return jsonError('VALIDATION_ERROR', '请求数据校验失败', 422, errors);
  }

  const { date, note = '' } = body;

  // 检查是否已存在该日期的打卡记录
  const existing = await env.DB
    .prepare('SELECT id FROM attendance WHERE date = ?')
    .bind(date)
    .first();

  if (existing) {
    return jsonError('DUPLICATE_DATE', `${date} 已有打卡记录`, 409);
  }

  const result = await env.DB
    .prepare(`
      INSERT INTO attendance (date, note)
      VALUES (?, ?)
    `)
    .bind(date, note)
    .run();

  const created = await getAttendanceById(env, result.meta.last_row_id);
  return Response.json({ data: created }, { status: 201 });
}

// DELETE /api/v1/attendance/:date
export async function handleDeleteAttendance(request, env, date) {
  // 验证日期格式
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return jsonError('INVALID_FORMAT', '日期格式必须为 YYYY-MM-DD', 400);
  }

  const existing = await env.DB
    .prepare('SELECT id FROM attendance WHERE date = ?')
    .bind(date)
    .first();

  if (!existing) {
    return jsonError('RESOURCE_NOT_FOUND', '该日期无打卡记录', 404);
  }

  await env.DB
    .prepare('DELETE FROM attendance WHERE date = ?')
    .bind(date)
    .run();

  return new Response(null, { status: 204 });
}

// 辅助函数：根据 ID 获取打卡记录
async function getAttendanceById(env, id) {
  const row = await env.DB
    .prepare('SELECT id, date, note, created_at, updated_at FROM attendance WHERE id = ?')
    .bind(id)
    .first();
  return row ? formatAttendance(row) : null;
}

// 格式化打卡记录响应
function formatAttendance(row) {
  return {
    id: row.id,
    date: row.date,
    note: row.note || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// 校验打卡数据
function validateAttendance(data) {
  const errors = [];

  // 验证 date
  if (!data.date) {
    errors.push({ field: 'date', code: 'REQUIRED', message: '日期不能为空' });
  } else if (!/^\d{4}-\d{2}-\d{2}$/.test(data.date)) {
    errors.push({ field: 'date', code: 'INVALID_FORMAT', message: '日期格式必须为 YYYY-MM-DD' });
  } else {
    const date = new Date(data.date);
    if (isNaN(date.getTime())) {
      errors.push({ field: 'date', code: 'INVALID_FORMAT', message: '无效的日期' });
    }
  }

  // 验证 note（可选）
  if (data.note && data.note.length > 200) {
    errors.push({ field: 'note', code: 'LENGTH_OUT_OF_RANGE', message: '备注长度不能超过 200 字符' });
  }

  return errors;
}
