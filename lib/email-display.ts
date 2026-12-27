export function maskEmailAddress(value: string) {
  const normalized = value.trim().toLowerCase();
  const separator = normalized.lastIndexOf("@");
  if (separator <= 0) return "***";
  const local = normalized.slice(0, separator);
  const domain = normalized.slice(separator + 1);
  const visible =
    local.length <= 4
      ? `${local.slice(0, 1)}***`
      : `${local.slice(0, 2)}***${local.slice(-2)}`;
  return `${visible}@${domain}`;
}
