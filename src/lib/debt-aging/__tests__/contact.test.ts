import { describe, expect, it } from "vitest";

import { debtReplyTo, paymentContactOf, reminderGreeting } from "../contact";

const card = {
  paymentEmail: null,
  contactName: "מיכאל",
  contactEmail: "office@supplier.co.il",
  secondaryContactName: "דנה",
  secondaryContactEmail: "dana@supplier.co.il",
};

describe("paymentContactOf", () => {
  it("writes to the main contact and greets them by name", () => {
    expect(paymentContactOf(card)).toEqual({ email: "office@supplier.co.il", name: "מיכאל" });
  });

  it("falls back to the secondary contact, with the secondary contact's name", () => {
    expect(paymentContactOf({ ...card, contactEmail: " " })).toEqual({ email: "dana@supplier.co.il", name: "דנה" });
  });

  it("a payment email nobody on the card owns gets no name", () => {
    expect(paymentContactOf({ ...card, paymentEmail: "pay@supplier.co.il" })).toEqual({
      email: "pay@supplier.co.il",
      name: null,
    });
  });

  it("a payment email that is a contact's address keeps that contact's name", () => {
    expect(paymentContactOf({ ...card, paymentEmail: " Dana@Supplier.co.il " })).toEqual({
      email: "Dana@Supplier.co.il",
      name: "דנה",
    });
  });

  it("a blank name is no name, and no address is no contact", () => {
    expect(paymentContactOf({ ...card, contactName: "  " }).name).toBeNull();
    expect(
      paymentContactOf({ ...card, contactEmail: null, secondaryContactEmail: null })
    ).toEqual({ email: null, name: null });
  });
});

describe("reminderGreeting", () => {
  it("greets by name, or just שלום", () => {
    expect(reminderGreeting("מיכאל")).toBe("שלום מיכאל,");
    expect(reminderGreeting(null)).toBe("שלום,");
  });
});

describe("debtReplyTo", () => {
  it("is the office mailbox alone when nothing is configured", () => {
    expect(debtReplyTo(undefined)).toEqual(["office@latable.co.il"]);
    expect(debtReplyTo("")).toEqual(["office@latable.co.il"]);
  });

  it("adds every configured address, skipping junk and repeats", () => {
    expect(debtReplyTo(" reut@example.com, not-an-email ,office@latable.co.il, b@example.com")).toEqual([
      "office@latable.co.il",
      "reut@example.com",
      "b@example.com",
    ]);
  });
});
