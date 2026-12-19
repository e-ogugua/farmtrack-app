import { describe, expect, it } from "vitest";
import {
  closingBirds,
  poshpoulePilotRecords,
  summarizePoultry,
  validatePoultryRecord,
  type PoultryRecord,
} from "../poultry";

const base: PoultryRecord = {
  id: "1",
  farmName: "PoshPOULE pilot",
  flockName: "TEST layers A",
  birdType: "layer",
  date: "2026-12-18",
  openingBirds: 100,
  deaths: 2,
  eggsCollected: 80,
  feedKg: 12,
  notes: "",
  pilotTest: true,
  createdAt: "2026-12-18T00:00:00.000Z",
};

describe("poultry records", () => {
  it("rejects deaths above the opening count", () => {
    expect(validatePoultryRecord({ ...base, deaths: 101 })).toContain(
      "Deaths cannot exceed the opening bird count.",
    );
  });

  it("summarizes eggs, feed, and mortality for one farm", () => {
    const summary = summarizePoultry([
      base,
      { ...base, id: "2", farmName: "Other farm", eggsCollected: 10 },
    ], "PoshPOULE pilot");
    expect(summary.records).toBe(1);
    expect(summary.eggsCollected).toBe(80);
    expect(summary.latestBirds).toBe(98);
    expect(summary.mortalityRate).toBeCloseTo(0.02);
    const twoFlocks = summarizePoultry([
      base,
      { ...base, id: "3", flockName: "TEST layers B", date: "2026-12-19", openingBirds: 10, deaths: 0, eggsCollected: 8 },
    ]);
    expect(twoFlocks.latestBirds).toBe(108);
    expect(closingBirds(base)).toBe(98);
  });

  it("marks pilot rows as test data", () => {
    const rows = poshpoulePilotRecords();
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.pilotTest && row.notes.includes("Pilot test"))).toBe(true);
  });
});
