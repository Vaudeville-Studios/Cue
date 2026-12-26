export function fifo() {
  let active = 0;
  const waiting = new Set<() => void>();
  function release() {
    active--;
    waiting.values().next().value?.();
  }
  function acquire(signal: AbortSignal, parallel: number) {
    signal.throwIfAborted();
    return new Promise<() => void>((resolve, reject) => {
      function abort() {
        waiting.delete(begin);
        reject(signal.reason);
      }
      function begin() {
        waiting.delete(begin);
        signal.removeEventListener("abort", abort);
        active++;
        resolve(release);
      }
      if (active < parallel) begin();
      else {
        signal.addEventListener("abort", abort, { once: true });
        waiting.add(begin);
      }
    });
  }
  return { acquire, counts: () => ({ active, waiting: waiting.size }) };
}
