import type { SupabaseClient } from "@supabase/supabase-js";

const PAGE = 1000;
/** Every row, however many: the database hands out at most 1,000 at a time, and a total over a cut-off list would be wrong without saying so. `order` has to name one row exactly (a key, or several with commas), or a page could repeat or skip some. */
export async function allRows<T>(db: SupabaseClient, table: string, columns: string, order: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    let query = db.from(table).select(columns);
    for (const key of order.split(",")) query = query.order(key);
    const { data, error } = await query.range(from, from + PAGE - 1);
    if (error) throw error;
    out.push(...((data ?? []) as T[]));
    if ((data ?? []).length < PAGE) return out;
  }
}
