/**
 * Hostname redirects and private-path blocking for the Pages project.
 * Cloudflare Pages `_redirects` cannot match on hostname (domain-level
 * redirects are unsupported). www.alpivodka.com and the exact project host
 * alpivodka.pages.dev go to the apex, path and query kept. Preview hosts
 * (*.alpivodka.pages.dev, such as main. or a deployment hash) are not
 * redirected; they are marked noindex. If www never reaches Pages, this
 * file does not run for that host — use a zone Redirect Rule instead
 * (see the README).
 *
 * Repository files (README, tests, scripts, dotfiles, root package.json)
 * are not in the filtered upload, but the Pages asset cache can still
 * answer 200 for them when next() runs. Those paths return 404 here,
 * before next(), so the cache is never consulted. There is no
 * _routes.json: root middleware is mounted at /*, so production invokes
 * this function for static assets as well. Do not add a _routes.json
 * exclude that skips these paths.
 */
function isPreviewHost(hostname) {
  return hostname.endsWith(".alpivodka.pages.dev");
}

function withNoindex(response) {
  const headers = new Headers(response.headers);
  headers.set("X-Robots-Tag", "noindex");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

const FALLBACK_404 = "<!DOCTYPE html><title>404</title><p>Page introuvable.</p>";

function normalizedPathname(url) {
  let pathname = url.pathname;
  for (let i = 0; i < 2; i++) {
    try {
      const decoded = decodeURIComponent(pathname);
      if (decoded === pathname) break;
      pathname = decoded;
    } catch {
      break;
    }
  }
  const segments = [];
  for (const segment of pathname.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      segments.pop();
      continue;
    }
    segments.push(segment.toLowerCase());
  }
  return "/" + segments.join("/");
}

function isFunctionsPath(pathname) {
  return pathname === "/functions" || pathname.startsWith("/functions/");
}

function isRepoPath(pathname) {
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length === 0) return false;
  if (segments[0] !== ".well-known" && segments.some((segment) => segment.startsWith("."))) {
    return true;
  }
  if (segments[0] === "test" || segments[0] === "scripts") return true;
  if (segments.length === 1) {
    const name = segments[0];
    if (name.endsWith(".md")) return true;
    if (name.startsWith("package") && name.endsWith(".json")) return true;
  }
  return false;
}

async function siteNotFound(context, url) {
  const headers = {
    "cache-control": "no-store",
    "content-type": "text/html; charset=utf-8"
  };
  const assets = context.env && context.env.ASSETS;
  if (assets && typeof assets.fetch === "function") {
    try {
      const page = await assets.fetch(new URL("/404.html", url));
      if (page && page.ok) {
        const type = page.headers.get("content-type");
        if (type) headers["content-type"] = type;
        return new Response(page.body, { status: 404, headers });
      }
    } catch {
      // ASSETS is missing at runtime, or the 404 page could not be read.
    }
  }
  return new Response(FALLBACK_404, { status: 404, headers });
}

export async function onRequest(context) {
  const url = new URL(context.request.url);
  const preview = isPreviewHost(url.hostname);
  if (url.hostname === "www.alpivodka.com" || url.hostname === "alpivodka.pages.dev") {
    url.hostname = "alpivodka.com";
    url.protocol = "https:";
    return Response.redirect(url.toString(), 301);
  }
  const pathname = normalizedPathname(url);
  // pages dev serves the project directory, so /functions/*.js would otherwise
  // be a public static file. The compiled routes stay at /api/contact.
  if (isFunctionsPath(pathname)) {
    const missing = new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
    return preview ? withNoindex(missing) : missing;
  }
  // Do not call next(): that falls through to the asset cache, which can
  // still serve a file removed from the current deployment.
  if (isRepoPath(pathname)) {
    const missing = await siteNotFound(context, url);
    return preview ? withNoindex(missing) : missing;
  }
  const response = await context.next();
  return preview ? withNoindex(response) : response;
}
