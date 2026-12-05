export const HOME_PATH = "/";
export const LANDING_PATH = "/landing";

const PUBLIC_ROUTES = ["/privacy", "/opengraph-image", "/api/cron"];
const SELF_GUARDED_PREFIXES = ["/api", "/relay", "/.well-known", "/__clerk"];
const SELF_GUARDED_FILES = ["/robots.txt", "/sitemap.xml", "/llms.txt"];

function underPrefix(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function isPublicRoute(pathname: string) {
  return (
    pathname === HOME_PATH ||
    PUBLIC_ROUTES.some((prefix) => underPrefix(pathname, prefix))
  );
}

export function redirectsSignedOutVisitor(pathname: string) {
  if (isPublicRoute(pathname)) return false;
  if (SELF_GUARDED_FILES.includes(pathname)) return false;
  return !SELF_GUARDED_PREFIXES.some((prefix) => underPrefix(pathname, prefix));
}
