/** Profile years may already include the Chinese grade suffix. */
export function formatGrade(year?: string | number | null): string | null {
  const value = year == null ? "" : String(year).trim();
  if (!value) return null;
  return value.endsWith("级") ? value : `${value}级`;
}
