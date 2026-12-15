// Binary min-heap ordered by (time, seq); seq makes ties deterministic (first scheduled runs first).
export function createQueue() {
  const heap = [];
  let seq = 0;

  const before = (a, b) => a.time < b.time || (a.time === b.time && a.seq < b.seq);

  function swap(i, j) {
    [heap[i], heap[j]] = [heap[j], heap[i]];
  }

  function siftUp(i) {
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!before(heap[i], heap[parent])) return;
      swap(i, parent);
      i = parent;
    }
  }

  function siftDown(i) {
    for (;;) {
      let best = i;
      for (const child of [2 * i + 1, 2 * i + 2]) {
        if (child < heap.length && before(heap[child], heap[best])) best = child;
      }
      if (best === i) return;
      swap(i, best);
      i = best;
    }
  }

  return {
    push(time, event) {
      heap.push({ ...event, time, seq: seq++ });
      siftUp(heap.length - 1);
    },
    pop() {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length > 0) {
        heap[0] = last;
        siftDown(0);
      }
      return top;
    },
    peekTime() {
      return heap.length > 0 ? heap[0].time : Infinity;
    },
    get size() {
      return heap.length;
    },
  };
}
