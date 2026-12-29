import { isWebAddress } from "@/modules/qualify/rules";

/** What a lead gave as their website: a link when it is an address, their words when it is a page name. */
export function Website({ value }: { value: string }) {
  if (!isWebAddress(value)) return <span className="break-words">{value}</span>;
  return (
    <a href={value} target="_blank" rel="noopener noreferrer nofollow" className="text-link break-all">
      {value.replace(/^https?:\/\/(www\.)?/i, "")}
    </a>
  );
}
