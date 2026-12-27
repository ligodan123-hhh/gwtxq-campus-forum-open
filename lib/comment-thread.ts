export type CommentViewModel = {
  id: string;
  parentId: string | null;
  nested: boolean;
  deleted: boolean;
  authorId?: string;
  authorName: string;
  profileHref?: string;
  createdAt: string;
  replyToName: string | null;
  body: string;
};
