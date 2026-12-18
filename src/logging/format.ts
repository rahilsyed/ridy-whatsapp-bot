// Shared helpers for CloudFront-style log lines: tab-separated fields,
// "-" for empty values, a "#Version / #Fields" header before the first line.

export const EMPTY = "-";

const isEmpty = (v: unknown) => v === undefined || v === null || v === "";

// Strict CloudFront escaping: every whitespace char is URL-encoded, so each
// field is a single token (used for the access log, like real CloudFront logs).
export const strictField = (v: unknown): string =>
  isEmpty(v) ? EMPTY : String(v).replace(/\s/g, (c) => encodeURIComponent(c));

// Readable escaping for app logs: only tabs and newlines are encoded, so the
// line stays one tab-separated record but messages keep their spaces.
export const textField = (v: unknown): string =>
  isEmpty(v) ? EMPTY : String(v).replace(/[\t\r\n]/g, (c) => encodeURIComponent(c));

// "2026-12-18T06:48:39.123Z" -> ["2026-12-18", "06:48:39"]
export function dateTime(d = new Date()): [string, string] {
  const iso = d.toISOString();
  return [iso.slice(0, 10), iso.slice(11, 19)];
}

// CloudFront's x-edge-location; on Vercel this is the function region (e.g. bom1).
export const edgeLocation = () => process.env.VERCEL_REGION || "local";

// Returns a function that prints the header once, right before the first line.
export function headerOnce(fields: string[]): () => void {
  let printed = false;
  return () => {
    if (printed) return;
    printed = true;
    console.log(`#Version: 1.0\n#Fields: ${fields.join(" ")}`);
  };
}
