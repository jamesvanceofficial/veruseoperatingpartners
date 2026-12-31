import { after } from "next/server";
import { audit } from "@/modules/integrations/audit";
import { BUILT_IN, isBuiltIn, saveApolloKey, saveBuiltIn, testBuiltIn } from "@/modules/integrations/connections";
import { asAdmin, field, problem } from "@/modules/integrations/route";
import { last4 } from "@/modules/integrations/secretBox";
import { runMarketingJob } from "@/modules/marketingOps/scheduler";
import { saveMetaKey } from "@/modules/marketingOps/secret";

/** Tests one of the built-in connections with one harmless read. */
export const POST = (request: Request) =>
  asAdmin(request, "connection test", async ({ admin, actor, body }) => {
    if (!isBuiltIn(body.kind)) return problem("Choose a connection.");
    const result = await testBuiltIn(admin, body.kind);
    await audit(admin, actor, "Tested", BUILT_IN[body.kind].name, result.message);
    return result;
  });

/** Saves the Meta or the Apollo key. Resend's and Stripe's are kept on the server itself. */
export const PATCH = (request: Request) =>
  asAdmin(request, "key save", async ({ admin, actor, body }) => {
    const key = field(body, "secret", 1000);
    if (body.kind !== "meta" && body.kind !== "apollo") return problem("This key is kept on the server and can't be changed here.");
    if (!/^[A-Za-z0-9_|.-]{16,1000}$/.test(key)) return problem("That doesn't look like a key. Copy the whole key, with no spaces.");
    if (body.kind === "apollo") await saveApolloKey(admin, key);
    else {
      await saveMetaKey(admin, key);
      await saveBuiltIn(admin, "meta", { secret_last4: last4(key), last_error: null });
      after(() => runMarketingJob("manual"));
    }
    await audit(admin, actor, "Saved a key", BUILT_IN[body.kind].name);
    return { saved: true };
  });
