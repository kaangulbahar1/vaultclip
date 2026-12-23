// Dragging a clip hands the real file to the system (drop it in an editor, a chat, a folder). When it
// is dropped on a collection of our own window instead, this remembers which clips it was.
import { api } from '../state';

let ids: string[] = [];
let clear = 0;

export function startDrag(event: React.DragEvent, items: string[]): void {
  event.preventDefault();
  ids = items;
  window.clearTimeout(clear);
  api.dragItems(items);
}

export function draggedIds(): readonly string[] {
  return ids;
}

// The system drag gives no end event here; the first pointer move after it means it is over.
window.addEventListener('pointermove', () => {
  if (ids.length === 0) return;
  window.clearTimeout(clear);
  clear = window.setTimeout(() => {
    ids = [];
  }, 400);
});
