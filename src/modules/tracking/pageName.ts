// Pure. What a page of the public site is called, for the screens that would otherwise show its address.
import { PLATFORMS } from "@/modules/marketing/home/platforms";

const NAMES: Record<string, string> = {
  "/": "Home", "/start": "Start page", "/scan": "Free assessment", "/book": "Booking page", "/call": "Change a booked call", "/contact": "Contact", "/contact/thank-you": "Thank you page", "/the-assessment": "The full Business Assessment",
  "/builds": "Build packages", "/systems-and-support": "Systems and support", "/ai": "AI", "/services/seo": "SEO", "/about": "About James",
};
export function pageName(path: string): string {
  const platform = /^\/case-studies\/(.+)$/.exec(path)?.[1];
  if (platform) return `Case study: ${PLATFORMS.find((p) => p.slug === platform)?.name ?? platform.replace(/-/g, " ")}`;
  if (NAMES[path]) return NAMES[path];
  const words = (path.split("/").pop() ?? "").replace(/-/g, " ").replace(/^ai\b/, "AI");
  return words ? words[0].toUpperCase() + words.slice(1) : path;
}
