import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  // Get the session cookie from the request
  const sessionToken =
    request.cookies.get("better-auth.session_token")?.value ??
    request.cookies.get("__Secure-better-auth.session_token")?.value;

  const isAuthenticated = !!sessionToken;

  const { pathname } = request.nextUrl;

  const isProtectedRoute =
    pathname.startsWith("/instructors") ||
    pathname.startsWith("/dean-staff") ||
    pathname.startsWith("/program-chair") ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/dashboard");

  // Redirect Logic
  if (isProtectedRoute && !isAuthenticated) {
    // User is NOT logged in but trying to access protected route
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

// Match all protected role routes and login
export const config = {
  matcher: [
    "/instructors/:path*",
    "/dean-staff/:path*",
    "/program-chair/:path*",
    "/admin/:path*",
    "/dashboard/:path*",
    "/login",
  ],
};

