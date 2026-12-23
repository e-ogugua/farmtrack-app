/**
 * Local FarmTrack commercial pilot.
 * SQLite storage, session login, and farm isolation.
 * This server is not the public demonstration and must not be published
 * with the seeded demonstration password.
 */
import { createServer } from "node:http";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const ROOT = dirname(fileURLToPath(import.meta.url));
const PUBLIC = join(ROOT, "public");
const PORT = Number(process.env.FARMTRACK_PILOT_PORT || 4327);
const DB_PATH = process.env.FARMTRACK_PILOT_DB || join(ROOT, "data", "pilot.sqlite");
const DEMO_PASSWORD = process.env.FARMTRACK_PILOT_PASSWORD || "pilot-demo-only";

const loginAttempts = new Map();

function tokenHash(token) {
  return createHash("sha256").update(String(token)).digest("hex");
}

function sessionCookie(token, maxAge) {
  const secure = process.env.FARMTRACK_PILOT_SECURE === "1" ? "; Secure" : "";
  return `farmtrack_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`;
}

function hashPassword(password, salt = randomBytes(16).toString("hex")) {
  const hash = scryptSync(password, salt, 32).toString("hex");
  return `${salt}:${hash}`;
}

function passwordMatches(password, stored) {
  const [salt, hash] = String(stored).split(":");
  if (!salt || !hash) return false;
  const next = scryptSync(password, salt, 32);
  const prev = Buffer.from(hash, "hex");
  return prev.length === next.length && timingSafeEqual(prev, next);
}

function openDb(path = DB_PATH) {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS farms (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      synthetic INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS memberships (
      user_id INTEGER NOT NULL,
      farm_id INTEGER NOT NULL,
      role TEXT NOT NULL,
      PRIMARY KEY (user_id, farm_id)
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      farm_id INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS flocks (
      id INTEGER PRIMARY KEY,
      farm_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      bird_type TEXT NOT NULL,
      birds INTEGER NOT NULL,
      UNIQUE (farm_id, name)
    );
    CREATE TABLE IF NOT EXISTS records (
      id INTEGER PRIMARY KEY,
      farm_id INTEGER NOT NULL,
      flock_id INTEGER NOT NULL,
      kind TEXT NOT NULL,
      record_date TEXT NOT NULL,
      payload TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS parties (
      id INTEGER PRIMARY KEY,
      farm_id INTEGER NOT NULL,
      kind TEXT NOT NULL,
      name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS audit (
      id INTEGER PRIMARY KEY,
      farm_id INTEGER,
      user_id INTEGER,
      action TEXT NOT NULL,
      detail TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
  return db;
}

function seed(db) {
  const farms = db.prepare("SELECT COUNT(*) AS n FROM farms").get().n;
  if (farms) return;
  const password = hashPassword(DEMO_PASSWORD);
  db.prepare("INSERT INTO farms (name, synthetic) VALUES (?, 1)").run("PoshPOULE demonstration farm");
  db.prepare("INSERT INTO farms (name, synthetic) VALUES (?, 1)").run("Second demonstration farm");
  const farmA = db.prepare("SELECT id FROM farms WHERE name = ?").get("PoshPOULE demonstration farm").id;
  const farmB = db.prepare("SELECT id FROM farms WHERE name = ?").get("Second demonstration farm").id;
  const users = [
    ["owner@pilot.farmtrack.test", "Demonstration owner", "owner", farmA],
    ["manager@pilot.farmtrack.test", "Demonstration manager", "manager", farmA],
    ["worker@pilot.farmtrack.test", "Demonstration worker", "worker", farmA],
    ["other@pilot.farmtrack.test", "Other farm owner", "owner", farmB],
  ];
  for (const [email, name, role, farmId] of users) {
    db.prepare("INSERT INTO users (email, name, password_hash, role) VALUES (?, ?, ?, ?)").run(email, name, password, role);
    const userId = db.prepare("SELECT id FROM users WHERE email = ?").get(email).id;
    db.prepare("INSERT INTO memberships (user_id, farm_id, role) VALUES (?, ?, ?)").run(userId, farmId, role);
  }
  db.prepare("INSERT INTO flocks (farm_id, name, bird_type, birds) VALUES (?, ?, ?, ?)").run(farmA, "Layers A", "layer", 120);
  db.prepare("INSERT INTO flocks (farm_id, name, bird_type, birds) VALUES (?, ?, ?, ?)").run(farmA, "Broilers B", "broiler", 80);
  db.prepare("INSERT INTO flocks (farm_id, name, bird_type, birds) VALUES (?, ?, ?, ?)").run(farmB, "Other layers", "layer", 40);
  db.prepare("INSERT INTO parties (farm_id, kind, name, phone) VALUES (?, 'supplier', 'Demonstration feed supplier', '')").run(farmA);
  db.prepare("INSERT INTO parties (farm_id, kind, name, phone) VALUES (?, 'customer', 'Demonstration egg buyer', '')").run(farmA);
}

function json(res, status, body, headers = {}) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "x-frame-options": "SAMEORIGIN",
    "referrer-policy": "strict-origin-when-cross-origin",
    ...headers,
  });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new Error("Request body must be JSON."));
      }
    });
    req.on("error", reject);
  });
}

