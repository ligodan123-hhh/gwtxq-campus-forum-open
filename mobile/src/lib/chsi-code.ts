/**
 * 学信网 16 位在线验证码校验。
 *
 * 1:1 移植自 Web 唯一事实来源 lib/chsi-code.ts —— App 不得自写另一套正则。
 * 提交前统一 normalize（去空格/连字符 + 转大写），字符集与长度分别报错。
 */

export const CHSI_CODE_LENGTH = 16;

export function normalizeChsiCode(value: string): string {
  return value.trim().replace(/[\s-]+/g, "").toUpperCase();
}

export function isSupportedChsiInput(value: string): boolean {
  return /^[A-Za-z0-9\s-]*$/.test(value);
}

export function isValidChsiCode(value: string): boolean {
  return (
    isSupportedChsiInput(value) &&
    new RegExp(`^[A-Z0-9]{${CHSI_CODE_LENGTH}}$`).test(normalizeChsiCode(value))
  );
}
