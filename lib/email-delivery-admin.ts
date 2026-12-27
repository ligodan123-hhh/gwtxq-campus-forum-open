export type EmailDeliveryStatus =
  | "requested"
  | "accepted"
  | "sent"
  | "delivered"
  | "delayed"
  | "bounced"
  | "failed"
  | "suppressed"
  | "complained";

export type EmailDeliveryTimelineEvent = {
  eventType: EmailDeliveryStatus;
  occurredAt: string;
  reason: string | null;
};

export type EmailDeliveryAdminItem = {
  id: string;
  purpose: string;
  recipientDomain: string;
  recipientMasked: string;
  anonymousRecipientId: string;
  provider: string;
  providerMessageId: string | null;
  status: EmailDeliveryStatus;
  failureReason: string | null;
  requestedAt: string;
  acceptedAt: string | null;
  lastEventAt: string | null;
  // Provider event timeline (requested/accepted are derived from the row).
  events: EmailDeliveryTimelineEvent[];
};

export type EmailDeliveryPageInfo = {
  page: number;
  pageSize: number;
  total: number;
  filters: {
    domain: string | null;
    status: EmailDeliveryStatus | null;
    purpose: string | null;
  };
};

export type EmailDeliveryAdminViewModel = {
  webhookConfigured: boolean;
  counts24h: Partial<Record<EmailDeliveryStatus, number>>;
  // Kept at top level for backward compatibility (current page rows).
  items: EmailDeliveryAdminItem[];
  page: EmailDeliveryPageInfo;
};
