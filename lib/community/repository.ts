import type {
  CommunityCommandResult,
  ContentReportInput,
  ContentReportReceipt,
  ContentFeedPage,
  ContentViewModel,
  FeedQuery,
  PostInteractionPatch,
  SearchQuery,
  SearchResultPage,
} from "@/lib/community/types";

export interface CommunityRepository {
  readonly mode: "mock" | "api";
  getFeedSnapshot(query: FeedQuery): ContentViewModel[] | null;
  fetchFeedPage(query: FeedQuery, cursor?: string | null): Promise<ContentFeedPage>;
  toggleInteraction(contentId: string, action: "like" | "save", active?: boolean): Promise<CommunityCommandResult<PostInteractionPatch>>;
  search(query: SearchQuery): Promise<SearchResultPage>;
  followUser(userId: string): Promise<CommunityCommandResult<{ following: boolean }>>;
  blockUser(userId: string): Promise<CommunityCommandResult>;
  hideContent(contentId: string, sessionId?: string | null): Promise<CommunityCommandResult>;
  undoHideContent(contentId: string): Promise<CommunityCommandResult>;
  reduceSimilar(content: ContentViewModel): Promise<CommunityCommandResult>;
  undoReduceSimilar(content: ContentViewModel): Promise<CommunityCommandResult>;
  muteSource(content: ContentViewModel): Promise<CommunityCommandResult>;
  reportContent(
    content: ContentViewModel,
    input: ContentReportInput,
  ): Promise<CommunityCommandResult<ContentReportReceipt>>;
  deleteContent(contentId: string): Promise<CommunityCommandResult>;
  recordOpen(contentId: string, sessionId?: string | null): Promise<void>;
}
