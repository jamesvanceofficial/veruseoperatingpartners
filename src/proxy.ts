import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { AI_ROUTES, CASE_STUDY_ROUTES, SERVICE_ROUTES } from "@/modules/marketing/routes";

const PUBLIC_PATHS = [
  "/login",
  "/reset-password",
  "/update-password",
  "/scan",
  "/start",
  "/assessment",
  // Stage 31 — the public proposal share link, same pattern as /assessment.
  "/proposal",
  // Stage 18 — the public marketing site.
  "/what-we-do",
  "/the-assessment",
  "/builds",
  "/systems-and-support",
  // Stage 38 — the Services page.
  "/services",
  // Stage 42 — the AI section and the service pages.
  ...AI_ROUTES,
  ...SERVICE_ROUTES,
  "/case-studies",
  ...CASE_STUDY_ROUTES,
  "/about",
  "/contact",
  // Stage 50 — booking a call, changing one, and the stop-email link.
  "/book",
  "/call",
  "/stop",
  // Stage 51 — the "did the call happen?" buttons in James's email.
  "/answer",
  // Stage 27 — static marketing imagery (product screenshots, photography)
  // under public/images/, referenced by plain <img> tags on public pages;
  // the middleware matcher only skips _next/static, not public/, so these
  // need an explicit allow like every other public asset path here.
  "/images",
  "/videos",
];

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabasePublishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !supabasePublishableKey) return response;

  const supabase = createServerClient(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  // Stage 18 — the SEO routes (sitemap.xml, robots.txt, and /og, the share
  // image) must stay reachable by crawlers/unfurlers with no session, same
  // as any other public path.
  // Stage 27 — the dynamic favicon (/icon, same cache-busting hash suffix
  // pattern) needs the same treatment: every browser tab request for it
  // arrives with no session.
  const isMetadataPath = pathname === "/sitemap.xml" || pathname === "/robots.txt" || pathname === "/og" || pathname.startsWith("/icon");
  const isPublicPath = pathname === "/" || isMetadataPath || PUBLIC_PATHS.some((p) => pathname.startsWith(p));

  // Stage 54 — signed out, the Marketing section doesn't exist: a plain "not found", not a login prompt.
  if (!user && /^\/marketing(\/|$)/.test(pathname)) return NextResponse.rewrite(new URL("/not-found-page", request.url), { status: 404 });

  if (!user && !isPublicPath) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (user && pathname === "/login") {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api).*)"],
};
