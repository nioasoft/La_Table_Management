import { sql, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";

/**
 * Select only some top-level keys of a JSONB object column.
 *
 * The processing-result columns hold every row of the uploaded file (hundreds
 * of KB each). List queries show a few summary fields, so picking them in
 * Postgres keeps the rest from crossing the network. Keys the object doesn't
 * have stay absent; a NULL column (or JSON null) gives null.
 */
export function pickJsonKeys<T extends object, K extends keyof T & string>(
  column: PgColumn,
  keys: readonly K[]
): SQL<Pick<T, K> | null> {
  const keyList = sql.join(keys.map((key) => sql`${key}`), sql`, `);
  return sql<Pick<T, K> | null>`case when jsonb_typeof(${column}) = 'object' then (
    select coalesce(jsonb_object_agg(picked.key, picked.value), '{}'::jsonb)
    from jsonb_each(${column}) as picked
    where picked.key in (${keyList})
  ) end`;
}
