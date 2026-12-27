/** The app's one window. */

import { join } from "node:path";

import { app, BrowserWindow, nativeTheme, screen } from "electron";

import { confine } from "./guard";
import { isReachable, readPlacement, writePlacement } from "./placement";
import { APP_URL } from "./scheme";

// Linux takes a window's icon from the window; the others from the app
const ICON = join(import.meta.dirname, "../icons/icon.png");

const DEFAULT_SIZE = { width: 1280, height: 860 };

// The UI is made for 800px and wider; the rest is the frame's borders
const MIN_SIZE = { minWidth: 820, minHeight: 560 };

// The page's own colours, until it has named one: see `tokens.css`
const BACKGROUND = { light: "#d9d9dc", dark: "#1b1b1c" };

let window: BrowserWindow | undefined;

/** Bring the window to the front, or open it again. */
export function showWindow(): void {
  if (!window) return openWindow();

  if (window.isMinimized()) window.restore();
  window.focus();
}

/** Open the window where it was last time. */
export function openWindow(): void {
  const file = join(app.getPath("userData"), "window.json");
  const saved = readPlacement(file);

  const areas = screen.getAllDisplays().map(({ workArea }) => workArea);
  const placed = saved && isReachable(saved.bounds, areas);

  let background =
    saved?.background ??
    BACKGROUND[nativeTheme.shouldUseDarkColors ? "dark" : "light"];

  const opened = new BrowserWindow({
    ...DEFAULT_SIZE,
    ...(placed && saved.bounds),
    ...MIN_SIZE,

    icon: ICON,
    show: false,
    backgroundColor: background,

    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,

      // No field in the app holds prose: no dictionary to load
      spellcheck: false,
    },
  });

  confine(opened.webContents);

  // The page is painted, in its own theme, before anyone sees it
  opened.once("ready-to-show", () => {
    if (saved?.maximized) opened.maximize();
    opened.show();
  });

  // The page names its colour in `<meta name="theme-color">`: the
  // window's frame and the area a resize uncovers follow it
  opened.webContents.on("did-change-theme-color", (_event, colour) => {
    if (!colour) return;

    background = colour;
    opened.setBackgroundColor(colour);
    nativeTheme.themeSource = isDark(colour) ? "dark" : "light";
  });

  opened.on("close", () => {
    writePlacement(file, {
      bounds: opened.getNormalBounds(),
      maximized: opened.isMaximized(),
      background,
    });
  });

  opened.on("closed", () => (window = undefined));

  void opened.loadURL(APP_URL);
  window = opened;
}

/**
 * Whether a colour is a dark theme's background.
 *
 * @param colour - `#rrggbb`.
 */
function isDark(colour: string): boolean {
  const [red, green, blue] = [1, 3, 5].map((at) =>
    parseInt(colour.slice(at, at + 2), 16),
  );

  // Rec. 601 luma: green looks brightest, blue darkest
  return red * 0.299 + green * 0.587 + blue * 0.114 < 128;
}
