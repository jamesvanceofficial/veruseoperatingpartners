// Server-only. Stage 76: "Connect an AI", once. The screen, the text on the clipboard and the PDF are made from these blocks.
// It is never given a key: it only ever says YOUR_KEY.
import { inputSchema } from "../operations";
import type { AiConnection } from "./connections";
import { AI_LIMITS_TEXT, AI_MAX_BYTES } from "./call";
import { AI_OPERATIONS, type AiOperation } from "./operations";
import { MAX_PEOPLE, PERSON_FIELDS } from "./people";

export type Block = { kind: "h1"; text: string } | { kind: "h2"; text: string } | { kind: "p"; text: string } | { kind: "code"; text: string } | { kind: "fields"; rows: { name: string; about: string }[] };
const KEY = "YOUR_KEY";
const json = (v: unknown) => JSON.stringify(v, null, 2);
const h1 = (text: string): Block => ({ kind: "h1", text });
const h2 = (text: string): Block => ({ kind: "h2", text });
const p = (text: string): Block => ({ kind: "p", text });
const code = (text: string): Block => ({ kind: "code", text });

function operation(o: AiOperation, site: string): Block[] {
  const { properties, required = [] } = inputSchema(o) as { properties: Record<string, { description?: string; type: string; enum?: string[] }>; required?: string[] };
  const inPath = (k: string) => o.path.includes(`{${k}}`);
  const path = Object.entries(o.example.send).reduce((x, [k, v]) => x.replace(`{${k}}`, String(v)), o.path);
  const rest = Object.entries(o.example.send).filter(([k]) => !inPath(k));
  const query = o.method === "GET" && rest.length ? `?${rest.map(([k, v]) => `${k}=${v}`).join("&")}` : "";
  const rows = Object.entries(properties).map(([name, f]) => ({ name, about: [required.includes(name) ? "Needed." : null, f.description, f.enum ? `One of: ${f.enum.join(", ")}.` : null, inPath(name) ? "Part of the address on the API." : null].filter(Boolean).join(" ") }));
  return [
    h2(`${o.title} (tool: ${o.name})`), p(o.description), ...(rows.length ? [{ kind: "fields" as const, rows }] : []),
    p("With the API:"), code([`${o.method} ${site}/api/v1${path}${query}`, `Authorization: Bearer ${KEY}`, ...(o.method === "GET" ? [] : ["Content-Type: application/json", "", json(Object.fromEntries(rest))])].join("\n")),
    p("What comes back, under data:"), code(json(o.example.back)),
  ];
}

const PHONE_ONLY = { phone: "(937) 555-0102", first_name: "Sam", business_name: "Sample Roofing", state: "Ohio", found_at: "https://sample.example.com", why_fit: "Only a phone number on their page." };

