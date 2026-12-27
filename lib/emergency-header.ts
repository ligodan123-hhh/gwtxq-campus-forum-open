const MAX_EMERGENCY_HEADER_TEXT_LENGTH = 500;

export function encodeEmergencyHeaderText(value: string) {
  if (!value) return "";
  const bytes = new TextEncoder().encode(
    value.slice(0, MAX_EMERGENCY_HEADER_TEXT_LENGTH),
  );
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function decodeEmergencyHeaderText(value: string | null) {
  if (!value) return "";
  try {
    const binary = atob(value);
    const bytes = Uint8Array.from(binary, (character) =>
      character.charCodeAt(0),
    );
    return new TextDecoder()
      .decode(bytes)
      .slice(0, MAX_EMERGENCY_HEADER_TEXT_LENGTH);
  } catch {
    return "";
  }
}
