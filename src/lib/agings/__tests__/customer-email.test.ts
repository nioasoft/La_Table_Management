import { afterEach, expect, it, vi } from "vitest";

import type { CustomerPlan } from "../customers";
import { customerEmail } from "../emails";

afterEach(() => vi.unstubAllEnvs());

const plan: CustomerPlan = {
  partyKey: "client:c1",
  name: "לקוח",
  clientId: "c1",
  email: "orders@example.com",
  contactName: null,
  termsDays: 30,
  unreadTerms: null,
  paused: false,
  lines: [],
  status: "send",
  totalOwed: 100,
  oldestOpenDate: "2026-10-01",
  dueDate: "2026-11-30",
  nextDate: null,
  lastSentOn: null,
  remindersSent: 0,
};

it("sends customers' answers to the office and the customers' address, not to the commission suppliers' one", async () => {
  vi.stubEnv("DEBT_REMINDER_REPLY_TO", "suppliers@example.com");
  vi.stubEnv("CUSTOMER_REMINDER_REPLY_TO", "books@example.com");
  expect((await customerEmail(plan)).replyTo).toEqual(["office@latable.co.il", "books@example.com"]);
  vi.stubEnv("CUSTOMER_REMINDER_REPLY_TO", "");
  expect((await customerEmail(plan)).replyTo).toEqual(["office@latable.co.il"]);
});
