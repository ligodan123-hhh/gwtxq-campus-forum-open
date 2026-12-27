import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { requireStaff, staffAdminReturnTo } from "@/lib/server/auth/staff";

const schema = z.object({
  returnTo: z.string().max(300).optional(),
});

export async function POST(request: Request) {
  return withApi(async () => {
    await requireStaff();
    const input = schema.parse(await request.json());
    // Keep old links/clients working without rotating or extending the session.
    return { redirectTo: staffAdminReturnTo(input.returnTo) };
  });
}
