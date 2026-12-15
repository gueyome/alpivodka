/**
 * Trade contact endpoint for Cloudflare Pages.
 *
 * POST /api/contact
 * Env (Pages → Settings → Environment variables):
 *   RESEND_API_KEY   required to send. When it is missing the handler
 *                    returns 503 { ok:false, error:"unconfigured" } and
 *                    the page shows the mailto fallback.
 *   CONTACT_TO       optional, default contact@alpivodka.com
 *                    Until a domain is verified in Resend, this must be
 *                    the email address of the Resend account.
 *   CONTACT_FROM     optional, default "Alpi Vodka <onboarding@resend.dev>"
 *
 * A direct-upload deploy must include this functions/ directory.
 */

const EMAIL = "contact@alpivodka.com";
const SUBJECT = "[Alpi Vodka B2B]";
const MAX_BODY = 30000;

const PROFILES = {
  distributor: "Distributeur",
  retail: "Grande distribution",
  caviste: "Caviste",
  club: "Club & CHR",
  press: "Concours & Presse",
  other: "Autre"
};

const LIMITS = {
  name: 120,
  company: 160,
  email: 160,
  phone: 40,
  message: 5000
};

function json(data, status) {
  return new Response(JSON.stringify(data), {
    status: status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff"
    }
  });
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function oneLine(value, max) {
  return String(value || "")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function messageText(value) {
  return String(value || "")
    .replace(/\r\n/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, LIMITS.message);
}

function validEmail(value) {
  if (!value || value.length > LIMITS.email) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function field(raw, keys) {
  for (let i = 0; i < keys.length; i += 1) {
    const value = raw[keys[i]];
    if (typeof value === "string") return value;
  }
  return "";
}

export function parseSubmission(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "invalid" };
  }
  const honey = field(raw, ["_honey", "honey"]);
  if (honey.trim()) return { ok: true, spam: true };

  const name = oneLine(field(raw, ["Nom", "name"]), LIMITS.name);
  const company = oneLine(field(raw, ["Société", "Societe", "company"]), LIMITS.company);
  const profile = oneLine(field(raw, ["Profil", "profile"]), 40);
  const email = oneLine(field(raw, ["email", "Email"]), LIMITS.email);
  const phone = oneLine(field(raw, ["Téléphone", "Telephone", "phone"]), LIMITS.phone);
  const message = messageText(field(raw, ["Message", "message"]));
  const language = oneLine(field(raw, ["Langue", "language"]), 40);

  if (!name || !company || !message || !validEmail(email) || !Object.prototype.hasOwnProperty.call(PROFILES, profile)) {
    return { ok: false, error: "invalid" };
  }

  return {
    ok: true,
    spam: false,
    lead: {
      name: name,
      company: company,
      profile: profile,
      profileLabel: PROFILES[profile],
      email: email,
      phone: phone,
      message: message,
      language: language === "English" ? "English" : "Français"
    }
  };
}

export function leadText(lead) {
  const lines = [
    "Nom: " + lead.name,
    "Société: " + lead.company,
    "Profil: " + lead.profileLabel,
    "E-mail: " + lead.email
  ];
  if (lead.phone) lines.push("Téléphone: " + lead.phone);
  lines.push("Langue du site: " + lead.language, "", lead.message);
  return lines.join("\n");
}

function mailtoFor(lead) {
  let body = leadText(lead);
  if (body.length > 1800) body = body.slice(0, 1799) + "…";
  return "mailto:" + EMAIL + "?subject=" + encodeURIComponent(SUBJECT) + "&body=" + encodeURIComponent(body);
}

function wantsJson(request) {
  const type = (request.headers.get("Content-Type") || "").toLowerCase();
  if (type.includes("application/json")) return true;
  const accept = (request.headers.get("Accept") || "").toLowerCase();
  return accept.includes("application/json") && !accept.includes("text/html");
}

function originAllowed(request) {
  const origin = request.headers.get("Origin");
  if (!origin || origin === "null") return !origin;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch (error) {
    return false;
  }
}

