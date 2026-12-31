import { describe, expect, it } from "vitest";

import { pendingApprovalSubtitle } from "../pending-approval-subtitle";

describe("pendingApprovalSubtitle", () => {
  it.each([
    [2, 1, 0, "2 התאמות · קובץ אחד"],
    [2, 0, 7, "2 התאמות (בנפרד, בתור לבדיקה: 7)"],
    [0, 0, 0, "אין מה לאשר"],
  ])("%i sessions, %i files, %i queue rows", (sessions, files, queue, expected) => {
    expect(pendingApprovalSubtitle(sessions, files, queue)).toBe(expected);
  });
});
