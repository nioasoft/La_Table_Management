import { Link, Section, Text } from "@react-email/components";
import * as React from "react";

import { emailStyles as s } from "./components/aging-styles";
import { AgingTable } from "./components/aging-table";
import { EmailLayout } from "./components/email-layout";

export interface SupplierReportRow {
  name: string;
  amount: string;
  oldest: string;
}

export interface SupplierAgingReportProps {
  companyName: string;
  cutoff: string;
  paidNoInvoice: readonly SupplierReportRow[];
  late: readonly SupplierReportRow[];
}

const cells = (r: SupplierReportRow) => [r.name, r.amount, r.oldest] as const;

/** Internal monthly report to a company's bookkeeper. */
export function SupplierAgingReportEmail({ companyName, cutoff, paidNoInvoice, late }: SupplierAgingReportProps) {
  return (
    <EmailLayout preview={`גיול ספקים: ${companyName}`} repliesWelcome>
      <Section style={s.section}>
        <Text style={s.heading}>גיול ספקים: {companyName}</Text>
        <Text style={s.text}>אלה היתרות שפתוחות היום בחשבשבת ודורשות טיפול.</Text>
        {paidNoInvoice.length > 0 && (
          <>
            <Text style={s.subheading}>שולם ואין חשבונית</Text>
            <AgingTable head={["ספק", "סכום", "תנועה פתוחה מ-"]} rows={paidNoInvoice.map(cells)} />
          </>
        )}
        {late.length > 0 && (
          <>
            <Text style={s.subheading}>חשבוניות מלפני {cutoff} שעוד לא שולמו</Text>
            <AgingTable head={["ספק", "סכום", "תנועה פתוחה מ-"]} rows={late.map(cells)} />
          </>
        )}
        <Text style={s.text}>
          הרשימה המלאה נמצאת{" "}
          <Link href="https://www.latable.co.il/admin/debt-aging/suppliers">במסך גיול ספקים</Link>.
        </Text>
      </Section>
    </EmailLayout>
  );
}
