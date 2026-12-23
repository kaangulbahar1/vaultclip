// Row layout of the archive: clips keep their own shape and every full row ends flush at the right edge.

export interface Shape {
  width?: number;
  height?: number;
}

export interface Row<T> {
  height: number;
  cells: { item: T; width: number }[];
}

const PORTRAIT = 9 / 16;

/** Width over height, within limits so one odd clip cannot fill a row or shrink to a line. */
export function ratioOf(shape: Shape): number {
  if (!shape.width || !shape.height) return PORTRAIT;
  return Math.min(2.2, Math.max(0.5, shape.width / shape.height));
}

export function justify<T>(items: readonly T[], shapeOf: (item: T) => Shape, width: number, target: number, gap: number): Row<T>[] {
  const rows: Row<T>[] = [];
  if (width <= 0) return rows;
  let line: { item: T; ratio: number }[] = [];
  let sum = 0;
  const heightFor = () => (width - gap * (line.length - 1)) / sum;
  const push = (height: number) => {
    rows.push({ height, cells: line.map(({ item, ratio }) => ({ item, width: ratio * height })) });
    line = [];
    sum = 0;
  };
  for (const item of items) {
    const ratio = ratioOf(shapeOf(item));
    line.push({ item, ratio });
    sum += ratio;
    const height = heightFor();
    if (height > target) continue;
    // Closing one clip earlier can land nearer the wanted height than squeezing this one in.
    if (line.length > 1) {
      const without = (width - gap * (line.length - 2)) / (sum - ratio);
      if (without - target < target - height && without < target * 1.4) {
        const last = line.pop()!;
        sum -= last.ratio;
        push(without);
        line = [last];
        sum = last.ratio;
        if (heightFor() <= target) push(heightFor());
        continue;
      }
    }
    push(height);
  }
  // The last row is as tall as the others wanted to be, not stretched to the edge.
  if (line.length > 0) push(Math.min(target, heightFor()));
  return rows;
}
