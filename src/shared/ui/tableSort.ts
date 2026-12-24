export type SortValue = string | number | boolean | null | undefined;

/** Rows in order of one column. Blanks always go last, whichever way it's sorted; equal rows keep their order. */
export function sortRows<R extends { sort: SortValue[] }>(rows: R[], index: number, dir: "asc" | "desc"): R[] {
  const flip = dir === "asc" ? 1 : -1;
  const blank = (v: SortValue) => v === null || v === undefined || v === "";
  return [...rows].sort((a, b) => {
    const [x, y] = [a.sort[index], b.sort[index]];
    if (blank(x) || blank(y)) return Number(blank(x)) - Number(blank(y));
    if (typeof x === "string" && typeof y === "string") return flip * x.localeCompare(y, "en-US", { numeric: true, sensitivity: "base" });
    return flip * (Number(x) - Number(y));
  });
}
