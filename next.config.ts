import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/locale/request.ts");

const nextConfig: NextConfig = {
  output: "standalone",
  // Kept as real packages in the image instead of bundled into the server chunks: postgres so
  // the operator command in scripts/ can import it too, and satori because the text shaper it
  // loads (harfbuzzjs) reads its WebAssembly from the folder it is installed in.
  serverExternalPackages: ["postgres", "satori"],
  // The preview card's faces, which it reads from disk as it draws a card (sharing/card-fonts.ts).
  outputFileTracingIncludes: { "/e/\\[slug\\]/preview.png": ["./src/sharing/fonts/*"] },
  // Where an event's management pages were before they became its tabs (event workspace spec, "The
  // pages"). Hosts have these in emails and bookmarks, so they lead on for good, with whatever they
  // asked for: a query is carried over by itself.
  async redirects() {
    const moved = (from: string, to: string, has?: { type: "query"; key: string; value?: string }[]) => ({ source: `/events/:id${from}`, destination: `/events/:id${to}`, permanent: true, ...(has ? { has } : {}) });
    return [
      moved("/guests", "/people"),
      moved("/invites", "/invite", [{ type: "query", key: "from" }]),
      moved("/invites", "/people?show=noReply"),
      moved("/announcements", "/updates"),
      moved("/share", "/invite"),
      moved("", "/settings", [{ type: "query", key: "sheet", value: "settings" }]),
    ];
  },
  async headers() {
    // The title fonts and the gallery posters in public/ are named after their content
    // (src/themes/public-files.test.ts), so what is behind such a name never changes and a browser
    // may keep it for a year without asking again. Anything else there keeps Next.js's default,
    // which asks each time.
    const forAYear = [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }];
    return [
      // Event pages are never indexed or listed (ADR-0004); the page repeats this in a meta tag.
      { source: "/e/:slug*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
      { source: "/fonts/:file([^/]+\\.[0-9a-f]+\\.woff2)", headers: forAYear },
      ...["svg", "jpg", "webp"].map((type) => ({ source: `/posters/:file([^/]+\\.[0-9a-f]+\\.${type})`, headers: forAYear })),
    ];
  },
};

export default withNextIntl(nextConfig);
