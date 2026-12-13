import { describe, expect, it } from "vitest";

import {
  addDays,
  dueDateFor,
  expectedPaymentDate,
  firstReminderDate,
  israelToday,
  isReminderSlot,
  latestSlotOnOrBefore,
  reminderDecision,
} from "@/lib/debt-aging/schedule";

const everyDay = () => true;
/** Fri/Sat off, nothing else: enough to test the workday rule without hebcal. */
const noWeekend = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return dow !== 5 && dow !== 6;
};

describe("dueDateFor (שוטף+30)", () => {
  it("is the last day of the month after the invoice month — Reut's example: 31/10 → 30/11", () => {
    expect(dueDateFor("2026-10-31")).toBe("2026-11-30");
  });
  it("lands on month end, not 30 days later — Reut 06/12: a 30/09 invoice is due 31/10", () => {
    expect(dueDateFor("2026-09-30")).toBe("2026-10-31");
    expect(dueDateFor("2026-09-01")).toBe("2026-10-31");
  });
  it("handles February and year rollover", () => {
    expect(dueDateFor("2026-01-31")).toBe("2026-02-28");
    expect(dueDateFor("2026-02-10")).toBe("2026-03-31");
    expect(dueDateFor("2026-12-05")).toBe("2027-01-31");
  });
});

describe("expectedPaymentDate (supplier's own payment day)", () => {
  it("is plain שוטף+30 when the supplier has no payment day", () => {
    expect(expectedPaymentDate("2026-10-31", null)).toBe("2026-11-30");
  });
  it("moves to the supplier's payment day on or after שוטף+30 — Asaf's example: pays on the 5th", () => {
    expect(expectedPaymentDate("2026-10-31", 5)).toBe("2026-12-05");
    expect(expectedPaymentDate("2026-10-31", 10)).toBe("2026-12-10");
  });
  it("never moves earlier than שוטף+30", () => {
    // Due 31/10; a supplier who pays on the 25th (or 30th) pays it in November, not October.
    expect(expectedPaymentDate("2026-09-30", 25)).toBe("2026-11-25");
    expect(expectedPaymentDate("2026-09-30", 30)).toBe("2026-11-30");
    expect(expectedPaymentDate("2026-09-30", 31)).toBe("2026-10-31");
  });
  it("reads day 31 (or 29/30 in February) as the month's last day", () => {
    expect(expectedPaymentDate("2026-10-15", 31)).toBe("2026-11-30");
    expect(expectedPaymentDate("2025-12-20", 29)).toBe("2026-02-28");
  });
  it("rolls over the year", () => {
    expect(expectedPaymentDate("2026-11-30", 5)).toBe("2027-01-05");
  });
});

describe("firstReminderDate", () => {
  it("is the due date itself without a payment day (Reut: first email on 30/11)", () => {
    expect(firstReminderDate("2026-10-31", null)).toBe("2026-11-30");
  });
  it("is the day after the supplier's payment day", () => {
    expect(firstReminderDate("2026-10-31", 5)).toBe("2026-12-06");
    expect(firstReminderDate("2026-10-31", 10)).toBe("2026-12-11");
  });
  it("keeps the 5-4-3-2-daily calendar from there", () => {
    const start = firstReminderDate("2026-10-31", 5);
    const sends: string[] = [];
    for (let day = "2026-12-01"; day <= "2026-12-22"; day = addDays(day, 1)) {
      const d = reminderDecision({ startDate: start, today: day, lastSentOn: sends.at(-1) ?? null, isWorkday: everyDay });
      if (d.send) sends.push(day);
    }
    expect(sends).toEqual(["2026-12-06", "2026-12-11", "2026-12-15", "2026-12-18", "2026-12-20", "2026-12-21", "2026-12-22"]);
  });
});

describe("isReminderSlot (n = business days since the first reminder)", () => {
  it("fires on the due date, then after 5, 4, 3 and 2 business days, then daily", () => {
    const slots = Array.from({ length: 20 }, (_, n) => n).filter(isReminderSlot);
    expect(slots).toEqual([0, 5, 9, 12, 14, 15, 16, 17, 18, 19]);
  });
  it("never fires before the due date", () => {
    expect(isReminderSlot(-1)).toBe(false);
  });
});

describe("latestSlotOnOrBefore", () => {
  it("is null before the due date", () => {
    expect(latestSlotOnOrBefore("2026-11-30", "2026-11-29", everyDay)).toBeNull();
  });
  it("finds the last slot reached", () => {
    expect(latestSlotOnOrBefore("2026-11-30", "2026-11-30", everyDay)).toBe("2026-11-30");
    expect(latestSlotOnOrBefore("2026-11-30", "2026-12-04", everyDay)).toBe("2026-11-30");
    expect(latestSlotOnOrBefore("2026-11-30", "2026-12-05", everyDay)).toBe("2026-12-05");
    expect(latestSlotOnOrBefore("2026-11-30", "2026-12-20", everyDay)).toBe("2026-12-20");
  });
  it("counts business days, skipping Friday and Saturday", () => {
    // Due Mon 30/11: the 5th business day after it is Mon 07/12, not Sat 05/12.
    expect(latestSlotOnOrBefore("2026-11-30", "2026-12-06", noWeekend)).toBe("2026-11-30");
    expect(latestSlotOnOrBefore("2026-11-30", "2026-12-07", noWeekend)).toBe("2026-12-07");
  });
  it("in the daily phase, is the last business day reached", () => {
    // Due 31/10, long past: on Saturday 12/12 the last slot is Thursday 12/10.
    expect(latestSlotOnOrBefore("2026-10-31", "2026-12-12", noWeekend)).toBe("2026-12-10");
  });
});

