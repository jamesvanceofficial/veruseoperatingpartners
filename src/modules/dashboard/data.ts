import { dayBounds } from "@/shared/dayBounds";

/** One part of Today failing to load must not take the rest with it. */
export async function section<T>(name: string, work: Promise<T>): Promise<T | null> {
  try {
    return await work;
  } catch (err) {
    console.error(`[today] ${name} failed:`, err instanceof Error ? err.message : JSON.stringify(err));
    return null;
  }
}

export { dayBounds };
