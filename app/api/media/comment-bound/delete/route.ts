import { POST as deleteUpload } from "@/app/api/media/delete/route";
import { withCommentBoundAccount } from "@/lib/server/comment-bound-media";

export async function POST(request: Request) {
  return withCommentBoundAccount(request, deleteUpload);
}
