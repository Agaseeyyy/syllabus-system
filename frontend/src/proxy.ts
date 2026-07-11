import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  // Get the session cookie from the request
  const sessionToken =
    request.cookies.get("better-auth.session_token")?.value ??
    request.cookies.get("__Secure-better-auth.session_token")?.value;

  const isAuthenticated = !!sessionToken;

  const { pathname } = request.nextUrl;

  const isAuthPage = pathname.startsWith("/login");
  const isProtectedRoute =
    pathname.startsWith("/instructors") || pathname.startsWith("/dashboard");

  // Redirect Logic
  // if (isProtectedRoute && !isAuthenticated) {
  //   // User is NOT logged in but trying to access protected route
  //   const loginUrl = new URL("/login", request.url);
  //   return NextResponse.redirect(loginUrl);
  // }

  return NextResponse.next();
}

// 3. Match only specific paths
export const config = {
  // matcher: ["/instructors/:path*", "/login", "/dashboard/:path*"],
};
