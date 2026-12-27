import { POST as createUploadUrl } from "@/app/api/media/upload-url/route";
import { withCommentBoundAccount } from "@/lib/server/comment-bound-media";

export async function POST(request: Request) {
  return withCommentBoundAccount(request, createUploadUrl, { requireCommentPurpose: true });
}
