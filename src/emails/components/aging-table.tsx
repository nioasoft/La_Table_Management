import * as React from "react";

import { emailStyles as s } from "./aging-styles";

/** A plain HTML table: the one layout every mail client shows the same way. */
export function AgingTable({ head, rows }: { head: readonly string[]; rows: ReadonlyArray<readonly string[]> }) {
  return (
    <table dir="rtl" style={s.table}>
      <thead>
        <tr>
          {head.map((h) => (
            <th key={h} style={s.th}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((cells, i) => (
          <tr key={i}>
            {cells.map((cell, j) => (
              <td key={j} style={s.td}>
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
