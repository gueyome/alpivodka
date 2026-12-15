/**
 * Hostname redirects for the Pages project.
 * Cloudflare Pages `_redirects` cannot match on hostname (domain-level
 * redirects are unsupported). www.alpivodka.com and the exact project host
 * alpivodka.pages.dev go to the apex, path and query kept. Preview hosts
 * (*.alpivodka.pages.dev, such as main. or a deployment hash) are not
 * redirected; they are marked noindex. If www never reaches Pages, this
 * file does not run for that host — use a zone Redirect Rule instead
 * (see the README).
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

export async function onRequest(context) {
  const url = new URL(context.request.url);
  const preview = isPreviewHost(url.hostname);
  if (url.hostname === "www.alpivodka.com" || url.hostname === "alpivodka.pages.dev") {
    url.hostname = "alpivodka.com";
    url.protocol = "https:";
    return Response.redirect(url.toString(), 301);
  }
  // pages dev serves the project directory, so /functions/*.js would otherwise
  // be a public static file. The compiled routes stay at /api/contact.
  if (url.pathname === "/functions" || url.pathname.startsWith("/functions/")) {
    const missing = new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
    return preview ? withNoindex(missing) : missing;
  }
  const response = await context.next();
  return preview ? withNoindex(response) : response;
}
