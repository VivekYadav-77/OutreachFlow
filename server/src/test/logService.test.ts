import { describe, expect, it } from "vitest";
import { buildLogDateRange, deleteLogsSchema, logQuerySchema } from "../services/logService.js";

describe("logService validation and date ranges", () => {
  it("builds full-day date bounds when times are omitted", () => {
    const range = buildLogDateRange({
      fromDate: "2026-12-01",
      toDate: "2026-12-05"
    });

    expect(range.from).toEqual(new Date(2026, 11, 1, 0, 0, 0, 0));
    expect(range.to).toEqual(new Date(2026, 11, 5, 23, 59, 59, 999));
  });

  it("builds exact date and time bounds when times are provided", () => {
    const range = buildLogDateRange({
      fromDate: "2026-12-01",
      fromTime: "08:30",
      toDate: "2026-12-01",
      toTime: "18:15"
    });

    expect(range.from).toEqual(new Date(2026, 11, 1, 8, 30, 0, 0));
    expect(range.to).toEqual(new Date(2026, 11, 1, 18, 15, 59, 999));
  });

  it("supports one-sided date bounds", () => {
    const onlyFrom = buildLogDateRange({ fromDate: "2026-12-01", fromTime: "10:00" });
    expect(onlyFrom.from).toEqual(new Date(2026, 11, 1, 10, 0, 0, 0));
    expect(onlyFrom.to).toBeUndefined();

    const onlyTo = buildLogDateRange({ toDate: "2026-12-01", toTime: "12:00" });
    expect(onlyTo.from).toBeUndefined();
    expect(onlyTo.to).toEqual(new Date(2026, 11, 1, 12, 0, 59, 999));
  });

  it("rejects inverted date/time ranges", () => {
    expect(() =>
      buildLogDateRange({
        fromDate: "2026-12-02",
        fromTime: "10:00",
        toDate: "2026-12-02",
        toTime: "09:59"
      })
    ).toThrow("From date/time cannot be after to date/time");
  });

  it("rejects times provided without dates", () => {
    expect(() => buildLogDateRange({ fromTime: "09:00" })).toThrow("From date is required");
    expect(() => buildLogDateRange({ toTime: "18:00" })).toThrow("To date is required");
  });

  it("rejects invalid calendar dates and out-of-range times", () => {
    expect(() => buildLogDateRange({ fromDate: "2026-02-31" })).toThrow("valid calendar date");
    expect(() => buildLogDateRange({ fromDate: "2026-12-01", fromTime: "25:00" })).toThrow("24-hour HH:mm");
  });

  it("accepts delete-all payload with or without optional filters", () => {
    expect(deleteLogsSchema.safeParse({ mode: "all" }).success).toBe(true);
    expect(deleteLogsSchema.safeParse({ mode: "all", level: "error", search: "timeout" }).success).toBe(true);
  });

  it("rejects range deletion when neither fromDate nor toDate is provided", () => {
    const parsed = deleteLogsSchema.safeParse({ mode: "range" });
    expect(parsed.success).toBe(false);
  });

  it("accepts valid range deletion payloads and normalizes empty strings", () => {
    const parsed = deleteLogsSchema.safeParse({
      mode: "range",
      fromDate: "2026-12-01",
      fromTime: "",
      toDate: "2026-12-10",
      toTime: "23:45",
      level: "",
      search: "  "
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.fromTime).toBeUndefined();
      expect(parsed.data.level).toBeUndefined();
      expect(parsed.data.search).toBeUndefined();
    }
  });

  it("rejects inverted range deletion payload", () => {
    const parsed = deleteLogsSchema.safeParse({
      mode: "range",
      fromDate: "2026-12-10",
      toDate: "2026-12-05"
    });
    expect(parsed.success).toBe(false);
  });

  it("validates logQuerySchema with date/time range filters", () => {
    const valid = logQuerySchema.safeParse({
      page: "2",
      limit: "50",
      level: "warn",
      fromDate: "2026-12-01",
      fromTime: "09:00",
      toDate: "2026-12-02"
    });
    expect(valid.success).toBe(true);

    const invalid = logQuerySchema.safeParse({
      fromTime: "09:00"
    });
    expect(invalid.success).toBe(false);
  });
});
