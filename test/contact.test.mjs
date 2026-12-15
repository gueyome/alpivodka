import assert from "node:assert/strict";
import test from "node:test";
import { onRequest as redirect } from "../functions/_middleware.js";
import { leadText, onRequest as contact, parseSubmission } from "../functions/api/contact.js";

const valid = {
  Nom: "Ada Martin",
  "Société": "Cave Martin",
  Profil: "caviste",
  email: "ada@cave.example",
  "Téléphone": "01 02 03 04 05",
  Message: "Volumes été.\nMerci.",
  Langue: "Français",
  _honey: ""
};

test("parseSubmission accepts a trade enquiry", () => {
  const parsed = parseSubmission(valid);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.spam, false);
  assert.equal(parsed.lead.profileLabel, "Caviste");
  assert.equal(parsed.lead.phone, "01 02 03 04 05");
  assert.match(leadText(parsed.lead), /Cave Martin/);
  assert.match(leadText(parsed.lead), /Volumes été/);
});

test("parseSubmission rejects an unknown profile and a bad email", () => {
  assert.equal(parseSubmission({ ...valid, Profil: "pirate" }).ok, false);
  assert.equal(parseSubmission({ ...valid, email: "not-an-email" }).ok, false);
  assert.equal(parseSubmission({ ...valid, Message: "   " }).ok, false);
  assert.equal(parseSubmission({ ...valid, Nom: "" }).ok, false);
});

test("parseSubmission treats a filled honeypot as spam and keeps the phone optional", () => {
  const spam = parseSubmission({ ...valid, _honey: "http://spam.example" });
  assert.equal(spam.ok, true);
  assert.equal(spam.spam, true);
  const noPhone = parseSubmission({ ...valid, "Téléphone": "" });
  assert.equal(noPhone.lead.phone, "");
  assert.equal(leadText(noPhone.lead).includes("Téléphone"), false);
});

test("parseSubmission strips line breaks from single-line fields", () => {
  const parsed = parseSubmission({ ...valid, Nom: "Ada\nBcc: x" });
  assert.equal(parsed.lead.name, "Ada Bcc: x");
});

test("contact returns 405, 400, 503 and a silent honeypot success", async () => {
  const get = await contact({ request: new Request("https://alpivodka.com/api/contact"), env: {} });
  assert.equal(get.status, 405);

  const bad = await contact({
    request: new Request("https://alpivodka.com/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ ...valid, email: "nope" })
    }),
    env: {}
  });
  assert.equal(bad.status, 400);
  assert.equal((await bad.json()).error, "invalid");

  const open = await contact({
    request: new Request("https://alpivodka.com/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(valid)
    }),
    env: {}
  });
  assert.equal(open.status, 503);
  assert.equal((await open.json()).error, "unconfigured");

  const honey = await contact({
    request: new Request("https://alpivodka.com/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ ...valid, _honey: "bot" })
    }),
    env: { RESEND_API_KEY: "re_should_not_be_used" }
  });
  assert.equal(honey.status, 200);
  assert.equal((await honey.json()).ok, true);
});

test("Resend is called with the default from, to, and the visitor reply_to", async () => {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async function (url, init) {
    calls.push({ url: String(url), body: JSON.parse(init.body) });
    return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
  };
  const request = function () {
    return new Request("https://alpivodka.com/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(valid)
    });
  };
  try {
    const sent = await contact({
      request: request(),
      env: { RESEND_API_KEY: "re_test_key" }
    });
    assert.equal(sent.status, 200);
    assert.equal((await sent.json()).ok, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://api.resend.com/emails");
    assert.equal(calls[0].body.from, "Alpi Vodka <formulaire@alpivodka.com>");
    assert.deepEqual(calls[0].body.to, ["contact@alpivodka.com"]);
    assert.equal(calls[0].body.reply_to, "ada@cave.example");

    const overridden = await contact({
      request: request(),
      env: {
        RESEND_API_KEY: "re_test_key",
        CONTACT_FROM: "Alpi Vodka <desk@alpivodka.com>",
        CONTACT_TO: "trade@alpivodka.com"
      }
    });
    assert.equal(overridden.status, 200);
    assert.equal(calls[1].body.from, "Alpi Vodka <desk@alpivodka.com>");
    assert.deepEqual(calls[1].body.to, ["trade@alpivodka.com"]);
    assert.equal(calls[1].body.reply_to, "ada@cave.example");
  } finally {
    globalThis.fetch = original;
  }
});

test("contact rejects a foreign origin and answers HTML to a form post", async () => {
  const foreign = await contact({
    request: new Request("https://alpivodka.com/api/contact", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Origin: "https://evil.example"
      },
      body: JSON.stringify(valid)
    }),
    env: { RESEND_API_KEY: "re_test" }
  });
  assert.equal(foreign.status, 403);

  const form = await contact({
    request: new Request("https://alpivodka.com/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "text/html" },
      body: new URLSearchParams(valid)
    }),
    env: {}
  });
  assert.equal(form.status, 503);
  assert.match(form.headers.get("content-type"), /text\/html/);
  const html = await form.text();
  assert.match(html, /mailto:contact@alpivodka.com/);
  assert.match(html, /Cave%20Martin/);
  assert.match(html, /email_off/);
});

