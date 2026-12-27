"use client";

import { useCallback, useEffect, useState } from "react";

import type { MessageCenterSection } from "@/lib/message-center";

export function normalizeMessageCenterSection(
  value: string | null,
  legacyType: string | null = null,
): MessageCenterSection {
  if (value === "contacts" || value === "notifications") return value;
  if (!value && legacyType === "system") return "notifications";
  return "chat";
}

type VisitedMessageSections = Record<MessageCenterSection, boolean>;

function addVisitedSection(
  current: VisitedMessageSections,
  section: MessageCenterSection,
) {
  if (current[section]) return current;
  return { ...current, [section]: true };
}

/**
 * Keeps the selected message section responsive while preserving the URL as the
 * deep-link/back-forward source of truth. The route update intentionally runs in
 * a transition so a network-backed RSC refresh never delays the pressed tab.
 */
export function useMessageCenterSection(
  requestedMode: string | null,
  legacyType: string | null,
) {
  const requestedSection = normalizeMessageCenterSection(
    requestedMode,
    legacyType,
  );
  const [section, setSection] = useState<MessageCenterSection>(requestedSection);
  const [visited, setVisited] = useState<VisitedMessageSections>(() => ({
    chat: requestedSection === "chat",
    contacts: requestedSection === "contacts",
    notifications: requestedSection === "notifications",
  }));
  useEffect(() => {
    setSection(requestedSection);
    setVisited((current) => addVisitedSection(current, requestedSection));
  }, [requestedSection]);

  const selectSection = useCallback(
    (nextSection: MessageCenterSection) => {
      setSection(nextSection);
      setVisited((current) => addVisitedSection(current, nextSection));
      // Next 16 integrates the native History API with useSearchParams. A
      // shallow replacement keeps the URL canonical without issuing a new RSC
      // request for client-owned message panels.
      window.history.replaceState(null, "", `/messages?mode=${nextSection}`);
    },
    [],
  );

  return { section, selectSection, visited };
}
