export function inventoryState(available: number) {
  return available === 0 ? "EXHAUSTED" : available <= 100 ? "LOW" : "NORMAL";
}
