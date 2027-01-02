import { ApolloError, countPeople, pullPeople, readFilters } from "@/modules/integrations/apollo";
import { audit } from "@/modules/integrations/audit";
import { readApolloKey, saveBuiltIn } from "@/modules/integrations/connections";
import { addPeople } from "@/modules/outreach/importer";
import { handle, problem } from "@/modules/outreach/route";
import { readTags, toProspect } from "@/modules/outreach/rules";

/**
 * Stage 64 — "Pull from Apollo". Counting is free. Pulling spends Apollo
 * credits, so it is the owner's alone, and only for the number chosen.
 */
export const POST = (request: Request) =>
  handle(request, "owner", "Apollo", async ({ admin, userId, body }) => {
    const filters = readFilters(body);
    if (typeof filters === "string") return problem(filters);
    const key = await readApolloKey(admin);
    if (!key) return problem("Apollo isn't connected yet. Add the key under Settings > Integrations.");
    try {
      if (body.action === "count") {
        const count = await countPeople(key, filters);
        await saveBuiltIn(admin, "apollo", { last_ok_at: new Date().toISOString(), last_error: null });
        return { count };
      }
      const want = Number(body.want);
      const list = typeof body.list === "string" ? body.list.replace(/\s+/g, " ").trim().slice(0, 80) : "";
      if (![10, 25, 50, 100].includes(want)) return problem("Choose how many to pull.");
      if (!list) return problem("Give the list a name.");
      const people = await pullPeople(key, filters, want, async (ids) => {
        const { data, error } = await admin.from("outreach_prospects").select("apollo_id").in("apollo_id", ids);
        if (error) throw error;
        return new Set((data ?? []).map((r) => r.apollo_id as string));
      });
      const { rowIds, ...summary } = await addPeople(admin, people.map(toProspect), { source: "apollo", listName: list, tags: readTags(body.tags), by: userId });
      for (const [i, p] of people.entries()) if (rowIds[i]) await admin.from("outreach_prospects").update({ apollo_id: p.apollo_id }).eq("id", rowIds[i]!).is("apollo_id", null);
      await saveBuiltIn(admin, "apollo", { last_ok_at: new Date().toISOString(), last_error: null });
      await audit(admin, { id: userId, label: "VERUS admin" }, "Pulled people from Apollo", list, `${people.length} people, ${summary.kept} kept`);
      return { ...summary, people: undefined };
    } catch (err) {
      if (!(err instanceof ApolloError)) throw err;
      await saveBuiltIn(admin, "apollo", { last_error: err.message });
      return problem(err.message, 502);
    }
  });