export function connectGuide(c: Pick<AiConnection, "name" | "per_minute" | "per_day" | "warm_leads">, site: string): Block[] {
  const post = { list: "Roofers, Indiana and Ohio", built_for: "Roofers, 2 to 20 people, Indiana and Ohio", people: [{ email: "pat@roofing.example.com", phone: "(937) 555-0100", first_name: "Pat", business_name: "Example Roofing", state: "Ohio", found_at: "https://roofing.example.com/about", why_fit: "Owner-run, one crew." }, PHONE_ONLY] };
  return [
    h1(`How ${c.name} connects to COMPASS`),
    p(`COMPASS is the CRM of VERUS Operating Partners. ${c.name} builds lists of prospects in it. A person at VERUS looks at every list and decides what happens with it. Nothing sent here ever sends anything to anyone.`),
    h1("Three ways in"),
    p("All three use the same key and the same rules. Use whichever your tool supports."),
    { kind: "fields", rows: [{ name: "API address", about: `${site}/api/v1` }, { name: "MCP address", about: `${site}/api/mcp (remote MCP server over HTTP)` }, { name: "Post address", about: `${site}/api/hooks/ai (for tools that can only send data)` }] },
    h1("The key"),
    p(`The key is given to you separately and is not in these instructions. Wherever it says ${KEY}, put the key. Send it as this header with every call:`),
    code(`Authorization: Bearer ${KEY}`),
    p("The post address also takes it as this header:"), code(`X-Api-Key: ${KEY}`),
    p("Never put the key in an address, a list, a note or a message."),
    h1("What to do"),
    p("1. Make a list with create_list and say who it is for."),
    p("2. Check who is known already with check_known, so you don't spend effort on them."),
    p(`3. Add people with add_people, up to ${MAX_PEOPLE} in one call. Send more in more calls.`),
    p("4. Look at my_results later to learn which lists work."),
    p("For every person send the link where you found them (found_at) and one sentence on why they fit (why_fit). Only add real people you found in a public place, with their own work email or phone number."),
    h1("What a person needs"),
    p("A phone number or an email address, or both. Everything else is optional. Somebody with neither is refused, with the reason \"No phone number or email\". Somebody with only a phone number goes on VERUS's call list, so send them too:"),
    code(json(PHONE_ONLY)),
    p("Write phone numbers any common way. They are American unless you give a country code. COMPASS keeps one clean form, and refuses only numbers that can't be real: too short, too long, or one digit over and over."),
    p("COMPASS recognizes somebody by their email, or else by their phone number. Then it adds what it didn't know yet to the person it has, and makes no second one."),
    h1("About a person: the exact field names"),
    { kind: "fields", rows: [...Object.entries(PERSON_FIELDS).map(([name, f]) => ({ name, about: f.description })), { name: "anything else", about: "Kept and shown under Other details, with the name you gave it." }] },
    h1("What comes back when you add people"),
    { kind: "fields", rows: [{ name: "added", about: "How many are new to COMPASS." }, { name: "already_known", about: "How many COMPASS had already. They are on the list now, without a second record." }, { name: "refused", about: "How many were not added." }, { name: "refused_people", about: "Who was refused and why: no phone number or email, a phone number that can't be real, not a valid email address, a shared address like info@, a mail server that doesn't exist, twice in one call, already in COMPASS and not for outreach, or marked do not contact. Don't send them again." }, { name: "not_used", about: "People who came in, without a number or address that wasn't real: what you sent, and why it wasn't used." }, { name: "people", about: "The ID of everyone who is on the list." }] },
    h1("The post address, with an example"),
    p("Send one person, or a batch under people. The list is found by its name among the ones you made; a new name makes a new list."),
    code([`POST ${site}/api/hooks/ai`, `Authorization: Bearer ${KEY}`, "Content-Type: application/json", "", json(post)].join("\n")),
    h1("The MCP address, with an example"),
    p("Add it as a remote MCP server (also called Streamable HTTP) with the header above. The tools below appear by themselves, with the same fields. To set it up in a tool that uses a settings file:"),
    code(json({ mcpServers: { compass: { type: "http", url: `${site}/api/mcp`, headers: { Authorization: `Bearer ${KEY}` } } } })),
    h1("Everything you can do"),
    ...AI_OPERATIONS.filter((o) => !o.warm || c.warm_leads).flatMap((o) => operation(o, site)),
    h1("What you can't do"),
    p(`${AI_LIMITS_TEXT.replace(/^It /, "You ")}${c.warm_leads ? "" : " Adding warm leads is switched off."} Asking for any of it is refused and written in the log.`),
    h1("Limits"),
    p(`${c.per_minute.toLocaleString("en-US")} calls a minute and ${c.per_day.toLocaleString("en-US")} calls a day. Up to ${MAX_PEOPLE} people in one call, and ${Math.round(AI_MAX_BYTES / 1024 / 1024)} MB. Every call is written in a log that VERUS reads.`),
    h1("When something is refused"),
    { kind: "fields", rows: [{ name: "400", about: "Something in the call is wrong. The sentence under error says what." }, { name: "401", about: "The key is missing or no longer works. Ask VERUS for a new one." }, { name: "403", about: "Not something this connection may do, or it is switched off." }, { name: "404", about: "You have no list or person with that ID." }, { name: "409", about: "It can't be done as things are, for example a list name that is taken." }, { name: "429", about: "Over a limit. Wait a minute, or until tomorrow for the daily one." }] },
  ];
}

/** As plain text, for the clipboard. */
export const guideText = (blocks: Block[]): string =>
  blocks.map((b) => (b.kind === "h1" ? `\n${b.text.toUpperCase()}\n` : b.kind === "h2" ? `\n${b.text}\n` : b.kind === "fields" ? b.rows.map((r) => `- ${r.name}: ${r.about}`).join("\n") + "\n" : `${b.text}\n`)).join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
