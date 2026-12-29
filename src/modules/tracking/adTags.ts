// Browser only. The optional Meta Pixel and Google tag. Nothing is loaded
// unless its ID is filled in under COMPASS Settings.

export type AdTagIds = { metaPixelId: string | null; googleTagId: string | null };
type AdEvent = "lead" | "booking";
type Fbq = ((...args: unknown[]) => void) & { callMethod?: (...a: unknown[]) => void; queue: unknown[]; loaded?: boolean; version?: string; push?: unknown; disablePushState?: boolean };
type AdWindow = Window & { fbq?: Fbq; _fbq?: Fbq; dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void };

const META: Record<AdEvent, string> = { lead: "Lead", booking: "Schedule" };
const GOOGLE: Record<AdEvent, string> = { lead: "generate_lead", booking: "book_call" };

let loaded: AdTagIds | null = null;
let waiting: AdEvent[] = [];

function addScript(src: string) {
  const s = document.createElement("script");
  s.async = true;
  s.src = src;
  document.head.appendChild(s);
}

function fire(event: AdEvent) {
  const w = window as AdWindow;
  if (loaded?.metaPixelId) w.fbq?.("track", META[event]);
  if (loaded?.googleTagId) w.gtag?.("event", GOOGLE[event]);
}

/** Loads whichever tags are set (once), reports the page view, and sends any event that was waiting. */
export function applyAdTags(ids: AdTagIds, newPage: boolean): void {
  const w = window as AdWindow;
  if (!loaded) {
    loaded = ids;
    if (ids.metaPixelId) {
      const fbq = ((...args: unknown[]) => (fbq.callMethod ? fbq.callMethod(...args) : fbq.queue.push(args))) as Fbq;
      fbq.queue = [];
      fbq.loaded = true;
      fbq.version = "2.0";
      fbq.push = fbq;
      // Page views are sent by hand below, so a private link's address is never reported.
      fbq.disablePushState = true;
      w.fbq = w._fbq = fbq;
      addScript("https://connect.facebook.net/en_US/fbevents.js");
      // Stage 53 — no automatic events: Meta's automatic button-click event reports
      // each clicked link's full address, which would carry a private link
      // (/book/<token>, /call/<token>) out to Meta. Only the events sent here go.
      fbq("set", "autoConfig", false, ids.metaPixelId);
      fbq("init", ids.metaPixelId);
      fbq("track", "PageView");
    }
    if (ids.googleTagId) {
      w.dataLayer = w.dataLayer ?? [];
      w.gtag = function gtag() {
        // gtag.js reads the arguments object itself, not an array.
        // eslint-disable-next-line prefer-rest-params
        w.dataLayer!.push(arguments);
      };
      addScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ids.googleTagId)}`);
      w.gtag("js", new Date());
      w.gtag("config", ids.googleTagId);
    }
  } else if (newPage && loaded.metaPixelId) {
    w.fbq?.("track", "PageView");
  }
  for (const event of waiting) fire(event);
  waiting = [];
}

/**
 * Stage 61 — the only way a lead is ever reported. `newLead` is the server's
 * answer for the form just sent. Anything but a plain yes sends nothing: not
 * qualified, never asked, waiting for review, or already a lead (Stage 62).
 */
export function reportLead(newLead: unknown): void {
  if (newLead === true) trackAdEvent("lead");
}

/** Reports a lead or a booking to whichever tags are on. Does nothing when both are off. */
function trackAdEvent(event: AdEvent): void {
  if (loaded) fire(event);
  else waiting.push(event);
}

export const reportBooking = (): void => trackAdEvent("booking");
