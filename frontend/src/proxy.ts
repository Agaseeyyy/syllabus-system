import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  // 1. Get the session cookie from the request
  const sessionToken =
    request.cookies.get("better-auth.session_token")?.value ??
    request.cookies.get("__Secure-better-auth.session_token")?.value;

  const isAuthenticated = !!sessionToken;
  // Note: For maximum security, you might want to validate this token
  // against your DB here, but checking the cookie existence is usually
  // sufficient for a basic redirect logic.

  const { pathname } = request.nextUrl;

  const isAuthPage = pathname.startsWith("/login");
  const isProtectedRoute =
    pathname.startsWith("/instructors") || pathname.startsWith("/dashboard");

  // 2. Redirect Logic
  if (isProtectedRoute && !isAuthenticated) {
    // User is NOT logged in but trying to access protected route
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  if (isAuthPage && isAuthenticated) {
    // User IS logged in but trying to access login page
    const dashboardUrl = new URL("/instructors/dashboard", request.url);
    return NextResponse.redirect(dashboardUrl);
  }

  return NextResponse.next();
}

// 3. Match only specific paths
export const config = {
  matcher: ["/instructors/:path*", "/login", "/dashboard/:path*"],
};
