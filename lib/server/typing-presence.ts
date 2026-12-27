const TTL_MS = 6_000;
const typingByConversation = new Map<string, Map<string, number>>();

export function markTyping(conversationId: string, userId: string, now = Date.now()) {
  let peers = typingByConversation.get(conversationId);
  if (!peers) {
    peers = new Map();
    typingByConversation.set(conversationId, peers);
  }
  peers.set(userId, now);
  if (typingByConversation.size > 5_000) {
    for (const [key, value] of typingByConversation) {
      for (const [user, at] of value) if (now - at > TTL_MS) value.delete(user);
      if (!value.size) typingByConversation.delete(key);
    }
  }
}

export function peerTyping(conversationId: string, viewerId: string, now = Date.now()) {
  const peers = typingByConversation.get(conversationId);
  if (!peers) return false;
  for (const [user, at] of peers) {
    if (user !== viewerId && now - at <= TTL_MS) return true;
  }
  return false;
}

export function clearTyping(conversationId: string, userId: string) {
  typingByConversation.get(conversationId)?.delete(userId);
}
