import { Section, Text } from "@react-email/components";
import * as React from "react";

import { EmailLayout } from "./components/email-layout";

/**
 * Payment reminder to a supplier with unpaid commission invoices.
 * All props are strings so the DB template "debt_reminder" can override the
 * wording with the same {{variables}}. `debt_lines` is one line per company.
 */
export interface DebtReminderEmailProps {
  /** "שלום מיכאל," — the contact person, never the supplier's company name. */
  greeting?: string;
  supplier_name?: string;
  due_date?: string;
  oldest_date?: string;
  debt_lines?: string;
}

export function DebtReminderEmail({
  greeting = "{{greeting}}",
  due_date = "{{due_date}}",
  oldest_date = "{{oldest_date}}",
  debt_lines = "{{debt_lines}}",
}: DebtReminderEmailProps) {
  const preview = "תזכורת תשלום: יתרת עמלות פתוחה";
  return (
    <EmailLayout preview={preview} repliesWelcome>
      <Section style={section}>
        <Text style={heading}>תזכורת לתשלום עמלות</Text>
        <Text style={text}>{greeting}</Text>
        <Text style={text}>
          לפי הרישומים שלנו, נכון להיום קיימת יתרת עמלות פתוחה לתשלום. החשבונית
          הפתוחה היא מתאריך {oldest_date}, ומועד התשלום שלה היה {due_date}.
        </Text>
        <Text style={details}>
          {debt_lines.split("\n").map((lineText, i) => (
            <React.Fragment key={i}>
              {i > 0 && <br />}
              {lineText}
            </React.Fragment>
          ))}
        </Text>
        <Text style={text}>
          נודה להסדרת התשלום בהקדם. אם התשלום כבר בוצע, אפשר להשיב למייל הזה עם
          האסמכתא ונעדכן אצלנו.
        </Text>
      </Section>
    </EmailLayout>
  );
}

const section: React.CSSProperties = { padding: "0 20px" };

const heading: React.CSSProperties = {
  color: "#111827",
  fontSize: "18px",
  fontWeight: "600",
  lineHeight: "28px",
  margin: "0 0 20px",
  textAlign: "right",
};

const text: React.CSSProperties = {
  color: "#333333",
  fontSize: "14px",
  lineHeight: "24px",
  margin: "16px 0",
  textAlign: "right",
};

const details: React.CSSProperties = {
  ...text,
  lineHeight: "28px",
  backgroundColor: "#f9fafb",
  padding: "12px 16px",
  borderRadius: "6px",
};
