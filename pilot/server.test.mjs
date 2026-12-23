import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPilot } from "./server.mjs";

function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server.address().port));
  });
}

async function call(port, path, { method = "GET", body, cookie, site } = {}) {
  const headers = {};
  if (body) headers["content-type"] = "application/json";
  if (cookie) headers.cookie = cookie;
  if (site) headers["sec-fetch-site"] = site;
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch { json = text; }
  return { status: response.status, json, cookie: response.headers.get("set-cookie") };
}

test("pilot isolates farms and rejects bad poultry records", async () => {
  const dir = mkdtempSync(join(tmpdir(), "farmtrack-pilot-"));
  const { server } = createPilot({ dbPath: join(dir, "pilot.sqlite") });
  const port = await listen(server);
  try {
    const denied = await call(port, "/api/records");
    assert.equal(denied.status, 401);

    const owner = await call(port, "/api/login", {
      method: "POST",
      body: { email: "owner@pilot.farmtrack.test", password: "pilot-demo-only" },
    });
    assert.equal(owner.status, 200);
    const ownerCookie = owner.cookie.split(";")[0];

    const other = await call(port, "/api/login", {
      method: "POST",
      body: { email: "other@pilot.farmtrack.test", password: "pilot-demo-only" },
    });
    const otherCookie = other.cookie.split(";")[0];

    const flocks = await call(port, "/api/flocks", { cookie: ownerCookie });
    assert.equal(flocks.json.flocks.length, 2);
    const otherFlocks = await call(port, "/api/flocks", { cookie: otherCookie });
    assert.equal(otherFlocks.json.flocks.length, 1);
    assert.equal(otherFlocks.json.flocks[0].name, "Other layers");

    const flockId = flocks.json.flocks[0].id;
    const fractional = await call(port, "/api/records", {
      method: "POST",
      cookie: ownerCookie,
      body: { kind: "eggs", date: "2026-12-18", flockId, eggs: 1.5 },
    });
    assert.equal(fractional.status, 400);

    const badDate = await call(port, "/api/records", {
      method: "POST",
      cookie: ownerCookie,
      body: { kind: "eggs", date: "2026-02-31", flockId, eggs: 10 },
    });
    assert.equal(badDate.status, 400);

    const saved = await call(port, "/api/records", {
      method: "POST",
      cookie: ownerCookie,
      body: { kind: "eggs", date: "2026-12-18", flockId, eggs: 96 },
    });
    assert.equal(saved.status, 201);
    const duplicate = await call(port, "/api/records", {
      method: "POST",
      cookie: ownerCookie,
      body: { kind: "eggs", date: "2026-12-18", flockId, eggs: 90 },
    });
    assert.equal(duplicate.status, 400);

    const cross = await call(port, "/api/records", {
      method: "POST",
      cookie: ownerCookie,
      site: "cross-site",
      body: { kind: "feed", date: "2026-12-18", flockId, feedKg: 12 },
    });
    assert.equal(cross.status, 403);

    const worker = await call(port, "/api/login", {
      method: "POST",
      body: { email: "worker@pilot.farmtrack.test", password: "pilot-demo-only" },
    });
    const workerCookie = worker.cookie.split(";")[0];
    const records = await call(port, "/api/records", { cookie: ownerCookie });
    const correction = await call(port, "/api/correct", {
      method: "POST",
      cookie: workerCookie,
      body: { id: records.json.records[0].id, eggs: 100 },
    });
    assert.equal(correction.status, 403);

    const backup = await call(port, "/api/backup", { cookie: workerCookie });
    assert.equal(backup.status, 403);
    const feed = await call(port, "/api/records", {
      method: "POST",
      cookie: ownerCookie,
      body: { kind: "feed", date: "2026-12-18", flockId, feedKg: 12, eggs: 96 },
    });
    assert.equal(feed.status, 201);
    assert.equal(feed.json.summary.birdDays, flocks.json.flocks[0].birds);
    assert.equal(feed.json.summary.eggs, 96);
    const listed = await call(port, "/api/records", { cookie: ownerCookie });
    const feedRow = listed.json.records.find((row) => row.kind === "feed");
    assert.equal(feedRow.eggs, undefined);

    const ownerBackup = await call(port, "/api/backup", { cookie: ownerCookie });
    assert.equal(ownerBackup.status, 200);
    assert.equal(ownerBackup.json.records.length, 2);

    const stored = await call(port, "/api/login", {
      method: "POST",
      body: { email: "owner@pilot.farmtrack.test", password: "wrong-password" },
    });
    assert.equal(stored.status, 401);
    assert.match(owner.cookie, /HttpOnly/);
    assert.match(owner.cookie, /SameSite=Lax/);
  } finally {
    server.close();
  }
});

