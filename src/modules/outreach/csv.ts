// Pure, and safe in the browser. Reads a CSV file and works out which column is which.

/** Rows of cells. Handles quotes, line breaks inside quotes, a byte-order mark, and files separated by semicolons or tabs. */
export function parseCsv(text: string): string[][] {
  const s = text.replace(/^\uFEFF/, "");
  const head = s.slice(0, s.search(/\r|\n|$/));
  const count = (d: string) => head.split(d).length;
  const delimiter = [",", ";", "\t"].sort((a, b) => count(b) - count(a))[0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const endRow = () => {
    row.push(cell.trim());
    if (row.some(Boolean)) rows.push(row);
    row = [];
    cell = "";
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && !cell.trim()) {
      quoted = true;
      cell = "";
    } else if (c === delimiter) {
      row.push(cell.trim());
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      endRow();
    } else cell += c;
  }
  endRow();
  return rows;
}

export const IMPORT_FIELDS = [
  { key: "email", label: "Email" },
  { key: "first_name", label: "First name" },
  { key: "last_name", label: "Last name" },
  { key: "full_name", label: "Full name" },
  { key: "title", label: "Job title" },
  { key: "company", label: "Company" },
  { key: "phone", label: "Phone" },
  { key: "industry", label: "Industry" },
  { key: "employee_count", label: "Employee count" },
  { key: "city", label: "City" },
  { key: "state", label: "State" },
  { key: "website", label: "Website" },
  { key: "linkedin", label: "LinkedIn" },
  { key: "facebook", label: "Facebook page" },
  { key: "team_size", label: "Team size" },
  { key: "found_at", label: "Where they were found" },
  { key: "why_fit", label: "Why they fit" },
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number]["key"];
/** Our field -> the column number it comes from. */
export type Mapping = Partial<Record<ImportField, number>>;

/** Column names we know, best first. The first ones are what an Apollo export calls them. */
const KNOWN: Record<ImportField, string[]> = {
  email: ["email", "emailaddress", "workemail", "businessemail", "primaryemail", "contactemail"],
  first_name: ["firstname", "first", "givenname"],
  last_name: ["lastname", "last", "surname", "familyname"],
  full_name: ["name", "fullname", "contactname", "contact", "personname"],
  title: ["title", "jobtitle", "position", "role"],
  company: ["companyname", "company", "companynameforemails", "organization", "organizationname", "accountname", "account", "business", "businessname"],
  phone: ["workdirectphone", "phone", "phonenumber", "firstphone", "mobilephone", "mobile", "corporatephone", "companyphone", "telephone", "phone1", "cell", "cellphone", "businessphone", "officephone", "tel"],
  industry: ["industry", "companyindustry", "sector"],
  employee_count: ["employees", "numberofemployees", "employeecount", "noofemployees", "companysize", "headcount", "estimatednumemployees"],
  city: ["city", "personcity", "companycity"],
  state: ["state", "personstate", "companystate", "province", "region", "stateprovince"],
  website: ["website", "companywebsite", "websiteurl", "url", "domain", "companydomain"],
  linkedin: ["personlinkedinurl", "linkedin", "linkedinurl", "linkedinprofile", "personlinkedin", "contactlinkedinurl"],
  facebook: ["facebook", "facebookurl", "facebookpage", "companyfacebookurl"],
  team_size: ["teamsize"],
  found_at: ["foundat", "foundon", "wherefound", "source", "sourceurl", "sourcelink"],
  why_fit: ["whyfit", "whytheyfit", "reason", "fit"],
};

const plain = (header: string) => header.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The columns we recognize by name. Anything else is left for the person to choose. */
export function matchColumns(headers: string[]): Mapping {
  const names = headers.map(plain);
  const taken = new Set<number>();
  const out: Mapping = {};
  for (const { key } of IMPORT_FIELDS) {
    for (const known of KNOWN[key]) {
      const at = names.findIndex((n, i) => n === known && !taken.has(i));
      if (at < 0) continue;
      out[key] = at;
      taken.add(at);
      break;
    }
  }
  // A first name is better than a full one, when the file has both.
  if (out.first_name !== undefined) delete out.full_name;
  return out;
}

export function cleanMapping(value: unknown, columns: number): Mapping {
  const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  return Object.fromEntries(IMPORT_FIELDS.flatMap(({ key }) => (Number.isInteger(v[key]) && (v[key] as number) >= 0 && (v[key] as number) < columns ? [[key, v[key]]] : [])));
}

export type RawProspect = Partial<Record<ImportField, string>>;
export const rowToProspect = (cells: string[], mapping: Mapping): RawProspect => Object.fromEntries(Object.entries(mapping).map(([field, at]) => [field, cells[at as number] ?? ""]));
