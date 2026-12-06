/** Keyed run-once helper, for loads that must not repeat. */

/**
 * Runs a job once per key and hands every caller the same promise. A
 * job that fails is forgotten, so the next call retries it.
 */
export class Once<T> {
  private readonly jobs = new Map<string, Promise<T>>();

  run(key: string, job: () => Promise<T>): Promise<T> {
    let running = this.jobs.get(key);

    if (!running) {
      running = job();
      this.jobs.set(key, running);
      running.catch(() => this.jobs.delete(key));
    }

    return running;
  }

  /** Forget a job: the next call for its key runs it again. */
  forget(key: string): void {
    this.jobs.delete(key);
  }
}
