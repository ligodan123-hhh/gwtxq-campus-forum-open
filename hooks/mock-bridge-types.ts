import type { CampusNowItem } from "@/lib/campus-now";
import type { getPostInteractions } from "@/lib/mock-store";
import type {
  MessageContentCardViewModel,
  UnreadSummary,
} from "@/lib/message-center";

export type MockShareTarget = {
  id: string;
  name: string;
  initials: string;
  tab: "dm" | "group";
  lastMessage: string;
};

export type MockShareBridge = {
  conversations: MockShareTarget[];
  share: (conversationId: string, card: MessageContentCardViewModel) => void;
};

export type MockCampusNowBridge = CampusNowItem[];
export type MockUnreadBridge = UnreadSummary;

export type MockInteractionSource = Parameters<typeof getPostInteractions>[1];
export type MockPostInteractions = ReturnType<typeof getPostInteractions>;
