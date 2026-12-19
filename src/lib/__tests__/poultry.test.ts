import { describe, expect, it } from "vitest";
import {
  closingBirds,
  correctPoultryRecord,
  findDuplicateSubmission,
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
  kind: "daily",
  openingBirds: 100,
  deaths: 2,
  birdsMoved: 0,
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

  it("rejects fractional counts and invalid dates", () => {
    expect(validatePoultryRecord({ ...base, openingBirds: 10.5 })).toContain(
      "Opening birds must be a whole number, zero or more.",
    );
    expect(validatePoultryRecord({ ...base, eggsCollected: 3.2 })).toContain(
      "Eggs collected must be a whole number, zero or more.",
    );
    expect(validatePoultryRecord({ ...base, deaths: 1.1 })).toContain(
      "Deaths must be a whole number, zero or more.",
    );
    expect(validatePoultryRecord({ ...base, date: "2026-02-31" })).toContain(
      "Date must be a real calendar day.",
    );
    expect(validatePoultryRecord({ ...base, date: "18-12-2026" })).toContain(
      "Date must be a real calendar day.",
    );
  });

  it("rejects missing inputs", () => {
    const errors = validatePoultryRecord({});
    expect(errors).toContain("Farm name is required.");
    expect(errors).toContain("Flock name is required.");
    expect(errors).toContain("Date is required.");
    expect(errors).toContain("Bird type is required.");
  });

  it("rejects a second daily record and an identical resubmission", () => {
    expect(validatePoultryRecord({ ...base, id: "2" }, [base])).toContain(
      "A daily record already exists for this farm, flock, and date. Correct that record instead.",
    );
    expect(findDuplicateSubmission([base], base)?.id).toBe("1");
  });

  it("uses bird-days for egg and feed rates, and birds entered for mortality", () => {
    const summary = summarizePoultry([
      base,
      { ...base, id: "2", farmName: "Other farm", eggsCollected: 10 },
    ], "PoshPOULE pilot");
    expect(summary.records).toBe(1);
    expect(summary.eggsCollected).toBe(80);
    expect(summary.latestBirds).toBe(98);
    expect(summary.birdDays).toBe(98);
    expect(summary.mortalityRate).toBeCloseTo(0.02);
    expect(summary.eggsPerBirdDay).toBeCloseTo(80 / 98);
    expect(summary.feedKgPerBirdDay).toBeCloseTo(12 / 98);
  });

  it("keeps farms and flocks separate", () => {
    const twoFlocks = summarizePoultry([
      base,
      { ...base, id: "3", flockName: "TEST layers B", date: "2026-12-19", openingBirds: 10, deaths: 0, eggsCollected: 8, feedKg: 1 },
      { ...base, id: "4", farmName: "Other farm", openingBirds: 50, deaths: 5, eggsCollected: 20, feedKg: 4 },
    ]);
    expect(twoFlocks.latestBirds).toBe(153);
    expect(twoFlocks.birdDays).toBe(98 + 10 + 45);
    expect(closingBirds(base)).toBe(98);
  });

  it("does not double-count a duplicate day that slipped into storage", () => {
    const duplicate = { ...base, id: "dup", eggsCollected: 80, feedKg: 12 };
    const summary = summarizePoultry([base, duplicate]);
    expect(summary.eggsCollected).toBe(80);
    expect(summary.deaths).toBe(2);
    expect(summary.feedKg).toBe(12);
    expect(summary.birdDays).toBe(98);
    expect(validatePoultryRecord(duplicate, [base])).toContain(
      "A daily record already exists for this farm, flock, and date. Correct that record instead.",
    );
  });

  it("records additions, transfers, sales, and removals", () => {
    const added: PoultryRecord = {
      ...base,
      id: "add",
      date: "2026-12-19",
      kind: "addition",
      openingBirds: 98,
      deaths: 0,
      birdsMoved: 10,
      eggsCollected: 0,
      feedKg: 0,
    };
    const sold: PoultryRecord = {
      ...added,
      id: "sale",
      kind: "sale",
      openingBirds: 108,
      birdsMoved: 4,
      createdAt: "2026-12-19T01:00:00.000Z",
    };
    expect(closingBirds(added)).toBe(108);
    expect(closingBirds(sold)).toBe(104);
    expect(validatePoultryRecord(added, [base])).toEqual([]);
    const summary = summarizePoultry([base, added, sold]);
    expect(summary.latestBirds).toBe(104);
    expect(summary.mortalityRate).toBeCloseTo(2 / 110);
    expect(validatePoultryRecord({ ...sold, birdsMoved: 200 })).toContain(
      "Birds moved cannot exceed the opening bird count.",
    );
    const transferOut: PoultryRecord = { ...sold, id: "out", kind: "transfer_out", birdsMoved: 2, openingBirds: 104 };
    const removal: PoultryRecord = { ...sold, id: "gone", kind: "removal", birdsMoved: 1, openingBirds: 102 };
    expect(closingBirds(transferOut)).toBe(102);
    expect(closingBirds(removal)).toBe(101);
  });

  it("corrects a historical record without creating a second daily row", () => {
    const corrected = correctPoultryRecord([base], "1", { eggsCollected: 70 }, "2026-12-19T12:00:00.000Z");
    expect(corrected.errors).toEqual([]);
    expect(corrected.records).toHaveLength(1);
    expect(corrected.records[0].eggsCollected).toBe(70);
    expect(corrected.records[0].correctedAt).toBe("2026-12-19T12:00:00.000Z");
    const blocked = correctPoultryRecord(
      [base, { ...base, id: "2", date: "2026-12-19" }],
      "2",
      { date: "2026-12-18" },
    );
    expect(blocked.errors).toContain(
      "A daily record already exists for this farm, flock, and date. Correct that record instead.",
    );
  });

  it("marks pilot rows as test data", () => {
    const rows = poshpoulePilotRecords();
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.pilotTest && row.notes.includes("Pilot test"))).toBe(true);
    const summary = summarizePoultry(rows.map((row, index) => ({ ...row, id: String(index) })));
    expect(summary.latestBirds).toBe(119);
    expect(summary.eggsCollected).toBe(197);
    expect(summary.deaths).toBe(1);
    expect(summary.feedKg).toBeCloseTo(28.7);
    expect(summary.birdDays).toBe(238);
  });
});
