import { closestElement, generateUid, isInside } from './DomUtils.js';

export interface SelectionSnapshot {
  range: Range;
  text: string;
}

export function getSelectionFromRoot(root: Document | ShadowRoot): Selection | null {
  const maybeRoot = root as ShadowRoot & { getSelection?: () => Selection | null };
  return maybeRoot.getSelection ? maybeRoot.getSelection() : window.getSelection();
}

export function captureSelection(root: Document | ShadowRoot, editorArea: HTMLElement): SelectionSnapshot | null {
  const selection = getSelectionFromRoot(root);
  if (!selection || selection.rangeCount === 0) return null;

  const range = selection.getRangeAt(0);
  if (range.collapsed || !isInside(editorArea, range.commonAncestorContainer)) return null;

  const text = range.toString().replace(/\s+/g, ' ').trim();
  if (!text) return null;

  return { range: range.cloneRange(), text };
}

export function restoreSelection(root: Document | ShadowRoot, snapshot: SelectionSnapshot | null): boolean {
  if (!snapshot) return false;
  const selection = getSelectionFromRoot(root);
  if (!selection) return false;
  selection.removeAllRanges();
  selection.addRange(snapshot.range.cloneRange());
  return true;
}

export function findCommentAnchor(node: Node | null): HTMLElement | null {
  return closestElement(node)?.closest('.lp-comment-anchor[data-anchor-uid]') as HTMLElement | null;
}

export function anchorContainsRange(anchor: HTMLElement, range: Range): boolean {
  return anchor.contains(range.startContainer) && anchor.contains(range.endContainer);
}

export function getExistingAnchorForSnapshot(snapshot: SelectionSnapshot): HTMLElement | null {
  const startAnchor = findCommentAnchor(snapshot.range.startContainer);
  if (startAnchor && anchorContainsRange(startAnchor, snapshot.range)) return startAnchor;
  return null;
}

export function wrapRangeWithAnchor(snapshot: SelectionSnapshot, state: 'pending' | 'active' = 'pending'): HTMLElement | null {
  const range = snapshot.range.cloneRange();
  const wrapper = document.createElement('span');
  wrapper.className = `lp-comment-anchor is-${state}`;
  wrapper.dataset.anchorUid = generateUid('anchor');
  wrapper.dataset.lpPreserve = 'comment-anchor';
  wrapper.dataset.commentState = state;
  wrapper.dataset.threadCount = '0';

  try {
    const fragment = range.extractContents();
    wrapper.appendChild(fragment);
    range.insertNode(wrapper);
    return wrapper;
  } catch {
    return null;
  }
}

export function unwrapAnchor(anchor: HTMLElement): void {
  const parent = anchor.parentNode;
  if (!parent) return;
  while (anchor.firstChild) parent.insertBefore(anchor.firstChild, anchor);
  parent.removeChild(anchor);
}

export function rangeFromPoint(root: ShadowRoot, x: number, y: number): Range | null {
  const doc = root.ownerDocument;
  const anyDoc = doc as Document & {
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
  };

  if (anyDoc.caretRangeFromPoint) return anyDoc.caretRangeFromPoint(x, y);

  const pos = anyDoc.caretPositionFromPoint?.(x, y);
  if (!pos) return null;

  const range = doc.createRange();
  range.setStart(pos.offsetNode, pos.offset);
  range.collapse(true);
  return range;
}

export function expandRangeToWord(range: Range, editorArea: HTMLElement): SelectionSnapshot | null {
  const container = range.startContainer;
  if (container.nodeType !== Node.TEXT_NODE) return null;
  if (!editorArea.contains(container)) return null;

  const text = container.textContent || '';
  const offset = range.startOffset;
  const left = text.slice(0, offset).search(/[\p{L}\p{N}_-]+$/u);
  const before = text.slice(0, offset);
  const matchBefore = before.match(/[\p{L}\p{N}_-]+$/u);
  const matchAfter = text.slice(offset).match(/^[\p{L}\p{N}_-]+/u);
  if (!matchBefore && !matchAfter) return null;

  const start = matchBefore ? before.length - matchBefore[0].length : offset;
  const end = offset + (matchAfter ? matchAfter[0].length : 0);
  if (left === -1 && end === offset) return null;

  const wordRange = document.createRange();
  wordRange.setStart(container, start);
  wordRange.setEnd(container, end);
  const selected = wordRange.toString().trim();
  if (!selected) return null;

  return { range: wordRange, text: selected };
}