describe("reminderDecision", () => {
  const due = "2026-11-30";

  it("waits until the due date", () => {
    const d = reminderDecision({ startDate: due, today: "2026-11-20", lastSentOn: null, isWorkday: everyDay });
    expect(d).toMatchObject({ send: false, reason: "not_due", nextDate: "2026-11-30" });
  });

  it("sends on the due date", () => {
    const d = reminderDecision({ startDate: due, today: "2026-11-30", lastSentOn: null, isWorkday: everyDay });
    expect(d).toMatchObject({ send: true, reason: "send" });
  });

  it("does not repeat inside a gap and names the next slot", () => {
    const d = reminderDecision({ startDate: due, today: "2026-12-02", lastSentOn: "2026-11-30", isWorkday: everyDay });
    expect(d).toMatchObject({ send: false, reason: "already_sent", nextDate: "2026-12-05" });
  });

  it("catches up once on a slot the cron missed", () => {
    // Slot 12/05 passed without a send; on 12/07 one catch-up goes out.
    const d = reminderDecision({ startDate: due, today: "2026-12-07", lastSentOn: "2026-11-30", isWorkday: everyDay });
    expect(d.send).toBe(true);
  });

  it("never sends twice on the same day", () => {
    const d = reminderDecision({ startDate: due, today: "2026-12-20", lastSentOn: "2026-12-20", isWorkday: everyDay });
    expect(d).toMatchObject({ send: false, reason: "already_sent", nextDate: "2026-12-21" });
  });

  it("holds a due reminder over the weekend and sends on the next workday", () => {
    // 2026-12-04 is a Friday, 12-05 Saturday, 12-06 Sunday.
    const fri = reminderDecision({ startDate: "2026-12-04", today: "2026-12-04", lastSentOn: null, isWorkday: noWeekend });
    expect(fri).toMatchObject({ send: false, reason: "not_workday", nextDate: "2026-12-06" });
    const sun = reminderDecision({ startDate: "2026-12-04", today: "2026-12-06", lastSentOn: null, isWorkday: noWeekend });
    expect(sun.send).toBe(true);
  });

  it("names the next slot five business days on, past the weekend", () => {
    // Due Sun 11/29 → business days Mon, Tue, Wed, Thu, then Sun 12/06 is the 5th.
    const d = reminderDecision({ startDate: "2026-11-29", today: "2026-11-30", lastSentOn: "2026-11-29", isWorkday: noWeekend });
    expect(d.nextDate).toBe("2026-12-06");
  });
});

describe("business-day calendar (Reut 13/12: the 5-4-3-2 gaps count business days)", () => {
  function sendsBetween(start: string, from: string, to: string, isWorkday: (iso: string) => boolean) {
    const sends: string[] = [];
    for (let day = from; day <= to; day = addDays(day, 1)) {
      const d = reminderDecision({ startDate: start, today: day, lastSentOn: sends.at(-1) ?? null, isWorkday });
      if (d.send) sends.push(day);
    }
    return sends;
  }

  it("spaces the reminders 5, 4, 3 and 2 business days apart, then every business day", () => {
    // Due Mon 30/11. Fridays and Saturdays are neither sent on nor counted.
    expect(sendsBetween("2026-11-30", "2026-11-25", "2026-12-27", noWeekend)).toEqual([
      "2026-11-30", // due date
      "2026-12-07", // +5 business days (Tue, Wed, Thu, Sun, Mon)
      "2026-12-13", // +4
      "2026-12-16", // +3
      "2026-12-20", // +2, daily from here
      "2026-12-21",
      "2026-12-22",
      "2026-12-23",
      "2026-12-24",
      "2026-12-27",
    ]);
  });

  it("starts on the first business day when the due date is a Friday", () => {
    // Due Fri 04/12 → first reminder Sun 06/12, the next one 5 business days later, Sun 13/12.
    expect(sendsBetween("2026-12-04", "2026-12-01", "2026-12-13", noWeekend)).toEqual(["2026-12-06", "2026-12-13"]);
  });

  it("does not count a holiday that falls on a weekday", () => {
    // Mon 07/12 marked as a holiday: the 5th business day after Mon 30/11 moves to Tue 08/12.
    const withHoliday = (iso: string) => iso !== "2026-12-07" && noWeekend(iso);
    expect(sendsBetween("2026-11-30", "2026-11-30", "2026-12-08", withHoliday)).toEqual(["2026-11-30", "2026-12-08"]);
  });

  it("sends one email on Sunday after a weekend in the daily phase, never two", () => {
    const fri = reminderDecision({ startDate: "2026-10-31", today: "2026-12-11", lastSentOn: "2026-12-10", isWorkday: noWeekend });
    expect(fri).toMatchObject({ send: false, reason: "already_sent", nextDate: "2026-12-13" });
    const sun = reminderDecision({ startDate: "2026-10-31", today: "2026-12-13", lastSentOn: "2026-12-10", isWorkday: noWeekend });
    expect(sun.send).toBe(true);
  });
});

describe("date helpers", () => {
  it("addDays works on calendar dates", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("israelToday reads the Israel calendar date, not UTC", () => {
    // 23:30 UTC on 12/06 is already 12/07 in Israel (UTC+2).
    expect(israelToday(new Date(Date.UTC(2026, 11, 6, 23, 30)))).toBe("2026-12-07");
  });
});
