import { describe, it, expect } from "vitest";
import { computeAgreementExpiryDates } from "../agreement-expiry-vars";

describe("computeAgreementExpiryDates", () => {
  it("names the real end date, not the reminder date, for an important date", () => {
    // מינה טומיי עין שמר: ends 1.5.2027, reminder 6 months before (1.11.2026)
    const r = computeAgreementExpiryDates({
      reminderDate: "2026-11-01",
      importantDate: { endDate: "2027-05-01", reminderDate: "2026-11-01" },
      fallbackNoticeDays: 90,
      today: "2026-11-01",
    });
    expect(r.expiryDate).toBe("1.5.2027");
    expect(r.advanceNoticeDays).toBe(181);
    expect(r.daysRemaining).toBe(181);
  });

  it("keeps the reminder date as the end date for field-based reminders", () => {
    const r = computeAgreementExpiryDates({
      reminderDate: "2027-01-31",
      importantDate: null,
      fallbackNoticeDays: 90,
      today: "2027-01-01",
    });
    expect(r.expiryDate).toBe("31.1.2027");
    expect(r.advanceNoticeDays).toBe(90);
    expect(r.daysRemaining).toBe(30);
  });

  it("never reports negative days after the end date", () => {
    const r = computeAgreementExpiryDates({
      reminderDate: "2026-01-01",
      importantDate: null,
      fallbackNoticeDays: 30,
      today: "2026-02-01",
    });
    expect(r.daysRemaining).toBe(0);
  });
});
