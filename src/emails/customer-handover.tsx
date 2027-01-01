import { Link, Section, Text } from "@react-email/components";
import * as React from "react";

import { emailStyles as s } from "./components/aging-styles";
import { EmailLayout } from "./components/email-layout";

export interface CustomerHandoverProps {
  customers: ReadonlyArray<{ name: string; amount: string; oldestInvoice: string; lastSent: string }>;
}

/** Internal alert to Reut: customers that still owe after five emails and get no more. */
export function CustomerHandoverEmail({ customers }: CustomerHandoverProps) {
  return (
    <EmailLayout preview="לקוחות שלא שילמו אחרי 5 מיילים">
      <Section style={s.section}>
        <Text style={s.heading}>לא שילמו אחרי 5 מיילים</Text>
        <Text style={s.text}>
          הלקוחות האלה קיבלו 5 מיילים והחוב שלהם עדיין פתוח בחשבשבת. המערכת לא תשלח להם עוד מיילים על החוב הזה, וכדאי
          לפנות אליהם ישירות.
        </Text>
        {customers.map((c) => (
          <Text key={c.name} style={s.details}>
            <strong>{c.name}</strong>: {c.amount}
            <br />
            חשבונית פתוחה מ-{c.oldestInvoice}. המייל האחרון נשלח ב-{c.lastSent}.
          </Text>
        ))}
        <Text style={s.text}>
          <Link href="https://www.latable.co.il/admin/debt-aging/customers">למסך גיול לקוחות</Link>
        </Text>
      </Section>
    </EmailLayout>
  );
}
