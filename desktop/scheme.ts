/**
 * The address the UI is served from: `app://fontex/`. Unlike
 * `file://` it is a secure origin of its own, so storage has a stable
 * home and the page gets every API a website on HTTPS would.
 *
 * Ratings, notes, lists and stored fonts are kept under this origin:
 * renaming it would lose them.
 */

import { readFile } from "node:fs/promises";
import { extname, join, sep } from "node:path";

import { protocol, type Session } from "electron";

const SCHEME = "app";
const HOST = "fontex";

/** The UI's own address. */
export const APP_URL = `${SCHEME}://${HOST}/`;

/** The built UI, beside the built main process. */
const UI_DIRECTORY = join(import.meta.dirname, "ui");

const MIME_TYPES: Record<string, string> = {
  ".css": "text/css",
  ".html": "text/html",
  ".js": "text/javascript",
  ".woff2": "font/woff2",
};

/**
 * What the page may load. Scripts come from the app alone; fonts from
 * wherever the catalog or a URL the user typed points.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",

  // The font core is WebAssembly
  "script-src 'self' 'wasm-unsafe-eval'",

  // Components set styles on their elements
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data: https: http://localhost:* http://127.0.0.1:*",
  "connect-src 'self' https: http://localhost:* http://127.0.0.1:*",

  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

/** Name the scheme to Chromium. Call it before the app is ready. */
export function registerScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,

        // Compiled scripts are kept: a second start skips the work
        codeCache: true,
      },
    },
  ]);
}

/** Answer the page's requests with the files of the built UI. */
export function serveScheme({ protocol }: Session): void {
  protocol.handle(SCHEME, async (request) => {
    const { pathname } = new URL(request.url);
    const file = pathname === "/" ? "index.html" : pathname;
    const path = join(UI_DIRECTORY, file);

    // Nothing but the UI: another host, or a way out of the folder
    if (!isAppUrl(request.url) || !path.startsWith(UI_DIRECTORY + sep)) {
      return notFound();
    }

    try {
      return new Response(await readFile(path), {
        headers: {
          "content-security-policy": CONTENT_SECURITY_POLICY,
          "content-type":
            MIME_TYPES[extname(path)] ?? "application/octet-stream",
        },
      });
    } catch {
      return notFound();
    }
  });
}

/** Whether an address is inside the app. */
export function isAppUrl(url: string): boolean {
  const { protocol, host } = URL.parse(url) ?? {};

  return protocol === `${SCHEME}:` && host === HOST;
}

function notFound(): Response {
  return new Response(null, { status: 404 });
}
