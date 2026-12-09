import { errMsg, fail, ok } from "@/lib/server/http";
import { getStatus } from "@/lib/server/status";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return ok(await getStatus(), 10);
  } catch (e) {
    return fail(errMsg(e), 502);
  }
}
