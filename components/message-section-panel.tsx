import type { ReactNode } from "react";

import type { MessageCenterSection } from "@/lib/message-center";

export function MessageSectionPanel({
  section,
  activeSection,
  visited,
  children,
}: {
  section: MessageCenterSection;
  activeSection: MessageCenterSection;
  visited: boolean;
  children: ReactNode;
}) {
  if (!visited) return null;
  const active = section === activeSection;

  return (
    <section
      id={`message-panel-${section}`}
      role="tabpanel"
      aria-labelledby={`message-tab-${section}`}
      aria-hidden={!active}
      hidden={!active}
      inert={!active}
      data-message-panel={section}
    >
      {children}
    </section>
  );
}
