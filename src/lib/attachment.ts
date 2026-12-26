// The Content-Disposition of a file to be saved under a name a person wrote, in any script (RFC
// 6266): the name as it is, less what no system takes, for every current browser, and a plain one
// for anything older.
export function attachment(name: string): string {
  const safe = name.replace(/[\u0000-\u001f\u007f-\u009f\\/:*?"<>|]/g, " ").replace(/ {2,}/g, " ").trim().toWellFormed();
  const plain = safe.replace(/[^\x20-\x7e]/g, "_");
  const encoded = encodeURIComponent(safe).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${plain}"; filename*=UTF-8''${encoded}`;
}