function htmlPage(status, headingFr, textFr, headingEn, textEn, mailto) {
  const mail = mailto
    ? '<p><a href="' + escapeHtml(mailto) + '">contact@alpivodka.com</a></p>'
    : '<p><a href="mailto:' + EMAIL + '">contact@alpivodka.com</a></p>';
  const body = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>${escapeHtml(headingFr)} — Alpi Vodka</title>
  <style>
    body { margin: 0; background: #000; color: #fff; font-family: "Helvetica Neue", Helvetica, Arial, sans-serif; line-height: 1.5; }
    main { width: min(40rem, calc(100% - 2.5rem)); margin: 8vh auto 3rem; }
    h1 { font-family: Georgia, "Times New Roman", serif; font-weight: 400; font-size: clamp(2.4rem, 7vw, 4rem); line-height: 1; }
    a { color: #fff; }
    .en { color: rgba(255,255,255,0.72); }
    .evin { margin-top: 2rem; font-size: 0.85rem; color: rgba(255,255,255,0.68); }
  </style>
</head>
<body>
  <main>
    <h1>${escapeHtml(headingFr)}</h1>
    <p>${escapeHtml(textFr)}</p>
    <!--email_off-->${mail}<!--/email_off-->
    <h2 class="en">${escapeHtml(headingEn)}</h2>
    <p class="en">${escapeHtml(textEn)}</p>
    <p><a href="/">Retour à l'accueil · Back to the homepage</a></p>
    <p class="evin">L'abus d'alcool est dangereux pour la santé, à consommer avec modération.<br>Alcohol abuse is dangerous to your health. Please drink in moderation.</p>
  </main>
</body>
</html>`;
  return new Response(body, {
    status: status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff"
    }
  });
}

function respond(request, data, status, html) {
  if (wantsJson(request)) return json(data, status);
  return html;
}

async function readBody(request) {
  const type = (request.headers.get("Content-Type") || "").toLowerCase();
  const declared = Number(request.headers.get("Content-Length") || "0");
  if (Number.isFinite(declared) && declared > MAX_BODY) return { error: "invalid" };

  if (type.includes("application/json")) {
    const text = await request.text();
    if (text.length > MAX_BODY) return { error: "invalid" };
    try {
      return { data: JSON.parse(text) };
    } catch (error) {
      return { error: "invalid" };
    }
  }

  if (
    type.includes("application/x-www-form-urlencoded") ||
    type.includes("multipart/form-data") ||
    type === ""
  ) {
    try {
      const form = await request.formData();
      const data = {};
      for (const [key, value] of form.entries()) {
        if (typeof value !== "string") continue;
        if (Object.keys(data).length >= 24) break;
        data[key] = value;
      }
      return { data: data };
    } catch (error) {
      return { error: "invalid" };
    }
  }

  return { error: "invalid" };
}

async function sendWithResend(env, lead) {
  const apiKey = typeof env.RESEND_API_KEY === "string" ? env.RESEND_API_KEY.trim() : "";
  if (!apiKey) return { ok: false, error: "unconfigured" };

  const from = (typeof env.CONTACT_FROM === "string" && env.CONTACT_FROM.trim())
    ? env.CONTACT_FROM.trim()
    : "Alpi Vodka <onboarding@resend.dev>";
  const to = (typeof env.CONTACT_TO === "string" && env.CONTACT_TO.trim())
    ? env.CONTACT_TO.trim()
    : EMAIL;

  const controller = new AbortController();
  const timer = setTimeout(function () { controller.abort(); }, 12000);
  try {
    const upstream = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
        "User-Agent": "AlpiVodka-Contact/1.0"
      },
      body: JSON.stringify({
        from: from,
        to: [to],
        reply_to: lead.email,
        subject: SUBJECT,
        text: leadText(lead)
      }),
      signal: controller.signal
    });
    if (!upstream.ok) return { ok: false, error: "upstream" };
    return { ok: true };
  } catch (error) {
    return { ok: false, error: "upstream" };
  } finally {
    clearTimeout(timer);
  }
}

export async function onRequest(context) {
  const request = context.request;
  if (request.method !== "POST") {
    return json({ ok: false, error: "method" }, 405);
  }
  if (!originAllowed(request)) {
    return respond(
      request,
      { ok: false, error: "origin" },
      403,
      htmlPage(403, "Envoi refusé", "Ouvrez le formulaire sur le site pour écrire.", "Not sent", "Open the form on the site to write to us.", "")
    );
  }

  const body = await readBody(request);
  if (body.error) {
    return respond(
      request,
      { ok: false, error: "invalid" },
      400,
      htmlPage(400, "Message incomplet", "Vérifiez les champs et réessayez, ou écrivez-nous directement.", "Incomplete message", "Check the fields and try again, or write to us directly.", "mailto:" + EMAIL + "?subject=" + encodeURIComponent(SUBJECT))
    );
  }

  const parsed = parseSubmission(body.data);
  if (!parsed.ok) {
    return respond(
      request,
      { ok: false, error: "invalid" },
      400,
      htmlPage(400, "Message incomplet", "Vérifiez les champs et réessayez, ou écrivez-nous directement.", "Incomplete message", "Check the fields and try again, or write to us directly.", "mailto:" + EMAIL + "?subject=" + encodeURIComponent(SUBJECT))
    );
  }
  if (parsed.spam) {
    return respond(
      request,
      { ok: true },
      200,
      htmlPage(200, "Message envoyé", "Merci. Nous vous répondrons si votre message nous est parvenu.", "Message sent", "Thank you. We will reply if your message reached us.", "")
    );
  }

  const sent = await sendWithResend(context.env || {}, parsed.lead);
  if (sent.ok) {
    return respond(
      request,
      { ok: true },
      200,
      htmlPage(200, "Message envoyé", "Merci. Nous vous répondrons à l'adresse indiquée.", "Message sent", "Thank you. We will reply to the address you gave.", "")
    );
  }

  const mailto = mailtoFor(parsed.lead);
  const unconfigured = sent.error === "unconfigured";
  return respond(
    request,
    { ok: false, error: sent.error },
    unconfigured ? 503 : 502,
    htmlPage(
      unconfigured ? 503 : 502,
      "L'envoi n'a pas abouti",
      "Vous pouvez nous écrire directement. Le message ci-dessous est repris dans le lien.",
      "The message could not be sent",
      "You can write to us directly. The link below includes your message.",
      mailto
    )
  );
}
