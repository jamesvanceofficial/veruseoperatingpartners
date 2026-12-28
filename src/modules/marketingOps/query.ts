export type Query = Record<string, string | null | undefined>;

export function withQuery(path: string, query: Query): string {
  const qs = new URLSearchParams(Object.entries(query).filter((e): e is [string, string] => Boolean(e[1])));
  return qs.size ? `${path}?${qs}` : path;
}
