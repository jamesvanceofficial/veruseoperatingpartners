// Server-only. The email service outreach goes out through.
//
// There is none yet, on purpose (Stage 64, decided by James): Resend, which
// carries every other COMPASS email, forbids cold outreach in its terms and
// can close the account over it. So nothing here talks to Resend, and no
// domain, DNS record or webhook for outreach was made there. To connect a
// service that allows it, write one object of this shape and return it from
// outreachProvider(); launching, sending, replies, bounces and the pause rule
// already work against it.

export type OutreachMail = { to: string; subject: string; text: string; replyTo: string | null; headers: Record<string, string>; /** The same for every retry of one email. */ idempotencyKey: string };
export type ProviderEvent =
  | { type: "delivered"; providerId: string }
  | { type: "bounced"; providerId: string; permanent: boolean; detail: string }
  | { type: "complained"; providerId: string }
  | { type: "unsubscribed"; email: string }
  | { type: "replied"; email: string; text: string };

export type DomainState = { name: string; verified: boolean; records: { type: string; name: string; value: string; verified: boolean }[] };

export type OutreachProvider = {
  name: string;
  /** The subdomain used only for outreach, and the DNS records it needs. */
  domain(): Promise<DomainState>;
  /** From James Vance, VERUS Operating Partners, on that subdomain. Throws when it wasn't accepted. */
  send(mail: OutreachMail): Promise<{ id: string }>;
  /** Checks the service's own signature. Null: this call didn't come from it. */
  readEvents(headers: Headers, rawBody: string): Promise<ProviderEvent[] | null>;
};

export function outreachProvider(): OutreachProvider | null {
  return null;
}

export const NO_PROVIDER = "Sending is locked. Resend, which sends all other COMPASS email, doesn't allow cold outreach, so this needs an email service that does. None is connected yet.";

/** Why nothing may be sent, or null. Checked before a launch and again before every single email. */
export async function sendingLock(provider: OutreachProvider | null): Promise<string | null> {
  if (!provider) return NO_PROVIDER;
  try {
    const domain = await provider.domain();
    return domain.verified ? null : `Sending is locked until the DNS records of ${domain.name} are verified.`;
  } catch {
    return `Sending is locked: ${provider.name} couldn't be reached to check the sending domain.`;
  }
}
