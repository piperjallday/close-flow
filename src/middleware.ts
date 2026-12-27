import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function middleware(request: NextRequest) {
  const host = request.headers.get("host") || "";
  const pathname = request.nextUrl.pathname;

  // 0. Canonical Domain Redirect: Force *.vercel.app (close-flow-smoky.vercel.app) -> operreach.com
  if (
    host.endsWith(".vercel.app") &&
    process.env.NODE_ENV === "production"
  ) {
    const canonicalUrl = new URL(
      pathname + request.nextUrl.search,
      "https://operreach.com"
    );
    return NextResponse.redirect(canonicalUrl, 308);
  }

  // Fast-path external webhooks, public e-sign API, & TikTok media proxy
  if (
    pathname.startsWith("/api/call-center/") ||
    pathname.startsWith("/api/webhooks/") ||
    pathname.startsWith("/api/leads/tour-prep") ||
    pathname.startsWith("/api/social/tiktok/media") ||
    pathname.startsWith("/api/cron/")
  ) {
    return NextResponse.next();
  }

  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    return supabaseResponse;
  }

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isPublicRoute =
    pathname === "/" ||
    pathname.startsWith("/login") ||
    pathname.startsWith("/auth") ||
    pathname.startsWith("/p") ||
    pathname.startsWith("/valuation") ||
    pathname.startsWith("/guide") ||
    pathname.startsWith("/agreements") ||
    pathname.startsWith("/capture") ||
    pathname.startsWith("/embed") ||
    pathname.startsWith("/privacy") ||
    pathname.startsWith("/terms") ||
    pathname.startsWith("/support") ||
    pathname.startsWith("/api");

  // 1. Unauthenticated visitors trying to access workspace pages -> /login
  if (!user && !isPublicRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  // 2. Authenticated users hitting root "/" go straight to /dashboard (unless ?home=1)
  if (user && pathname === "/" && !request.nextUrl.searchParams.has("home")) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    return NextResponse.redirect(url);
  }

  // 3. Authenticated users clicking Sign In (/login) play the Welcome Transition -> /dashboard
  if (
    user &&
    pathname.startsWith("/login") &&
    !request.nextUrl.searchParams.has("welcome")
  ) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("welcome", "1");
    url.searchParams.set("next", "/dashboard");
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml|mp4|webm)$).*)",
  ],
};