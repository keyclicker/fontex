/** Change notification shared by the catalog's stateful parts. */

/** A set of listeners that hear "something changed". */
export class Emitter {
  private readonly listeners = new Set<() => void>();

  /** @returns A function that removes the listener again. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);

    return () => this.listeners.delete(listener);
  }

  emit(): void {
    for (const listener of this.listeners) listener();
  }
}
