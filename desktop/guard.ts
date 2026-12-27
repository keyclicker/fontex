/** What the page is allowed to do, and where it may go. */

import { type Session, shell, type WebContents } from "electron";

import { isAppUrl } from "./scheme";

/**
 * All the page ever asks for: the list of installed fonts, and to
 * copy a character. Both are granted without a prompt.
 */
const PERMISSIONS: ReadonlySet<string> = new Set([
  "local-fonts",
  "clipboard-sanitized-write",
]);

/** Refuse every permission but {@link PERMISSIONS}. */
export function guard(session: Session): void {
  session.setPermissionCheckHandler(
    (_contents, permission, origin) =>
      isAppUrl(origin) && PERMISSIONS.has(permission),
  );

  session.setPermissionRequestHandler((contents, permission, answer) => {
    answer(isAppUrl(contents.getURL()) && PERMISSIONS.has(permission));
  });
}

/**
 * Keep the page where it is: no other address opens in the app. A web
 * link, such as a font's licence, goes to the system's browser.
 */
export function confine(contents: WebContents): void {
  contents.on("will-navigate", (event) => event.preventDefault());
  contents.on("will-attach-webview", (event) => event.preventDefault());

  contents.setWindowOpenHandler(({ url }) => {
    if (isWeb(url)) void shell.openExternal(url);

    return { action: "deny" };
  });
}

function isWeb(url: string): boolean {
  return /^https?:$/.test(URL.parse(url)?.protocol ?? "");
}