function cookie(req, name) {
  const raw = req.headers.cookie || "";
  for (const part of raw.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return "";
}

function sameSiteWrite(req) {
  const site = req.headers["sec-fetch-site"];
  if (!site) return true;
  return site === "same-origin" || site === "none";
}

function calendarDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function whole(value) {
  return Number.isInteger(value) && value >= 0;
}

function sessionUser(db, req) {
  const token = cookie(req, "farmtrack_session");
  if (!token) return null;
  const row = db.prepare(`
    SELECT sessions.token, sessions.farm_id, sessions.expires_at, users.id, users.email, users.name, memberships.role
    FROM sessions
    JOIN users ON users.id = sessions.user_id
    JOIN memberships ON memberships.user_id = users.id AND memberships.farm_id = sessions.farm_id
    WHERE sessions.token = ?
  `).get(tokenHash(token));
  if (!row || row.expires_at < Date.now()) return null;
  return row;
}

function audit(db, user, action, detail) {
  db.prepare("INSERT INTO audit (farm_id, user_id, action, detail, created_at) VALUES (?, ?, ?, ?, ?)").run(
    user?.farm_id ?? null,
    user?.id ?? null,
    action,
    detail,
    new Date().toISOString(),
  );
}

function farmRecords(db, farmId) {
  return db.prepare("SELECT * FROM records WHERE farm_id = ? ORDER BY record_date, id").all(farmId).map((row) => ({
    id: row.id,
    flockId: row.flock_id,
    kind: row.kind,
    date: row.record_date,
    ...JSON.parse(row.payload),
  }));
}

function summary(db, farmId) {
  const records = farmRecords(db, farmId);
  const daily = records.filter((row) => row.kind === "daily" || row.kind === "eggs" || row.kind === "feed" || row.kind === "mortality" || row.kind === "growth");
  const eggs = records.filter((row) => row.kind === "eggs").reduce((sum, row) => sum + row.eggs, 0);
  const deaths = records.filter((row) => row.kind === "mortality").reduce((sum, row) => sum + row.deaths, 0);
  const feed = records.filter((row) => row.kind === "feed").reduce((sum, row) => sum + row.feedKg, 0);
  const money = (kind) => {
    const totals = {};
    for (const row of records.filter((item) => item.kind === kind)) {
      const currency = row.currency || "NGN";
      totals[currency] = Math.round(((totals[currency] || 0) + Number(row.amount || 0)) * 100) / 100;
    }
    return totals;
  };
  const salesByCurrency = money("sale");
  const expensesByCurrency = money("expense");
  const currencies = [...new Set([...Object.keys(salesByCurrency), ...Object.keys(expensesByCurrency)])].sort();
  const cashMovementByCurrency = {};
  for (const currency of currencies) {
    cashMovementByCurrency[currency] = Math.round(((salesByCurrency[currency] || 0) - (expensesByCurrency[currency] || 0)) * 100) / 100;
  }
  const expenses = expensesByCurrency.NGN || 0;
  const sales = salesByCurrency.NGN || 0;
  const flockDays = new Map();
  for (const row of records) {
    if (row.kind === "eggs" || row.kind === "feed" || row.kind === "mortality") {
      flockDays.set(`${row.flockId}|${row.date}`, row.birds || 0);
    }
  }
  const birdDays = [...flockDays.values()].reduce((sum, birds) => sum + birds, 0);
  return {
    eggs,
    deaths,
    feedKg: Math.round(feed * 1000) / 1000,
    expenses,
    sales,
    salesByCurrency,
    expensesByCurrency,
    cashMovementByCurrency,
    birdDays,
    eggsPerBirdDay: birdDays ? Math.round((eggs / birdDays) * 1000) / 1000 : 0,
    feedKgPerBirdDay: birdDays ? Math.round((feed / birdDays) * 1000) / 1000 : 0,
    records: records.length,
    dailyRows: daily.length,
  };
}

function recordPayload(body) {
  const keep = {
    eggs: ["eggs", "birds"],
    feed: ["feedKg", "birds"],
    mortality: ["deaths", "birds"],
    growth: ["averageKg"],
    medication: ["product"],
    expense: ["amount", "currency"],
    sale: ["amount", "currency"],
    inventory: ["item", "quantity"],
    movement: ["movement", "birdsMoved"],
  }[body.kind] || [];
  const payload = {};
  for (const key of keep) {
    if (body[key] !== undefined) payload[key] = body[key];
  }
  return payload;
}

function validateRecord(body, flocks) {
  const errors = [];
  const kind = body.kind;
  const allowed = ["eggs", "feed", "mortality", "growth", "medication", "expense", "sale", "inventory", "movement"];
  if (!allowed.includes(kind)) errors.push("Record type is not supported.");
  if (!calendarDate(body.date)) errors.push("Date must be a real calendar day.");
  const flock = flocks.find((item) => item.id === Number(body.flockId));
  if (["eggs", "feed", "mortality", "growth", "medication", "movement"].includes(kind) && !flock) {
    errors.push("Choose a flock on this farm.");
  }
  if (kind === "eggs" && !whole(body.eggs)) errors.push("Eggs must be a whole number.");
  if (kind === "mortality" && !whole(body.deaths)) errors.push("Deaths must be a whole number.");
  if (kind === "feed" && !(typeof body.feedKg === "number" && body.feedKg >= 0)) errors.push("Feed must be zero or more.");
  if (kind === "growth" && !(typeof body.averageKg === "number" && body.averageKg > 0)) errors.push("Average weight must be greater than zero.");
  if (kind === "medication" && !(typeof body.product === "string" && body.product.trim())) errors.push("Medication name is required.");
  if (kind === "expense" || kind === "sale") {
    if (!(typeof body.amount === "number" && body.amount >= 0)) errors.push("Amount must be zero or more.");
    const currency = String(body.currency || "NGN").toUpperCase();
    if (!["NGN", "USD", "GBP", "EUR"].includes(currency)) errors.push("Currency must be NGN, USD, GBP, or EUR.");
    else body.currency = currency;
  }
  if (kind === "inventory" && (!(typeof body.item === "string" && body.item.trim()) || !whole(body.quantity))) {
    errors.push("Inventory needs an item name and a whole quantity.");
  }
  if (kind === "movement") {
    if (!["addition", "transfer_in", "transfer_out", "sale", "removal"].includes(body.movement)) errors.push("Movement type is not supported.");
    if (!whole(body.birdsMoved) || body.birdsMoved < 1) errors.push("Birds moved must be a whole number of at least 1.");
    if (flock && ["transfer_out", "sale", "removal"].includes(body.movement) && body.birdsMoved > flock.birds) {
      errors.push("Birds moved cannot exceed the current flock count.");
    }
  }
  if (flock && ["eggs", "feed", "mortality"].includes(kind)) body.birds = flock.birds;
  return errors;
}

export function createPilot(options = {}) {
  const db = openDb(options.dbPath || DB_PATH);
  seed(db);

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", "http://pilot.local");
      if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
        res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
        res.end(readFileSync(join(PUBLIC, "index.html")));
        return;
      }
      if (req.method === "GET" && url.pathname === "/app.js") {
        res.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
        res.end(readFileSync(join(PUBLIC, "app.js")));
        return;
      }
      if (req.method === "GET" && url.pathname === "/styles.css") {
        res.writeHead(200, { "content-type": "text/css; charset=utf-8" });
        res.end(readFileSync(join(PUBLIC, "styles.css")));
        return;
      }

      if (req.method !== "GET" && !sameSiteWrite(req)) {
        json(res, 403, { error: "Cross-site writes are refused." });
        return;
      }

      if (req.method === "POST" && url.pathname === "/api/login") {
        const body = await readBody(req);
        const email = String(body.email || "").trim().toLowerCase();
        const key = `${email}`;
        const now = Date.now();
        const stamps = (loginAttempts.get(key) || []).filter((stamp) => now - stamp < 15 * 60 * 1000);
        if (stamps.length >= 8) {
          json(res, 429, { error: "Too many login attempts. Try again later." });
          return;
        }
        const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
        if (!user || !passwordMatches(String(body.password || ""), user.password_hash)) {
          stamps.push(now);
          loginAttempts.set(key, stamps);
          json(res, 401, { error: "Email or password is incorrect." });
          return;
        }
        const membership = db.prepare("SELECT farm_id, role FROM memberships WHERE user_id = ? ORDER BY farm_id LIMIT 1").get(user.id);
        const token = randomBytes(24).toString("hex");
        db.prepare("INSERT INTO sessions (token, user_id, farm_id, expires_at) VALUES (?, ?, ?, ?)").run(
          tokenHash(token),
          user.id,
          membership.farm_id,
          Date.now() + 12 * 60 * 60 * 1000,
        );
        audit(db, { id: user.id, farm_id: membership.farm_id }, "login", user.email);
        json(res, 200, { ok: true }, {
          "set-cookie": sessionCookie(token, 43200),
        });
        return;
      }

      const user = sessionUser(db, req);
      if (url.pathname.startsWith("/api/") && url.pathname !== "/api/login") {
        if (!user) {
          json(res, 401, { error: "Sign in is required." });
          return;
        }
      }

      if (req.method === "POST" && url.pathname === "/api/logout") {
        db.prepare("DELETE FROM sessions WHERE token = ?").run(tokenHash(cookie(req, "farmtrack_session")));
        json(res, 200, { ok: true }, { "set-cookie": sessionCookie("", 0) });
        return;
      }

      if (req.method === "GET" && url.pathname === "/api/me") {
        const farm = db.prepare("SELECT id, name, synthetic FROM farms WHERE id = ?").get(user.farm_id);
        json(res, 200, { email: user.email, name: user.name, role: user.role, farm });
        return;
      }

      if (req.method === "GET" && url.pathname === "/api/flocks") {
        json(res, 200, { flocks: db.prepare("SELECT id, name, bird_type AS birdType, birds FROM flocks WHERE farm_id = ?").all(user.farm_id) });
        return;
      }

      if (req.method === "GET" && url.pathname === "/api/records") {
        json(res, 200, { records: farmRecords(db, user.farm_id), summary: summary(db, user.farm_id) });
        return;
      }

      if (req.method === "POST" && url.pathname === "/api/records") {
        if (!["owner", "manager", "worker"].includes(user.role)) {
          json(res, 403, { error: "This role cannot add records." });
          return;
        }
        const body = await readBody(req);
        const flocks = db.prepare("SELECT id, name, birds FROM flocks WHERE farm_id = ?").all(user.farm_id);
        const errors = validateRecord(body, flocks);
        if (body.kind === "eggs" || body.kind === "feed" || body.kind === "mortality") {
          const duplicate = db.prepare("SELECT id FROM records WHERE farm_id = ? AND flock_id = ? AND kind = ? AND record_date = ?").get(
            user.farm_id,
            Number(body.flockId),
            body.kind,
            body.date,
          );
          if (duplicate) errors.push("A record of this type already exists for that flock and date. Correct it instead.");
        }
        if (errors.length) {
          json(res, 400, { error: errors.join(" ") });
          return;
        }
        const payload = recordPayload(body);
        db.prepare("INSERT INTO records (farm_id, flock_id, kind, record_date, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(
          user.farm_id,
          body.flockId ? Number(body.flockId) : 0,
          body.kind,
          body.date,
          JSON.stringify(payload),
          new Date().toISOString(),
        );
        if (body.kind === "movement") {
          const delta = ["addition", "transfer_in"].includes(body.movement) ? body.birdsMoved : -body.birdsMoved;
          db.prepare("UPDATE flocks SET birds = birds + ? WHERE id = ? AND farm_id = ?").run(delta, Number(body.flockId), user.farm_id);
        }
        if (body.kind === "mortality") {
          db.prepare("UPDATE flocks SET birds = MAX(0, birds - ?) WHERE id = ? AND farm_id = ?").run(body.deaths, Number(body.flockId), user.farm_id);
        }
        audit(db, user, "record", `${body.kind} ${body.date}`);
        json(res, 201, { ok: true, summary: summary(db, user.farm_id) });
        return;
      }

      if (req.method === "POST" && url.pathname === "/api/correct") {
        if (!["owner", "manager"].includes(user.role)) {
          json(res, 403, { error: "Only an owner or manager can correct a record." });
          return;
        }
        const body = await readBody(req);
        const existing = db.prepare("SELECT * FROM records WHERE id = ? AND farm_id = ?").get(Number(body.id), user.farm_id);
        if (!existing) {
          json(res, 404, { error: "That record is not on this farm." });
          return;
        }
        const current = JSON.parse(existing.payload);
        const next = { ...current, ...body, kind: existing.kind, date: existing.record_date, flockId: existing.flock_id };
        const flocks = db.prepare("SELECT id, name, birds FROM flocks WHERE farm_id = ?").all(user.farm_id);
        const errors = validateRecord(next, flocks);
        if (errors.length) {
          json(res, 400, { error: errors.join(" ") });
          return;
        }
        const payload = recordPayload(next);
        if (existing.kind === "mortality") {
          const delta = Number(next.deaths) - Number(current.deaths || 0);
          db.prepare("UPDATE flocks SET birds = MAX(0, birds - ?) WHERE id = ? AND farm_id = ?").run(delta, existing.flock_id, user.farm_id);
          payload.birds = db.prepare("SELECT birds FROM flocks WHERE id = ? AND farm_id = ?").get(existing.flock_id, user.farm_id).birds;
        }
        if (existing.kind === "movement") {
          const signed = (kind, count) => (["addition", "transfer_in"].includes(kind) ? count : -count);
          const delta = signed(next.movement, Number(next.birdsMoved)) - signed(current.movement, Number(current.birdsMoved || 0));
          db.prepare("UPDATE flocks SET birds = MAX(0, birds + ?) WHERE id = ? AND farm_id = ?").run(delta, existing.flock_id, user.farm_id);
        }
        db.prepare("UPDATE records SET payload = ? WHERE id = ? AND farm_id = ?").run(JSON.stringify(payload), existing.id, user.farm_id);
        audit(db, user, "correct", `record ${existing.id}`);
        json(res, 200, { ok: true, summary: summary(db, user.farm_id) });
        return;
      }

      if (req.method === "GET" && url.pathname === "/api/parties") {
        json(res, 200, { parties: db.prepare("SELECT id, kind, name, phone FROM parties WHERE farm_id = ?").all(user.farm_id) });
        return;
      }

      if (req.method === "POST" && url.pathname === "/api/parties") {
        if (!["owner", "manager"].includes(user.role)) {
          json(res, 403, { error: "Only an owner or manager can add a supplier or customer." });
          return;
        }
        const body = await readBody(req);
        if (!["supplier", "customer"].includes(body.kind) || !String(body.name || "").trim()) {
          json(res, 400, { error: "A supplier or customer needs a name." });
          return;
        }
        db.prepare("INSERT INTO parties (farm_id, kind, name, phone) VALUES (?, ?, ?, ?)").run(
          user.farm_id,
          body.kind,
          String(body.name).trim(),
          String(body.phone || "").trim(),
        );
        audit(db, user, "party", body.kind);
        json(res, 201, { ok: true });
        return;
      }

      if (req.method === "GET" && url.pathname === "/api/export.csv") {
        const rows = farmRecords(db, user.farm_id);
        const header = "id,kind,date,flockId,detail\n";
        const csv = header + rows.map((row) => `${row.id},${row.kind},${row.date},${row.flockId},"${JSON.stringify(row).replaceAll('"', '""')}"`).join("\n");
        res.writeHead(200, { "content-type": "text/csv; charset=utf-8", "content-disposition": "attachment; filename=farmtrack-pilot.csv" });
        res.end(csv);
        return;
      }

      if (req.method === "GET" && url.pathname === "/api/backup") {
        if (user.role !== "owner") {
          json(res, 403, { error: "Only the farm owner can download a backup." });
          return;
        }
        json(res, 200, {
          farmId: user.farm_id,
          exportedAt: new Date().toISOString(),
          flocks: db.prepare("SELECT id, name, bird_type, birds FROM flocks WHERE farm_id = ?").all(user.farm_id),
          records: farmRecords(db, user.farm_id),
          parties: db.prepare("SELECT kind, name, phone FROM parties WHERE farm_id = ?").all(user.farm_id),
        });
        return;
      }

      if (req.method === "POST" && url.pathname === "/api/restore") {
        if (user.role !== "owner") {
          json(res, 403, { error: "Only the farm owner can restore a backup." });
          return;
        }
        const body = await readBody(req);
        if (Number(body.farmId) !== Number(user.farm_id)) {
          json(res, 400, { error: "This backup belongs to a different farm." });
          return;
        }
        if (!Array.isArray(body.flocks) || !Array.isArray(body.records) || !Array.isArray(body.parties)) {
          json(res, 400, { error: "Backup is missing flocks, records, or parties." });
          return;
        }
        db.exec("BEGIN");
        try {
          db.prepare("DELETE FROM records WHERE farm_id = ?").run(user.farm_id);
          db.prepare("DELETE FROM parties WHERE farm_id = ?").run(user.farm_id);
          for (const flock of body.flocks) {
            const updated = db.prepare("UPDATE flocks SET birds = ?, name = ?, bird_type = ? WHERE id = ? AND farm_id = ?").run(
              Number(flock.birds),
              String(flock.name),
              String(flock.bird_type),
              Number(flock.id),
              user.farm_id,
            );
            if (!updated.changes) throw new Error("Backup flock is not on this farm.");
          }
          for (const record of body.records) {
            const payload = { ...record };
            delete payload.id;
            delete payload.flockId;
            delete payload.kind;
            delete payload.date;
            db.prepare("INSERT INTO records (farm_id, flock_id, kind, record_date, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(
              user.farm_id,
              Number(record.flockId) || 0,
              record.kind,
              record.date,
              JSON.stringify(payload),
              new Date().toISOString(),
            );
          }
          for (const party of body.parties) {
            db.prepare("INSERT INTO parties (farm_id, kind, name, phone) VALUES (?, ?, ?, ?)").run(
              user.farm_id,
              party.kind,
              party.name,
              party.phone || "",
            );
          }
          db.exec("COMMIT");
        } catch (error) {
          db.exec("ROLLBACK");
          throw error;
        }
        audit(db, user, "restore", `farm ${user.farm_id}`);
        json(res, 200, { ok: true, summary: summary(db, user.farm_id) });
        return;
      }

      if (req.method === "GET" && url.pathname === "/api/audit") {
        if (!["owner", "manager"].includes(user.role)) {
          json(res, 403, { error: "Audit history is limited to owners and managers." });
          return;
        }
        json(res, 200, { audit: db.prepare("SELECT action, detail, created_at AS createdAt FROM audit WHERE farm_id = ? ORDER BY id DESC LIMIT 100").all(user.farm_id) });
        return;
      }

      json(res, 404, { error: "Not found." });
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : "Request failed." });
    }
  });

  return { server, db };
}

const entry = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (entry) {
  const { server } = createPilot();
  server.listen(PORT, "127.0.0.1", () => {
    console.log(`FarmTrack pilot listening on http://127.0.0.1:${PORT}`);
  });
}

export function pilotFingerprint(value) {
  return createHash("sha256").update(value).digest("hex");
}
