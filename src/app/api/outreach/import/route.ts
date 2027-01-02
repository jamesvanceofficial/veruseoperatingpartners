import { cleanMapping, parseCsv, rowToProspect } from "@/modules/outreach/csv";
import { importProspects } from "@/modules/outreach/importer";
import { handle, problem } from "@/modules/outreach/route";
import { readTags, toProspect } from "@/modules/outreach/rules";

const MAX_CHARS = 8_000_000;

/** Stage 64 — imports a CSV file with the columns chosen on the screen. Nobody is put in a campaign by it. */
export const POST = (request: Request) =>
  handle(request, "staff", "import", async ({ admin, userId, body }) => {
    const csv = typeof body.csv === "string" ? body.csv : "";
    if (!csv.trim()) return problem("Choose a CSV file first.");
    if (csv.length > MAX_CHARS) return problem("That file is too large. Split it and import the parts.");
    const list = typeof body.list === "string" ? body.list.replace(/\s+/g, " ").trim().slice(0, 80) : "";
    if (!list) return problem("Give the list a name.");
    const [headers, ...rows] = parseCsv(csv);
    const mapping = cleanMapping(body.mapping, headers?.length ?? 0);
    if (mapping.email === undefined && mapping.phone === undefined) return problem("Choose the column with the email address or the phone number.");
    if (!rows.length) return problem("The file has no rows under its headings.");
    return importProspects(admin, rows.map((r) => toProspect(rowToProspect(r, mapping))), { source: "csv", listName: list, tags: readTags(body.tags), fileName: typeof body.file_name === "string" ? body.file_name : null, by: userId });
  });
