import type { CSSProperties } from "react";

const text: CSSProperties = {
  color: "#333333",
  fontSize: "14px",
  lineHeight: "24px",
  margin: "16px 0",
  textAlign: "right",
};

/** Shared by the emails of the customer, supplier and intercompany agings. */
export const emailStyles = {
  section: { padding: "0 20px" },
  text,
  heading: { ...text, color: "#111827", fontSize: "18px", fontWeight: "600", lineHeight: "28px" },
  subheading: { ...text, color: "#111827", fontSize: "15px", fontWeight: "600", margin: "24px 0 8px" },
  details: { ...text, lineHeight: "28px", backgroundColor: "#f9fafb", padding: "12px 16px", borderRadius: "6px" },
  table: { width: "100%", borderCollapse: "collapse", fontSize: "14px", color: "#333333" },
  th: { textAlign: "right", padding: "8px", borderBottom: "2px solid #e5e7eb", color: "#111827" },
  td: { textAlign: "right", padding: "8px", borderBottom: "1px solid #e5e7eb" },
} satisfies Record<string, CSSProperties>;