test("pilot sessions, persistence, mortality correction, and backup restore", async () => {
  const dir = mkdtempSync(join(tmpdir(), "farmtrack-accept-"));
  const dbPath = join(dir, "pilot.sqlite");
  let pilot = createPilot({ dbPath });
  let port = await listen(pilot.server);
  try {
    const owner = await call(port, "/api/login", {
      method: "POST",
      body: { email: "owner@pilot.farmtrack.test", password: "pilot-demo-only" },
    });
    const ownerCookie = owner.cookie.split(";")[0];
    const token = ownerCookie.split("=")[1];
    const hashed = pilot.db.prepare("SELECT token FROM sessions").get();
    assert.notEqual(hashed.token, token);
    assert.equal(hashed.token.length, 64);

    const flocks = await call(port, "/api/flocks", { cookie: ownerCookie });
    const flockId = flocks.json.flocks[0].id;
    const startBirds = flocks.json.flocks[0].birds;
    const deaths = await call(port, "/api/records", {
      method: "POST",
      cookie: ownerCookie,
      body: { kind: "mortality", date: "2026-12-18", flockId, deaths: 3 },
    });
    assert.equal(deaths.status, 201);
    const afterDeath = await call(port, "/api/flocks", { cookie: ownerCookie });
    assert.equal(afterDeath.json.flocks[0].birds, startBirds - 3);
    const listed = await call(port, "/api/records", { cookie: ownerCookie });
    const mortality = listed.json.records.find((row) => row.kind === "mortality");
    const corrected = await call(port, "/api/correct", {
      method: "POST",
      cookie: ownerCookie,
      body: { id: mortality.id, deaths: 1 },
    });
    assert.equal(corrected.status, 200);
    const afterCorrection = await call(port, "/api/flocks", { cookie: ownerCookie });
    const correctedFlock = afterCorrection.json.flocks.find((row) => row.id === flockId);
    assert.equal(correctedFlock.birds, startBirds - 1);
    assert.equal(corrected.json.summary.birdDays, startBirds - 1);

    const backup = await call(port, "/api/backup", { cookie: ownerCookie });
    const other = await call(port, "/api/login", {
      method: "POST",
      body: { email: "other@pilot.farmtrack.test", password: "pilot-demo-only" },
    });
    const foreign = await call(port, "/api/restore", {
      method: "POST",
      cookie: other.cookie.split(";")[0],
      body: backup.json,
    });
    assert.equal(foreign.status, 400);

    const extra = await call(port, "/api/records", {
      method: "POST",
      cookie: ownerCookie,
      body: { kind: "eggs", date: "2026-12-18", flockId, eggs: 40 },
    });
    assert.equal(extra.status, 201);
    const restored = await call(port, "/api/restore", {
      method: "POST",
      cookie: ownerCookie,
      body: backup.json,
    });
    assert.equal(restored.status, 200);
    const afterRestore = await call(port, "/api/records", { cookie: ownerCookie });
    assert.equal(afterRestore.json.records.some((row) => row.kind === "eggs"), false);
    assert.equal(afterRestore.json.summary.deaths, 1);

    const logout = await call(port, "/api/logout", { method: "POST", cookie: ownerCookie });
    assert.equal(logout.status, 200);
    const afterLogout = await call(port, "/api/records", { cookie: ownerCookie });
    assert.equal(afterLogout.status, 401);

    const again = await call(port, "/api/login", {
      method: "POST",
      body: { email: "owner@pilot.farmtrack.test", password: "pilot-demo-only" },
    });
    const againCookie = again.cookie.split(";")[0];
    pilot.db.prepare("UPDATE sessions SET expires_at = ?").run(Date.now() - 1000);
    const expired = await call(port, "/api/records", { cookie: againCookie });
    assert.equal(expired.status, 401);
  } finally {
    pilot.server.close();
  }

  pilot = createPilot({ dbPath });
  port = await listen(pilot.server);
  try {
    const owner = await call(port, "/api/login", {
      method: "POST",
      body: { email: "owner@pilot.farmtrack.test", password: "pilot-demo-only" },
    });
    const records = await call(port, "/api/records", { cookie: owner.cookie.split(";")[0] });
    assert.equal(records.status, 200);
    assert.equal(records.json.summary.deaths, 1);
    const flocks = await call(port, "/api/flocks", { cookie: owner.cookie.split(";")[0] });
    assert.equal(records.json.records.some((row) => row.kind === "mortality" && row.deaths === 1), true);
    const broilers = flocks.json.flocks.find((row) => row.name === "Broilers B");
    assert.equal(broilers.birds, 79);
  } finally {
    pilot.server.close();
  }
});

test("pilot keeps sale currencies separate and reports cash movement", async () => {
  const dir = mkdtempSync(join(tmpdir(), "farmtrack-currency-"));
  const { server } = createPilot({ dbPath: join(dir, "pilot.sqlite") });
  const port = await listen(server);
  try {
    const owner = await call(port, "/api/login", {
      method: "POST",
      body: { email: "owner@pilot.farmtrack.test", password: "pilot-demo-only" },
    });
    const cookie = owner.cookie.split(";")[0];
    const bad = await call(port, "/api/records", {
      method: "POST",
      cookie,
      body: { kind: "sale", date: "2026-12-18", amount: 10, currency: "BTC" },
    });
    assert.equal(bad.status, 400);

    const naira = await call(port, "/api/records", {
      method: "POST",
      cookie,
      body: { kind: "sale", date: "2026-12-18", amount: 1000, currency: "NGN" },
    });
    assert.equal(naira.status, 201);
    const dollars = await call(port, "/api/records", {
      method: "POST",
      cookie,
      body: { kind: "sale", date: "2026-12-18", amount: 20, currency: "USD" },
    });
    assert.equal(dollars.status, 201);
    const expense = await call(port, "/api/records", {
      method: "POST",
      cookie,
      body: { kind: "expense", date: "2026-12-18", amount: 250 },
    });
    assert.equal(expense.status, 201);
    assert.equal(expense.json.summary.sales, 1000);
    assert.equal(expense.json.summary.expenses, 250);
    assert.equal(expense.json.summary.salesByCurrency.USD, 20);
    assert.equal(expense.json.summary.cashMovementByCurrency.NGN, 750);
    assert.equal(expense.json.summary.cashMovementByCurrency.USD, 20);
  } finally {
    server.close();
  }
});
