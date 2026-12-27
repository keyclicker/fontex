/**
 * The desktop app: a native window around the same UI the web page
 * serves. This is Electron's main process; the UI runs in a sandboxed
 * page that knows nothing of it.
 */

import { app, Menu, session } from "electron";

import { guard } from "./guard";
import { appMenu } from "./menu";
import { registerScheme, serveScheme } from "./scheme";
import { openWindow, showWindow } from "./window";

const APP_ID = "io.github.keyclicker.fontex";

// The app from the sources keeps its data apart from the installed one,
// unless it is told where to
if (!app.isPackaged && !app.commandLine.hasSwitch("user-data-dir")) {
  app.setPath("userData", `${app.getPath("userData")}-dev`);
}

if (app.requestSingleInstanceLock()) start();
else app.quit();

function start(): void {
  // Both have to be settled before the app is ready
  registerScheme();
  app.setAppUserModelId(APP_ID);

  Menu.setApplicationMenu(appMenu());

  app.on("second-instance", showWindow);

  // A click on the dock icon brings the window back; macOS only
  app.on("activate", () => {
    if (app.isReady()) showWindow();
  });

  // On macOS an app outlives its window, until it is quit
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });

  void app.whenReady().then(() => {
    guard(session.defaultSession);
    serveScheme(session.defaultSession);

    openWindow();
  });
}