test("function source paths are not passed through as static files", async () => {
  let called = false;
  const response = await redirect({
    request: new Request("https://alpivodka.com/functions/api/contact.js"),
    async next() {
      called = true;
      return new Response("source", { status: 200 });
    }
  });
  assert.equal(called, false);
  assert.equal(response.status, 404);

  const api = await redirect({
    request: new Request("https://alpivodka.com/api/contact"),
    async next() {
      return new Response("api", { status: 200 });
    }
  });
  assert.equal(api.status, 200);
  assert.equal(await api.text(), "api");
});

test("pages.dev, preview hosts, the apex, and www", async () => {
  const pages = await redirect({
    request: new Request("https://alpivodka.pages.dev/bouteilles?ref=trade"),
    async next() {
      throw new Error("next should not run");
    }
  });
  assert.equal(pages.status, 301);
  assert.equal(pages.headers.get("location"), "https://alpivodka.com/bouteilles?ref=trade");

  for (const host of ["7a874a20.alpivodka.pages.dev", "main.alpivodka.pages.dev"]) {
    let called = false;
    const preview = await redirect({
      request: new Request(`https://${host}/bouteilles?ref=trade`),
      async next() {
        called = true;
        return new Response("preview-page", {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" }
        });
      }
    });
    assert.equal(called, true, host);
    assert.equal(preview.status, 200, host);
    assert.equal(preview.headers.get("location"), null, host);
    assert.equal(preview.headers.get("x-robots-tag"), "noindex", host);
    assert.equal(await preview.text(), "preview-page", host);
  }

  const previewSource = await redirect({
    request: new Request("https://main.alpivodka.pages.dev/functions/api/contact.js"),
    async next() {
      throw new Error("next should not run");
    }
  });
  assert.equal(previewSource.status, 404);
  assert.equal(previewSource.headers.get("x-robots-tag"), "noindex");
  assert.equal(previewSource.headers.get("cache-control"), "no-store");

  const apex = await redirect({
    request: new Request("https://alpivodka.com/bouteilles?ref=trade"),
    async next() {
      return new Response("apex", { status: 200 });
    }
  });
  assert.equal(apex.status, 200);
  assert.equal(apex.headers.get("location"), null);
  assert.equal(apex.headers.get("x-robots-tag"), null);
  assert.equal(await apex.text(), "apex");

  const www = await redirect({
    request: new Request("https://www.alpivodka.com/bouteilles?ref=trade"),
    async next() {
      throw new Error("next should not run");
    }
  });
  assert.equal(www.status, 301);
  assert.equal(www.headers.get("location"), "https://alpivodka.com/bouteilles?ref=trade");
});

test("www requests redirect to the apex and keep the path and query", async () => {
  let called = false;
  const response = await redirect({
    request: new Request("https://www.alpivodka.com/contact?ref=trade#x"),
    async next() {
      called = true;
      return new Response("next");
    }
  });
  assert.equal(called, false);
  assert.equal(response.status, 301);
  assert.equal(response.headers.get("location"), "https://alpivodka.com/contact?ref=trade#x");

  const pass = await redirect({
    request: new Request("https://alpivodka.com/"),
    async next() {
      return new Response("page", { status: 200 });
    }
  });
  assert.equal(pass.status, 200);
  assert.equal(await pass.text(), "page");
});

const SITE_404 = "<!DOCTYPE html><title>404</title><p>Page introuvable.</p>";

function assetEnv(fetch) {
  return {
    ASSETS: {
      async fetch(input) {
        return fetch(input);
      }
    }
  };
}

async function invoke(url, options = {}) {
  let nextCalled = false;
  const assetCalls = [];
  const env = options.env === undefined
    ? assetEnv(async function (input) {
      assetCalls.push(String(input));
      return new Response(SITE_404, {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" }
      });
    })
    : options.env;
  const response = await redirect({
    request: new Request(url),
    env,
    async next() {
      nextCalled = true;
      return new Response("next-asset", { status: 200 });
    }
  });
  return { response, nextCalled, assetCalls };
}

test("removed repository files 404 with no-store and do not call next", async () => {
  const paths = [
    "/README.md",
    "/test/contact.test.mjs",
    "/.assetsignore",
    "/.gitignore",
    "/.nojekyll",
    "/scripts/prepare-deploy.sh",
    "/test"
  ];
  for (const path of paths) {
    const { response, nextCalled, assetCalls } = await invoke(`https://alpivodka.com${path}`);
    assert.equal(nextCalled, false, path);
    assert.equal(response.status, 404, path);
    assert.equal(response.headers.get("cache-control"), "no-store", path);
    assert.equal(response.headers.get("x-robots-tag"), null, path);
    assert.equal(response.headers.get("content-type"), "text/html; charset=utf-8", path);
    assert.equal(await response.text(), SITE_404, path);
    assert.equal(assetCalls.length, 1, path);
    assert.equal(assetCalls[0], `https://alpivodka.com/404.html`, path);
  }
});

