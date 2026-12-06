/** Window-wide drop target for font files. */

const DROPPING_CLASS = "dropping";

/** Call `onFile` for every file dropped anywhere on the page. */
export function installDropZone(onFile: (file: File) => void): void {
  const root = document.documentElement;

  // `dragenter`/`dragleave` fire per element: count to find the edge
  let depth = 0;

  const carriesFiles = (event: DragEvent): boolean =>
    event.dataTransfer?.types.includes("Files") ?? false;

  window.addEventListener("dragenter", (event) => {
    if (!carriesFiles(event)) return;

    depth++;
    root.classList.add(DROPPING_CLASS);
  });

  window.addEventListener("dragleave", (event) => {
    if (!carriesFiles(event)) return;

    depth = Math.max(0, depth - 1);
    if (depth === 0) root.classList.remove(DROPPING_CLASS);
  });

  // Without this the browser navigates to the dropped file
  window.addEventListener("dragover", (event) => {
    if (carriesFiles(event)) event.preventDefault();
  });

  window.addEventListener("drop", (event) => {
    if (!carriesFiles(event)) return;

    event.preventDefault();
    depth = 0;
    root.classList.remove(DROPPING_CLASS);

    for (const file of event.dataTransfer?.files ?? []) onFile(file);
  });
}
