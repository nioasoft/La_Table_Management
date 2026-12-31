import { Link, Section, Text } from "@react-email/components";
import * as React from "react";

import { EmailLayout } from "./components/email-layout";

export interface DebtEscalationEmailProps {
  suppliers: ReadonlyArray<{
    name: string;
    amount: string;
    oldestInvoice: string;
    remindersSent: number;
    lastSent: string;
  }>;
}

/** Internal alert to Reut: suppliers that still owe after five payment reminders. */
export function DebtEscalationEmail({ suppliers }: DebtEscalationEmailProps) {
  return (
    <EmailLayout preview="ספקים שלא שילמו אחרי 5 תזכורות">
      <Section style={section}>
        <Text style={heading}>לא שילמו אחרי 5 תזכורות</Text>
        <Text style={text}>
          הספקים האלה קיבלו לפחות 5 תזכורות תשלום, והחוב שלהם עדיין פתוח בחשבשבת. כדאי לפנות אליהם ישירות.
        </Text>
        {suppliers.map((s) => (
          <Text key={s.name} style={details}>
            <strong>{s.name}</strong>: {s.amount}
            <br />
            חשבונית פתוחה מ-{s.oldestInvoice}. נשלחו {s.remindersSent} תזכורות, האחרונה ב-{s.lastSent}.
          </Text>
        ))}
        <Text style={text}>
          התזכורות האוטומטיות ממשיכות. אפשר להשהות ספק{" "}
          <Link href="https://www.latable.co.il/admin/debt-aging">במסך גיול חובות עמלות רשת</Link>.
        </Text>
      </Section>
    </EmailLayout>
  );
}

const section: React.CSSProperties = { padding: "0 20px" };

const text: React.CSSProperties = {
  color: "#333333",
  fontSize: "14px",
  lineHeight: "24px",
  margin: "16px 0",
  textAlign: "right",
};

const heading: React.CSSProperties = {
  ...text,
  color: "#111827",
  fontSize: "18px",
  fontWeight: "600",
  lineHeight: "28px",
};

const details: React.CSSProperties = {
  ...text,
  backgroundColor: "#f9fafb",
  padding: "12px 16px",
  borderRadius: "6px",
};
