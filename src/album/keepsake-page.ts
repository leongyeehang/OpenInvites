// The keepsake's page (keepsake.ts): one HTML file that opens from a folder, with no server, no
// script and nothing fetched from anywhere, so it reads the same in twenty years. Everything people
// wrote is escaped, since it opens as a file on the host's own computer.

export type KeptItem = { kind: "photo" | "video"; file: string; still?: string; by: string | null; caption: string | null };

export type Keepsake = {
  lang: string;
  title: string;
  when: string | null;
  location: string;
  hosts: string;
  description: string;
  poster: string | undefined;
  colours: { base: string; text: string; accent: string };
  schedule: { day: string | null; items: { time: string; title: string; place: string; note: string }[] }[];
  guests: string[];
  announcements: { when: string; body: string }[];
  comments: { name: string; when: string; body: string }[];
  album: KeptItem[];
  words: { schedule: string; guests: string; announcements: string; comments: string; album: string; by: (name: string) => string; photo: (name: string | null) => string; kept: string };
};

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const text = (value: string) => value.replace(/[&<>"']/g, (char) => ESCAPES[char]);
const address = (file: string) => text(file.split("/").map(encodeURIComponent).join("/"));

const STYLE = `
:root{color-scheme:light dark}
*{box-sizing:border-box}
body{margin:0;background:var(--base);color:var(--text);font:17px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,"PingFang SC","PingFang TC","Microsoft YaHei",sans-serif}
main{max-width:60rem;margin:0 auto;padding:clamp(1.25rem,5vw,4rem)}
header{display:grid;gap:clamp(1.5rem,4vw,3rem);align-items:center}
@media(min-width:44rem){header.pictured{grid-template-columns:minmax(0,2fr) minmax(0,3fr)}}
header img{width:100%;border-radius:1rem;display:block}
h1{font:600 clamp(2.2rem,7vw,4rem)/1.08 Georgia,"Songti SC","Noto Serif CJK SC",serif;margin:0 0 1rem;overflow-wrap:anywhere;text-wrap:balance}
h2{font:600 1.6rem/1.2 Georgia,"Songti SC","Noto Serif CJK SC",serif;margin:3.5rem 0 1rem;padding-top:1.25rem;border-top:3px solid var(--accent)}
h3{font-size:1rem;margin:1.5rem 0 .5rem}
p{margin:0 0 .5rem;overflow-wrap:anywhere}
.said{white-space:pre-wrap}
.small{font-size:.875rem}
ul,ol{list-style:none;margin:0;padding:0}
.names{columns:14rem;column-gap:2rem}
.rows>li{padding:.75rem 0;break-inside:avoid}
.times>li{display:grid;grid-template-columns:8rem minmax(0,1fr);gap:1rem;padding:.4rem 0}
.album{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,16rem),1fr));gap:1rem}
figure{margin:0;break-inside:avoid}
figure img,figure video{width:100%;aspect-ratio:1;object-fit:cover;border-radius:.5rem;display:block;background:#0002}
figcaption{padding-top:.4rem;overflow-wrap:anywhere}
a{color:inherit}
a:focus-visible,video:focus-visible{outline:3px solid var(--accent);outline-offset:3px}
@media print{body{background:#fff;color:#000}video{display:none}}
`;

export function keepsakePage(kept: Keepsake): string {
  const { words } = kept;
  const section = (heading: string, body: string) => (body ? `<section><h2>${text(heading)}</h2>${body}</section>` : "");
  const list = (name: string, items: string[]) => (items.length > 0 ? `<ul class="${name}">${items.map((item) => `<li>${item}</li>`).join("")}</ul>` : "");
  const said = (body: string) => `<p class="said">${text(body)}</p>`;
  const small = (words: string) => `<p class="small">${text(words)}</p>`;

  const schedule = kept.schedule
    .map(({ day, items }) => `${day ? `<h3>${text(day)}</h3>` : ""}${list("times", items.map((item) => `<span>${text(item.time)}</span><div><strong>${text(item.title)}</strong>${item.place ? small(item.place) : ""}${item.note ? said(item.note) : ""}</div>`))}`)
    .join("");
  const album = kept.album.map((item) => {
    const file = address(item.file);
    const seen =
      item.kind === "video"
        ? `<video controls preload="none" src="${file}"${item.still ? ` poster="${address(item.still)}"` : ""}></video>`
        : `<a href="${file}"><img loading="lazy" src="${file}" alt="${text(item.caption ?? words.photo(item.by))}"></a>`;
    return `<figure>${seen}<figcaption>${item.caption ? `<p>${text(item.caption)}</p>` : ""}${item.by === null ? "" : small(words.by(item.by))}</figcaption></figure>`;
  });
  return `<!doctype html>
<html lang="${text(kept.lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="script-src 'none'; connect-src 'none'; form-action 'none'">
<title>${text(kept.title)}</title>
<style>:root{--base:${kept.colours.base};--text:${kept.colours.text};--accent:${kept.colours.accent}}${STYLE}</style>
</head>
<body><main>
<header${kept.poster ? ' class="pictured"' : ""}>${kept.poster ? `<img src="${address(kept.poster)}" alt="">` : ""}<div><h1>${text(kept.title)}</h1>${kept.when ? `<p>${text(kept.when)}</p>` : ""}${kept.location ? `<p>${text(kept.location)}</p>` : ""}<p>${text(kept.hosts)}</p></div></header>
${kept.description ? `<section>${said(kept.description)}</section>` : ""}
${section(words.album, album.length > 0 ? `<div class="album">${album.join("")}</div>` : "")}
${section(words.comments, list("rows", kept.comments.map((each) => `<p><strong>${text(each.name)}</strong></p>${said(each.body)}${small(each.when)}`)))}
${section(words.guests, list("names", kept.guests.map(text)))}
${section(words.schedule, schedule)}
${section(words.announcements, list("rows", kept.announcements.map((each) => `${said(each.body)}${small(each.when)}`)))}
<footer><p class="small" style="margin-top:4rem">${text(words.kept)}</p></footer>
</main></body>
</html>
`;
}
