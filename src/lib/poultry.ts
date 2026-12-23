/** Poultry record calculations for controlled farm testing. */

export type PoultryKind =
  | "daily"
  | "addition"
  | "transfer_in"
  | "transfer_out"
  | "sale"
  | "removal";

export interface PoultryRecord {
  id: string;
  farmName: string;
  flockName: string;
  birdType: string;
  date: string;
  kind: PoultryKind;
  openingBirds: number;
  deaths: number;
  birdsMoved: number;
  eggsCollected: number;
  feedKg: number;
  notes: string;
  pilotTest: boolean;
  createdAt: string;
  correctedAt?: string;
}

export interface PoultrySummary {
  records: number;
  eggsCollected: number;
  deaths: number;
  feedKg: number;
  latestBirds: number;
  birdDays: number;
  mortalityRate: number;
  eggsPerBirdDay: number;
  feedKgPerBirdDay: number;
}

const KINDS: PoultryKind[] = [
  "daily",
  "addition",
  "transfer_in",
  "transfer_out",
  "sale",
  "removal",
];

export function isPoultryKind(value: unknown): value is PoultryKind {
  return typeof value === "string" && (KINDS as string[]).includes(value);
}

export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function isWholeCount(value: unknown): boolean {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

export function flockKey(record: Pick<PoultryRecord, "farmName" | "flockName">): string {
  return `${record.farmName.trim()}|${record.flockName.trim()}`;
}

export function dailyKey(record: Pick<PoultryRecord, "farmName" | "flockName" | "date">): string {
  return `${flockKey(record)}|${record.date}`;
}

/** Birds remaining after this record. Movements change the flock size. */
export function closingBirds(
  record: Pick<PoultryRecord, "kind" | "openingBirds" | "deaths" | "birdsMoved">,
): number {
  const kind = record.kind || "daily";
  if (kind === "addition" || kind === "transfer_in") {
    return Math.max(0, record.openingBirds + record.birdsMoved);
  }
  if (kind === "transfer_out" || kind === "sale" || kind === "removal") {
    return Math.max(0, record.openingBirds - record.birdsMoved);
  }
  return Math.max(0, record.openingBirds - record.deaths);
}

export function normalizePoultryRecord(input: Partial<PoultryRecord>): Partial<PoultryRecord> {
  return {
    ...input,
    kind: isPoultryKind(input.kind) ? input.kind : "daily",
    birdsMoved: input.birdsMoved ?? 0,
    deaths: input.deaths ?? 0,
    eggsCollected: input.eggsCollected ?? 0,
    feedKg: input.feedKg ?? 0,
  };
}

export function validatePoultryRecord(
  input: Partial<PoultryRecord>,
  existing: PoultryRecord[] = [],
  ignoreId?: string,
): string[] {
  const errors: string[] = [];
  const row = normalizePoultryRecord(input);
  if (!row.farmName?.trim()) errors.push("Farm name is required.");
  if (!row.flockName?.trim()) errors.push("Flock name is required.");
  if (!row.date) errors.push("Date is required.");
  else if (!isCalendarDate(row.date)) errors.push("Date must be a real calendar day.");
  if (!row.birdType?.trim()) errors.push("Bird type is required.");

  if (!isWholeCount(row.openingBirds)) errors.push("Opening birds must be a whole number, zero or more.");
  if (!isWholeCount(row.deaths)) errors.push("Deaths must be a whole number, zero or more.");
  if (!isWholeCount(row.eggsCollected)) errors.push("Eggs collected must be a whole number, zero or more.");
  if (!isWholeCount(row.birdsMoved)) errors.push("Birds moved must be a whole number, zero or more.");
  if (typeof row.feedKg !== "number" || !Number.isFinite(row.feedKg) || row.feedKg < 0) {
    errors.push("Feed must be zero or more.");
  }

  const kind = row.kind || "daily";
  if (kind === "daily") {
    if (
      isWholeCount(row.openingBirds) &&
      isWholeCount(row.deaths) &&
      (row.deaths as number) > (row.openingBirds as number)
    ) {
      errors.push("Deaths cannot exceed the opening bird count.");
    }
    if ((row.birdsMoved ?? 0) !== 0) errors.push("A daily record cannot move birds. Use an addition, transfer, sale, or removal.");
  } else {
    if (!isWholeCount(row.birdsMoved) || (row.birdsMoved as number) < 1) {
      errors.push("Birds moved must be a whole number of at least 1.");
    }
    if ((row.deaths ?? 0) !== 0 || (row.eggsCollected ?? 0) !== 0 || (row.feedKg ?? 0) !== 0) {
      errors.push("A movement record records bird changes only. Put deaths, eggs, and feed on the daily record.");
    }
    if (
      (kind === "transfer_out" || kind === "sale" || kind === "removal") &&
      isWholeCount(row.openingBirds) &&
      isWholeCount(row.birdsMoved) &&
      (row.birdsMoved as number) > (row.openingBirds as number)
    ) {
      errors.push("Birds moved cannot exceed the opening bird count.");
    }
  }

  if (kind === "daily" && row.farmName && row.flockName && row.date && isCalendarDate(row.date)) {
    const duplicate = existing.find(
      (item) =>
        item.id !== ignoreId &&
        (item.kind || "daily") === "daily" &&
        dailyKey(item) === dailyKey(row as PoultryRecord),
    );
    if (duplicate) {
      errors.push("A daily record already exists for this farm, flock, and date. Correct that record instead.");
    }
  }

  return errors;
}

export function findDuplicateSubmission(
  existing: PoultryRecord[],
  candidate: Pick<PoultryRecord, "farmName" | "flockName" | "date" | "kind" | "openingBirds" | "deaths" | "birdsMoved" | "eggsCollected" | "feedKg">,
): PoultryRecord | undefined {
  return existing.find(
    (row) =>
      flockKey(row) === flockKey(candidate) &&
      row.date === candidate.date &&
      (row.kind || "daily") === (candidate.kind || "daily") &&
      row.openingBirds === candidate.openingBirds &&
      row.deaths === candidate.deaths &&
      (row.birdsMoved || 0) === (candidate.birdsMoved || 0) &&
      row.eggsCollected === candidate.eggsCollected &&
      row.feedKg === candidate.feedKg,
  );
}

/**
 * Bird-days use each daily record's closing count as that flock-day's hen count.
 * Eggs per bird-day and feed per bird-day divide by this total, not by the latest bird count.
 * Period mortality divides deaths by the birds that entered each flock: first opening count
 * plus later additions and transfers in.
 */
export function summarizePoultry(records: PoultryRecord[], farmName?: string): PoultrySummary {
  const rows = (farmName ? records.filter((row) => row.farmName === farmName) : records).map(
    (row) => normalizePoultryRecord(row) as PoultryRecord,
  );
  const dailyByKey = new Map<string, PoultryRecord>();
  for (const row of rows.filter((item) => (item.kind || "daily") === "daily")) {
    const key = dailyKey(row);
    const previous = dailyByKey.get(key);
    const stamp = row.correctedAt || row.createdAt;
    const previousStamp = previous ? previous.correctedAt || previous.createdAt : "";
    if (!previous || stamp >= previousStamp) dailyByKey.set(key, row);
  }
  const daily = [...dailyByKey.values()];
  const eggsCollected = daily.reduce((sum, row) => sum + row.eggsCollected, 0);
  const deaths = daily.reduce((sum, row) => sum + row.deaths, 0);
  const feedKg = daily.reduce((sum, row) => sum + row.feedKg, 0);
  const ordered = [...rows].sort(
    (a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt),
  );
  const latestByFlock = new Map<string, PoultryRecord>();
  const enteredByFlock = new Map<string, number>();
  for (const row of ordered) {
    const key = flockKey(row);
    if (!enteredByFlock.has(key)) enteredByFlock.set(key, row.openingBirds);
    else if (row.kind === "addition" || row.kind === "transfer_in") {
      enteredByFlock.set(key, (enteredByFlock.get(key) || 0) + row.birdsMoved);
    }
    latestByFlock.set(key, row);
  }
  const latestBirds = [...latestByFlock.values()].reduce((sum, row) => sum + closingBirds(row), 0);
  const birdDays = daily.reduce((sum, row) => sum + closingBirds(row), 0);
  const entered = [...enteredByFlock.values()].reduce((sum, count) => sum + count, 0);
  return {
    records: rows.length,
    eggsCollected,
    deaths,
    feedKg,
    latestBirds,
    birdDays,
    mortalityRate: entered > 0 ? deaths / entered : 0,
    eggsPerBirdDay: birdDays > 0 ? eggsCollected / birdDays : 0,
    feedKgPerBirdDay: birdDays > 0 ? feedKg / birdDays : 0,
  };
}

export function correctPoultryRecord(
  records: PoultryRecord[],
  id: string,
  patch: Partial<PoultryRecord>,
  correctedAt = new Date().toISOString(),
): { records: PoultryRecord[]; errors: string[] } {
  const current = records.find((row) => row.id === id);
  if (!current) return { records, errors: ["The record to correct was not found."] };
  const next = normalizePoultryRecord({ ...current, ...patch, id, correctedAt }) as PoultryRecord;
  const errors = validatePoultryRecord(next, records, id);
  if (errors.length) return { records, errors };
  return {
    records: records.map((row) => (row.id === id ? next : row)),
    errors: [],
  };
}

/** Clearly marked test rows for a PoshPOULE pilot. Not live farm results. */
export function poshpoulePilotRecords(now = "2026-12-19T00:00:00.000Z"): Omit<PoultryRecord, "id">[] {
  return [
    {
      farmName: "PoshPOULE pilot",
      flockName: "TEST layers A",
      birdType: "layer",
      date: "2026-12-17",
      kind: "daily",
      openingBirds: 120,
      deaths: 1,
      birdsMoved: 0,
      eggsCollected: 96,
      feedKg: 14.5,
      notes: "Pilot test record. Not a live production figure.",
      pilotTest: true,
      createdAt: now,
    },
    {
      farmName: "PoshPOULE pilot",
      flockName: "TEST layers A",
      birdType: "layer",
      date: "2026-12-18",
      kind: "daily",
      openingBirds: 119,
      deaths: 0,
      birdsMoved: 0,
      eggsCollected: 101,
      feedKg: 14.2,
      notes: "Pilot test record. Not a live production figure.",
      pilotTest: true,
      createdAt: now,
    },
  ];
}
