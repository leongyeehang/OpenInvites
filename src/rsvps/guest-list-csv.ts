// The guest list as a file any spreadsheet opens: for a caterer, a seating plan, or a host who
// wants to keep it once the event is deleted.

// What guests write reaches a program that runs formulas, so a cell that would start one gets a
// quote before it, which a spreadsheet reads as "this is text" (OWASP, "CSV injection"). A phone
// number stays as it is when it is digits alone, or has a space after its first ones, which no
// spreadsheet reads as a sum; "+65-9123-4567" is one.
function cell(value: string | number): string {
  const text = String(value);
  const guarded = /^[=+\-@\t\r]/.test(text) && !/^[+-]\d+( [\d ()-]+)?$/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(guarded) ? `"${guarded.replaceAll('"', '""')}"` : guarded;
}

// With the mark Excel needs to read it as UTF-8.
export function csv(rows: (string | number)[][]): string {
  return `\ufeff${rows.map((row) => `${row.map(cell).join(",")}\r\n`).join("")}`;
}
