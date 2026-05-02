import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { APP_BRAND_NAME } from "@/lib/branding";

const DEFAULT_PAGE_NAME = "Home";
const TITLE_PREFIX = `${APP_BRAND_NAME} | `;

const PAGE_NAMES: Record<string, string> = {
  "/": "Home",
  "/login": "Login",
  "/signup": "Sign Up",
  "/requests": "My Requests",
  "/requests/new": "New Request",
  "/profile": "Profile",
};

const setMetaContent = (selector: string, content: string) => {
  const meta = document.querySelector(selector);
  if (meta) {
    meta.setAttribute("content", content);
  }
};

const getPageName = (pathname: string) => {
  if (pathname.startsWith("/requests/") && pathname !== "/requests/new") {
    const routeId = pathname.split("/")[2];
    return `Request ${routeId || "Details"}`;
  }
  return PAGE_NAMES[pathname] ?? DEFAULT_PAGE_NAME;
};

export function usePageTitle() {
  const location = useLocation();

  useEffect(() => {
    const pageName = getPageName(location.pathname);
    const fullTitle = `${TITLE_PREFIX}${pageName}`;

    document.title = fullTitle;
    setMetaContent('meta[property="og:title"]', fullTitle);
    setMetaContent('meta[name="twitter:title"]', fullTitle);
  }, [location.pathname]);
}
