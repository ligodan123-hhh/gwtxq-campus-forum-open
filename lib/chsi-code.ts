export const CHSI_CODE_LENGTH = 16;

export function normalizeChsiCode(value: string) {
  return value.trim().replace(/[\s-]+/g, "").toUpperCase();
}

export function isSupportedChsiInput(value: string) {
  return /^[A-Za-z0-9\s-]*$/.test(value);
}

export function isValidChsiCode(value: string) {
  return (
    isSupportedChsiInput(value) &&
    new RegExp(`^[A-Z0-9]{${CHSI_CODE_LENGTH}}$`).test(
      normalizeChsiCode(value),
    )
  );
}
