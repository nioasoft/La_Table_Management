import { sql, type SQL } from "drizzle-orm";
import { uploadedFile, type BkmvProcessingResult } from "@/db/schema";

/**
 * Selects `bkmvProcessingResult` with a single key in it, so a report over many
 * files does not load a few hundred KB of JSON per file to read one field.
 *
 * Reads like the whole column: a value that is not a JSON object (e.g. an object
 * stored as a string) is returned as is and decoded by the column itself. The key
 * is extracted once because every read of the column decompresses all of it.
 */
export function bkmvResultPart<K extends keyof BkmvProcessingResult>(
  key: K
): SQL<Pick<BkmvProcessingResult, K> | null> {
  const column = uploadedFile.bkmvProcessingResult;
  return sql`(
    select case
      when part is not null then jsonb_build_object(${key}::text, part)
      when jsonb_typeof(${column}) <> 'object' then ${column}
    end
    from (select ${column} -> ${key}::text as part offset 0) as extracted
  )`.mapWith(column) as SQL<Pick<BkmvProcessingResult, K> | null>;
}
