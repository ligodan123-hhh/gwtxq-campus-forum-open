export const STICKER_BODY = "[表情]";
export const RECENT_EMOJI_KEY = "gwtxq.chat.recentEmoji";
export const STICKER_FAVORITES_KEY = "gwtxq.chat.stickerFavorites";

export const EMOJI_GROUPS: Array<{ name: string; emojis: string[] }> = [
  {
    name: "常用",
    emojis: ["😂", "🤣", "😊", "😍", "🥰", "😘", "😜", "🤔", "", "🥺", "😭", "😅", "😉", "😋", "😎", "🤗", "😏", "😴", "🙄", "😳", "🥳", "😤", "😡", "🤯"],
  },
  {
    name: "手势",
    emojis: ["👍", "", "👏", "🙏", "💪", "🤝", "✌️", "🤞", "", "👌", "👋", "🤙", "🫶", "❤️", "🧡", "💛", "💚", "💙", "💜", "🖤", "💔", "💯", "🔥", "✨"],
  },
  {
    name: "校园",
    emojis: ["📚", "✏️", "🎓", "🏫", "", "🍚", "🧋", "🍜", "", "🏀", "⚽", "🏸", "", "🎮", "🎧", "🎬", "", "📷", "🌙", "☀️", "🌧️", "🍀", "", "🎉"],
  },
];

export type StickerFavorite = {
  mediaId: string;
  url: string;
  width?: number | null;
  height?: number | null;
};

const EMOJI_ONLY = /^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|\u200d|\ufe0f|\u20e3){1,8}$/u;

/** 1–3 个纯表情（无其它文字）按抖音式大表情渲染 */
export function isBigEmoji(body: string) {
  const trimmed = body.trim();
  if (!trimmed || !EMOJI_ONLY.test(trimmed)) return false;
  const count = Array.from(trimmed).filter((ch) => /\p{Extended_Pictographic}/u.test(ch)).length;
  return count >= 1 && count <= 3;
}

export function isStickerMessage(kind: string, body: string) {
  return kind === "image" && body.trim() === STICKER_BODY;
}

export function pushRecent(list: string[], emoji: string, cap = 16) {
  return [emoji, ...list.filter((item) => item !== emoji)].slice(0, cap);
}
