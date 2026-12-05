import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse, type NextRequest } from "next/server";

import {
  HOME_PATH,
  LANDING_PATH,
  redirectsSignedOutVisitor,
} from "@/lib/routeAccess";

function urlFor(request: NextRequest, pathname: string) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  return url;
}

export default clerkMiddleware(async (auth, request) => {
  const { pathname } = request.nextUrl;

  if (pathname === LANDING_PATH) {
    return NextResponse.redirect(urlFor(request, HOME_PATH));
  }

  const { isAuthenticated } = await auth();
  if (isAuthenticated) return NextResponse.next();

  if (pathname === HOME_PATH) {
    return NextResponse.rewrite(urlFor(request, LANDING_PATH));
  }

  if (redirectsSignedOutVisitor(pathname)) {
    return NextResponse.redirect(urlFor(request, HOME_PATH));
  }

  return NextResponse.next();
});

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
    "/__clerk/(.*)",
  ],
};
