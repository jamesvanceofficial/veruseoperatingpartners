// Server-only. Replies that arrive at the receiving address Resend gives an
// account. The Resend account is shared with other projects, so only mail
// addressed to our own reply address is ever opened.
import type { SupabaseClient } from "@supabase/supabase-js";
import { Resend } from "resend";
import { getLatestLeadByEmail } from "@/modules/automation/leads";
import { isQualified } from "@/modules/qualify/rules";
import { getProspect, markReplied } from "@/modules/outreach/state";
import type { Deps } from "./brain";
import { answerMail } from "./emails";
import { channelError } from "./limits";
import { leadSourceName } from "./source";
import { addMessage, getForLead, startConversation, tellOwner } from "./store";

export type Mail = { id: string; from: string; to: string[]; subject: string; text: string; automatic: boolean; at: string };
/** Tests hand in their own. */
export type Mailbox = { list: () => Promise<{ id: string; to: string[]; at: string }[]>; read: (id: string) => Promise<Mail> };

const address = (raw: string) => (raw.match(/<([^<>]+)>/)?.[1] ?? raw).trim().toLowerCase();

export function resendMailbox(): Mailbox | null {
  const key = process.env.RESEND_API_KEY;
  if (!key) return null;
  const { receiving } = new Resend(key).emails;
  return {
    async list() {
      const { data, error } = await receiving.list({ limit: 100 });
      if (error || !data) throw new Error(error?.message ?? "Resend gave no answer");
      return data.data.map((m) => ({ id: m.id, to: m.to, at: m.created_at }));
    },
    async read(id) {
      const { data, error } = await receiving.get(id);
      if (error || !data) throw new Error(error?.message ?? "Resend gave no answer");
      const headers = Object.fromEntries(Object.entries(data.headers ?? {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
      const from = address(data.from);
      return { id, from, to: data.to, subject: data.subject ?? "", text: data.text ?? (data.html ?? "").replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, " "), automatic: (headers["auto-submitted"] ?? "no") !== "no" || /bulk|auto_reply|junk/i.test(headers.precedence ?? "") || /^(mailer-daemon|postmaster|no-?reply)@/.test(from), at: data.created_at };
    },
  };
}

/** Their own words, without the email they answered under it. */
export function ownWords(text: string): string {
  const lines = text.replace(/\r/g, "").split("\n");
  const cut = lines.findIndex((l, i) => /^\s*(On .{5,200} wrote:|-{2,}\s*Original Message|From:\s|_{10,}|Sent from my )/i.test(l) || (/^\s*On .{5,}/i.test(l) && /wrote:\s*$/i.test(lines[i + 1] ?? "")));
  return (cut >= 0 ? lines.slice(0, cut) : lines).filter((l) => !/^\s*>/.test(l)).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Reads what arrived since the last look, oldest first. Stops at the first one that fails, so none is skipped. */
export async function readReplies(admin: SupabaseClient, deps: Deps, box: Mailbox | null = resendMailbox()): Promise<number> {
  const { reply_address: ours, replies_checked_at: since } = deps.settings;
  if (!ours || !box) return 0;
  let done = 0;
  try {
    const fresh = (await box.list()).filter((m) => m.to.some((t) => address(t) === ours) && Date.parse(m.at) > Date.parse(since ?? "1970-01-01")).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    for (const m of fresh) {
      await takeMail(admin, deps, await box.read(m.id));
      // One that really arrived proves the address works: from now on it is the reply-to.
      await admin.from("assistant_settings").update({ replies_checked_at: m.at, ...(deps.settings.reply_address_ok_at ? {} : { reply_address_ok_at: new Date().toISOString() }) }).eq("id", 1);
      done++;
    }
  } catch (err) {
    await channelError(admin, "Email replies", `Replies couldn't be read: ${err instanceof Error ? err.message : "unknown problem"}`);
  }
  return done;
}

export async function takeMail(admin: SupabaseClient, deps: Deps, mail: Mail): Promise<void> {
  if (mail.automatic) return;
  const text = ownWords(mail.text) || mail.subject || "(no words)";
  const prospect = await getProspect(admin, { email: mail.from });
  if (prospect) await markReplied(admin, prospect, text, true);
  const lead = await getLatestLeadByEmail(admin, mail.from);
  if (!lead) {
    if (!prospect) await tellOwner(admin, `assistant-mail-${mail.id}`, `Email from ${mail.from}`, ["Someone COMPASS doesn't know wrote to the reply address:", text.slice(0, 3000)], null);
    return;
  }
  const c = (await getForLead(admin, lead.id, "email")) ?? (await startConversation(admin, "email", { lead_id: lead.id, org_id: lead.org_id, verified: true, can_book: isQualified(lead.business_role) !== false, source: await leadSourceName(admin, lead) }));
  if (!(await addMessage(admin, c, "lead", text, { provider_id: mail.id }))) return;
  await answerMail(admin, deps, c, lead);
}
