/** The VaultClip mark. With `drop`, the clip falls into the V once. */
export function Mark({ size = 28, drop = false }: { size?: number; drop?: boolean }) {
  return (
    <svg className={drop ? 'mark mark-drop' : 'mark'} width={size} height={(size * 80) / 92} viewBox="4 12 92 80" aria-hidden="true">
      <path className="mark-v" d="M10.4 17.5L22.08 17.5L50 64.41L77.92 17.5L89.6 17.5L50 84.03Z" strokeWidth="5" strokeLinejoin="round" />
      <path className="mark-clip" d="M36.28 18L63.72 18L50 41.05Z" strokeWidth="6" strokeLinejoin="round" />
    </svg>
  );
}
