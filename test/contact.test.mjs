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
