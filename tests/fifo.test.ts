import { test, expect } from "bun:test";
import { fifo } from "../src/desktop/fifo";
test("surviving waiters start in insertion order, one per free slot", async () => {
  const queue = fifo(),
    client = new AbortController(),
    skip = new AbortController();
  const acquire = () => queue.acquire(client.signal, 1);
  const release = await acquire(),
    order: number[] = [];
  const a = acquire().then((done) => {
    order.push(1);
    return done;
  });
  const b = queue.acquire(skip.signal, 1);
  const c = acquire().then((done) => {
    order.push(3);
    return done;
  });
  skip.abort();
  await expect(b).rejects.toThrow();
  release();
  const next = await a;
  expect(order).toEqual([1]);
  next();
  (await c)();
  expect(order).toEqual([1, 3]);
  expect(queue.counts()).toEqual({ waiting: 0, active: 0 });
});
