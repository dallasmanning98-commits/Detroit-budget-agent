import fs from "node:fs/promises";
import path from "node:path";
import Script from "next/script";

export const dynamic = "force-dynamic";

export default async function Home() {
  const html = await fs.readFile(path.join(process.cwd(), "public", "index.html"), "utf8");
  const body = (html.match(/<body[^>]*>([\s\S]*?)<\/body>/i)?.[1] ?? "").replace(
    /<script[\s\S]*?<\/script>/gi,
    "",
  );

  return (
    <>
      <div dangerouslySetInnerHTML={{ __html: body }} />
      <Script src="/app.js" strategy="afterInteractive" />
    </>
  );
}
