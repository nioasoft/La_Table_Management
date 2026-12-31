/** What the "ממתינים לאישור" number is made of. Queue rows are not part of the number. */
export function pendingApprovalSubtitle(sessions: number, files: number, queueRows: number): string {
  const parts = [
    ...(sessions > 0 ? [sessions === 1 ? "התאמה אחת" : `${sessions} התאמות`] : []),
    ...(files > 0 ? [files === 1 ? "קובץ אחד" : `${files} קבצים`] : []),
  ];
  const counted = parts.length > 0 ? parts.join(" · ") : "אין מה לאשר";
  return queueRows > 0 ? `${counted} (בנפרד, בתור לבדיקה: ${queueRows})` : counted;
}
