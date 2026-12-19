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
  } finally {
    server.close();
  }
});
