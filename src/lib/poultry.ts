/** Poultry record calculations for controlled farm testing. */

export interface PoultryRecord {
  id: string;
  farmName: string;
  flockName: string;
  birdType: string;
  date: string;
  openingBirds: number;
  deaths: number;
  eggsCollected: number;
  feedKg: number;
  notes: string;
  pilotTest: boolean;
  createdAt: string;
}

export interface PoultrySummary {
  records: number;
  eggsCollected: number;
  deaths: number;
  feedKg: number;
  latestBirds: number;
  mortalityRate: number;
  eggsPerBird: number;
  feedKgPerBird: number;
}

export function closingBirds(record: Pick<PoultryRecord, "openingBirds" | "deaths">): number {
  return Math.max(0, record.openingBirds - record.deaths);
}

export function validatePoultryRecord(input: Partial<PoultryRecord>): string[] {
  const errors: string[] = [];
  if (!input.farmName?.trim()) errors.push("Farm name is required.");
  if (!input.flockName?.trim()) errors.push("Flock name is required.");
  if (!input.date) errors.push("Date is required.");
  const opening = Number(input.openingBirds);
  const deaths = Number(input.deaths);
  const eggs = Number(input.eggsCollected);
  const feed = Number(input.feedKg);
  if (!Number.isFinite(opening) || opening < 0) errors.push("Opening birds must be zero or more.");
  if (!Number.isFinite(deaths) || deaths < 0) errors.push("Deaths must be zero or more.");
  if (Number.isFinite(opening) && Number.isFinite(deaths) && deaths > opening) {
    errors.push("Deaths cannot exceed the opening bird count.");
  }
  if (!Number.isFinite(eggs) || eggs < 0) errors.push("Eggs collected must be zero or more.");
  if (!Number.isFinite(feed) || feed < 0) errors.push("Feed must be zero or more.");
  return errors;
}

export function summarizePoultry(records: PoultryRecord[], farmName?: string): PoultrySummary {
  const rows = farmName
    ? records.filter((row) => row.farmName === farmName)
    : records;
  const eggsCollected = rows.reduce((sum, row) => sum + row.eggsCollected, 0);
  const deaths = rows.reduce((sum, row) => sum + row.deaths, 0);
  const feedKg = rows.reduce((sum, row) => sum + row.feedKg, 0);
  const ordered = [...rows].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  const latestByFlock = new Map<string, PoultryRecord>();
  const openingByFlock = new Map<string, number>();
  for (const row of ordered) {
    const key = `${row.farmName}|${row.flockName}`;
    if (!openingByFlock.has(key)) openingByFlock.set(key, row.openingBirds);
    latestByFlock.set(key, row);
  }
  const latestBirds = [...latestByFlock.values()].reduce((sum, row) => sum + closingBirds(row), 0);
  const openingBase = [...openingByFlock.values()].reduce((sum, count) => sum + count, 0);
  return {
    records: rows.length,
    eggsCollected,
    deaths,
    feedKg,
    latestBirds,
    mortalityRate: openingBase > 0 ? deaths / openingBase : 0,
    eggsPerBird: latestBirds > 0 ? eggsCollected / latestBirds : 0,
    feedKgPerBird: latestBirds > 0 ? feedKg / latestBirds : 0,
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
      openingBirds: 120,
      deaths: 1,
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
      openingBirds: 119,
      deaths: 0,
      eggsCollected: 101,
      feedKg: 14.2,
      notes: "Pilot test record. Not a live production figure.",
      pilotTest: true,
      createdAt: now,
    },
  ];
}
