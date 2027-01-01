import { Link, Section, Text } from "@react-email/components";
import * as React from "react";

import { emailStyles as s } from "./components/aging-styles";
import { AgingTable } from "./components/aging-table";
import { EmailLayout } from "./components/email-layout";

export interface IntercompanyMismatch {
  first: string;
  firstBalance: string;
  second: string;
  secondBalance: string;
  difference: string;
}

export interface IntercompanyOverdue {
  debtor: string;
  creditor: string;
  amount: string;
  days: number;
}

export interface IntercompanyReportProps {
  mismatches: readonly IntercompanyMismatch[];
  overdue: readonly IntercompanyOverdue[];
  /** Things that kept a pair out of the comparison. */
  notes: readonly string[];
}

/** Internal alert: company pairs whose books disagree, or agree on a balance nobody paid. */
export function IntercompanyReportEmail({ mismatches, overdue, notes }: IntercompanyReportProps) {
  return (
    <EmailLayout preview="גיול בין-חברתי: יתרות לבדיקה" repliesWelcome>
      <Section style={s.section}>
        <Text style={s.heading}>גיול בין-חברתי: יתרות לבדיקה</Text>
        {mismatches.length > 0 && (
          <>
            <Text style={s.subheading}>היתרות לא תואמות</Text>
            {mismatches.map((m) => (
              <Text key={`${m.first}|${m.second}`} style={s.details}>
                <strong>
                  {m.first} מול {m.second}
                </strong>
                : פער של {m.difference}
                <br />
                בספרים של {m.first}: {m.firstBalance}
                <br />
                בספרים של {m.second}: {m.secondBalance}
              </Text>
            ))}
          </>
        )}
        {overdue.length > 0 && (
          <>
            <Text style={s.subheading}>היתרות תואמות, אבל עברו יותר מ-35 יום מסוף חודש החשבונית</Text>
            <AgingTable
              head={["מי חייבת", "למי", "סכום", "ימים"]}
              rows={overdue.map((o) => [o.debtor, o.creditor, o.amount, String(o.days)])}
            />
          </>
        )}
        {notes.map((note) => (
          <Text key={note} style={s.text}>
            {note}
          </Text>
        ))}
        <Text style={s.text}>
          הרשימה המלאה נמצאת{" "}
          <Link href="https://www.latable.co.il/admin/debt-aging/intercompany">במסך גיול בין-חברתי</Link>.
        </Text>
      </Section>
    </EmailLayout>
  );
}
