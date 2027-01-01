import { Section, Text } from "@react-email/components";
import * as React from "react";

import { EmailLayout } from "./components/email-layout";
import { emailStyles as s } from "./components/aging-styles";

export interface CustomerDebtReminderProps {
  greeting: string;
  oldestDate: string;
  dueDate: string;
  lines: readonly string[];
}

/** Payment reminder to a customer. No grand total, as Reut asked for the commission suppliers' email. */
export function CustomerDebtReminderEmail({ greeting, oldestDate, dueDate, lines }: CustomerDebtReminderProps) {
  return (
    <EmailLayout preview="תזכורת תשלום: יתרה פתוחה" repliesWelcome>
      <Section style={s.section}>
        <Text style={s.heading}>תזכורת לתשלום</Text>
        <Text style={s.text}>{greeting}</Text>
        <Text style={s.text}>
          לפי הרישומים שלנו, נכון להיום קיימת יתרה פתוחה לתשלום. החשבונית הפתוחה היא מתאריך {oldestDate}, ומועד
          התשלום שלה היה {dueDate}.
        </Text>
        <Text style={s.details}>
          {lines.map((line, i) => (
            <React.Fragment key={line}>
              {i > 0 && <br />}
              {line}
            </React.Fragment>
          ))}
        </Text>
        <Text style={s.text}>
          נודה להסדרת התשלום בהקדם. אם התשלום כבר בוצע, אפשר להשיב למייל הזה עם האסמכתא ונעדכן אצלנו.
        </Text>
      </Section>
    </EmailLayout>
  );
}
