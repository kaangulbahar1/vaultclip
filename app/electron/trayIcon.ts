export function createTrayBitmap(size = 32): Buffer {
  const radius = 7;
  const buf = Buffer.alloc(size * size * 4);

  const inRoundedSquare = (x: number, y: number): boolean => {
    const cx = x + 0.5;
    const cy = y + 0.5;
    const r = radius;
    if (cx < r && cy < r) return (cx - r) ** 2 + (cy - r) ** 2 <= r * r;
    if (cx > size - r && cy < r) return (cx - (size - r)) ** 2 + (cy - r) ** 2 <= r * r;
    if (cx < r && cy > size - r) return (cx - r) ** 2 + (cy - (size - r)) ** 2 <= r * r;
    if (cx > size - r && cy > size - r) return (cx - (size - r)) ** 2 + (cy - (size - r)) ** 2 <= r * r;
    return true;
  };

  const edge = (ax: number, ay: number, bx: number, by: number, px: number, py: number): number =>
    (bx - ax) * (py - ay) - (by - ay) * (px - ax);

  const inTriangle = (px: number, py: number): boolean => {
    const d1 = edge(12, 9, 12, 23, px, py);
    const d2 = edge(12, 23, 24, 16, px, py);
    const d3 = edge(24, 16, 12, 9, px, py);
    const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
    const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
    return !(hasNeg && hasPos);
  };

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (!inRoundedSquare(x, y)) continue;
      const idx = (y * size + x) * 4;
      const white = inTriangle(x + 0.5, y + 0.5);
      buf[idx] = white ? 0xff : 0xf1;
      buf[idx + 1] = white ? 0xff : 0x66;
      buf[idx + 2] = white ? 0xff : 0x63;
      buf[idx + 3] = 0xff;
    }
  }

  return buf;
}
