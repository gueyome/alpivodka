/**
 * Hostname redirect for the Pages project.
 * Cloudflare Pages `_redirects` cannot match on hostname (domain-level
 * redirects are unsupported). When www.alpivodka.com is served by this
 * project, send it to the apex. If www never reaches Pages, this file
 * does not run — use a zone Redirect Rule instead (see the README).
 */
export async function onRequest(context) {
  const url = new URL(context.request.url);
  if (url.hostname === "www.alpivodka.com") {
    url.hostname = "alpivodka.com";
    url.protocol = "https:";
    return Response.redirect(url.toString(), 301);
  }
  // pages dev serves the project directory, so /functions/*.js would otherwise
  // be a public static file. The compiled routes stay at /api/contact.
  if (url.pathname === "/functions" || url.pathname.startsWith("/functions/")) {
    return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
  }
  return context.next();
}