test("public pages and .well-known still call next", async () => {
  const paths = [
    "/",
    "/index.html",
    "/styles.css",
    "/app.js",
    "/robots.txt",
    "/sitemap.xml",
    "/assets/img/og.jpg",
    "/favicon.ico",
    "/favicon.svg",
    "/apple-touch-icon.png",
    "/.well-known/foo",
    "/api/contact"
  ];
  for (const path of paths) {
    const { response, nextCalled, assetCalls } = await invoke(`https://alpivodka.com${path}`);
    assert.equal(nextCalled, true, path);
    assert.equal(response.status, 200, path);
    assert.equal(await response.text(), "next-asset", path);
    assert.equal(response.headers.get("x-robots-tag"), null, path);
    assert.equal(assetCalls.length, 0, path);
  }
});

test("repository paths match case-insensitively and after percent-decoding", async () => {
  const blocked = [
    "/readme.md",
    "/ReadMe.MD/",
    "/%2Egitignore",
    "/%2egitignore",
    "/%2Eassetsignore",
    "/%2Enojekyll",
    "/TEST/contact.test.mjs",
    "/TEST/",
    "/Scripts/prepare-deploy.sh",
    "/.GITHUB/workflows/pages.yml",
    "/.wrangler/state",
    "/package.json",
    "/package-lock.json",
    "/PACKAGE.JSON",
    "/assets/.hidden",
    "/%252Egitignore"
  ];
  for (const path of blocked) {
    const { response, nextCalled } = await invoke(`https://alpivodka.com${path}`);
    assert.equal(nextCalled, false, path);
    assert.equal(response.status, 404, path);
    assert.equal(response.headers.get("cache-control"), "no-store", path);
  }

  const allowed = ["/.well-known", "/.well-known/", "/.Well-Known/foo", "/%2Ewell-known/foo", "/docs/readme.md", "/vendor/package.json"];
  for (const path of allowed) {
    const { response, nextCalled } = await invoke(`https://alpivodka.com${path}`);
    assert.equal(nextCalled, true, path);
    assert.equal(response.status, 200, path);
  }
});

test("repository 404 falls back when ASSETS is missing or fails", async () => {
  const failing = [
    {},
    { ASSETS: { async fetch() { throw new Error("assets down"); } } },
    { ASSETS: { async fetch() { return new Response("missing", { status: 404 }); } } }
  ];
  for (const env of failing) {
    const { response, nextCalled } = await invoke("https://alpivodka.com/README.md", { env });
    assert.equal(nextCalled, false);
    assert.equal(response.status, 404);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.match(response.headers.get("content-type"), /text\/html/);
    assert.match(await response.text(), /Page introuvable/);
  }
});

test("preview hosts mark repository 404s noindex", async () => {
  for (const host of ["main.alpivodka.pages.dev", "7a874a20.alpivodka.pages.dev"]) {
    const { response, nextCalled } = await invoke(`https://${host}/README.md`);
    assert.equal(nextCalled, false, host);
    assert.equal(response.status, 404, host);
    assert.equal(response.headers.get("cache-control"), "no-store", host);
    assert.equal(response.headers.get("x-robots-tag"), "noindex", host);
    assert.match(await response.text(), /Page introuvable/, host);
  }

  const gitignore = await invoke("https://main.alpivodka.pages.dev/.gitignore");
  assert.equal(gitignore.nextCalled, false);
  assert.equal(gitignore.response.status, 404);
  assert.equal(gitignore.response.headers.get("x-robots-tag"), "noindex");
  assert.equal(gitignore.response.headers.get("cache-control"), "no-store");
});

test("www and pages.dev still redirect repository paths", async () => {
  const www = await invoke("https://www.alpivodka.com/README.md?x=1");
  assert.equal(www.nextCalled, false);
  assert.equal(www.response.status, 301);
  assert.equal(www.response.headers.get("location"), "https://alpivodka.com/README.md?x=1");

  const pages = await invoke("https://alpivodka.pages.dev/.gitignore");
  assert.equal(pages.nextCalled, false);
  assert.equal(pages.response.status, 301);
  assert.equal(pages.response.headers.get("location"), "https://alpivodka.com/.gitignore");

  const preview = await invoke("https://main.alpivodka.pages.dev/styles.css");
  assert.equal(preview.nextCalled, true);
  assert.equal(preview.response.status, 200);
  assert.equal(preview.response.headers.get("x-robots-tag"), "noindex");
  assert.equal(preview.response.headers.get("location"), null);
});
