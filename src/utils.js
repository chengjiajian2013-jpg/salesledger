// SalesLedger — 通用工具函数

export function jsonResponse(data, status = 200, meta = null) {
  const body = meta ? { data, meta } : { data };
  return Response.json(body, { status });
}

export function jsonError(code, message, status = 400, details = null) {
  const body = { error: { code, message } };
  if (details) body.error.details = details;
  return Response.json(body, { status });
}
