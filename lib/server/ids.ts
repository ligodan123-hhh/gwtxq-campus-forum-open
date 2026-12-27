const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * 路径参数里的 id 如果明显不是 UUID（例如 `undefined`、空串、中文），
 * 直接按「不存在」处理，避免把非法值送进数据库触发 22P02 变成 500。
 */
export function isUuid(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}