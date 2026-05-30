import { closestElement, unwrapElement } from './DomUtils.js';
import { getSelectionFromRoot } from './SelectionUtils.js';

const INLINE_TAGS = new Set(['strong', 'b', 'em', 'i', 'u', 's', 'strike', 'sup', 'sub', 'code', 'mark', 'span']);
const BLOCK_TAGS = new Set(['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'li']);

function normalizeInlineTag(tagName: string): string {
  const map: Record<string, string> = {
    b: 'strong',
    bold: 'strong',
    strong: 'strong',
    i: 'em',
    italic: 'em',
    em: 'em',
    underline: 'u',
    u: 'u',
    strike: 's',
    strikethrough: 's',
    s: 's',
    superscript: 'sup',
    sup: 'sup',
    subscript: 'sub',
    sub: 'sub'
  };
  return map[tagName.toLowerCase()] || tagName.toLowerCase();
}

function getCurrentRange(root: Document | ShadowRoot, allowCollapsed = false): Range | null {
  const selection = getSelectionFromRoot(root);
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  if (!allowCollapsed && range.collapsed) return null;
  return range;
}

function isNodeInside(root: HTMLElement, node: Node | null): boolean {
  if (!node) return false;
  if (node === root) return true;
  return root.contains(node);
}

function isRangeInsideEditor(range: Range, editorArea: HTMLElement): boolean {
  return isNodeInside(editorArea, range.startContainer) && isNodeInside(editorArea, range.endContainer);
}

function isProtectedNode(el: HTMLElement | null): boolean {
  return Boolean(
    el && (
      el.classList.contains('lp-comment-anchor') ||
      el.dataset.lpPreserve === 'comment-anchor' ||
      el.dataset.anchorUid
    )
  );
}

function findClosestTag(node: Node | null, tagName: string): HTMLElement | null {
  let current = closestElement(node);
  while (current) {
    if (current.tagName.toLowerCase() === tagName) return current;
    current = current.parentElement;
  }
  return null;
}

function closestBlock(node: Node | null): HTMLElement | null {
  let current = closestElement(node);
  while (current) {
    if (BLOCK_TAGS.has(current.tagName.toLowerCase())) return current;
    current = current.parentElement;
  }
  return null;
}

function collectIntersectingElements(range: Range, root: HTMLElement, tagNames: Iterable<string>): HTMLElement[] {
  const wanted = new Set([...tagNames].map((name) => name.toLowerCase()));
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
  const result: HTMLElement[] = [];
  let current = walker.currentNode as HTMLElement | null;
  while (current) {
    const tag = current.tagName.toLowerCase();
    if (wanted.has(tag) && range.intersectsNode(current)) result.push(current);
    current = walker.nextNode() as HTMLElement | null;
  }
  return result;
}

function replaceTag(el: HTMLElement, tagName: string): HTMLElement {
  if (isProtectedNode(el)) return el;
  const replacement = document.createElement(tagName.toLowerCase());
  for (const attr of [...el.attributes]) replacement.setAttribute(attr.name, attr.value);
  replacement.innerHTML = el.innerHTML;
  el.replaceWith(replacement);
  return replacement;
}

function selectNodeContents(root: Document | ShadowRoot, node: Node): void {
  const selection = getSelectionFromRoot(root);
  if (!selection) return;
  const newRange = document.createRange();
  newRange.selectNodeContents(node);
  selection.removeAllRanges();
  selection.addRange(newRange);
}

function collapseSelectionAfter(root: Document | ShadowRoot, node: Node): void {
  const selection = getSelectionFromRoot(root);
  if (!selection || !node.parentNode) return;

  const newRange = document.createRange();
  newRange.setStartAfter(node);
  newRange.collapse(true);
  selection.removeAllRanges();
  selection.addRange(newRange);
}

function getLastInsertedNode(node: Node): Node | null {
  if (node.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return node;
  const fragment = node as DocumentFragment;
  return fragment.lastChild;
}

function appendNode(editorArea: HTMLElement, node: Node): void {
  editorArea.appendChild(node);
}

function insertNodeAtSelection(root: Document | ShadowRoot, editorArea: HTMLElement, node: Node): void {
  const selection = getSelectionFromRoot(root);

  if (!selection || selection.rangeCount === 0) {
    appendNode(editorArea, node);
    return;
  }

  const range = selection.getRangeAt(0);
  if (!isRangeInsideEditor(range, editorArea)) {
    appendNode(editorArea, node);
    return;
  }

  const lastChildBeforeInsert = getLastInsertedNode(node);

  try {
    range.deleteContents();
    range.insertNode(node);
  } catch (error) {
    appendNode(editorArea, node);
    return;
  }

  const lastInserted = lastChildBeforeInsert?.parentNode ? lastChildBeforeInsert : null;
  if (lastInserted) {
    collapseSelectionAfter(root, lastInserted);
  } else {
    selection.removeAllRanges();
  }
}

function applyStyleToSpan(span: HTMLSpanElement, style: Partial<CSSStyleDeclaration>): void {
  Object.entries(style).forEach(([key, value]) => {
    if (typeof value !== 'string') return;
    span.style.setProperty(key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`), value);
  });
}

export class FormatUtils {
  static toggleInlineStyle(root: Document | ShadowRoot, editorArea: HTMLElement, tagName: string): void {
    const range = getCurrentRange(root);
    if (!range || !isRangeInsideEditor(range, editorArea)) return;

    const normalized = normalizeInlineTag(tagName);
    const startMatch = findClosestTag(range.startContainer, normalized);
    const endMatch = findClosestTag(range.endContainer, normalized);

    if (startMatch && startMatch === endMatch && !isProtectedNode(startMatch)) {
      unwrapElement(startMatch);
      editorArea.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }

    const wrapper = document.createElement(normalized);
    wrapper.appendChild(range.extractContents());
    range.insertNode(wrapper);
    selectNodeContents(root, wrapper);
    editorArea.dispatchEvent(new Event('input', { bubbles: true }));
  }

  static setInlineStyle(root: Document | ShadowRoot, editorArea: HTMLElement, style: Partial<CSSStyleDeclaration>): void {
    const range = getCurrentRange(root);
    if (!range || !isRangeInsideEditor(range, editorArea)) return;

    const wrapper = document.createElement('span');
    applyStyleToSpan(wrapper, style);
    wrapper.appendChild(range.extractContents());
    range.insertNode(wrapper);
    selectNodeContents(root, wrapper);
    editorArea.dispatchEvent(new Event('input', { bubbles: true }));
  }

  static formatBlock(root: Document | ShadowRoot, editorArea: HTMLElement, tagName: string): void {
    const range = getCurrentRange(root, true);
    if (!range || !isRangeInsideEditor(range, editorArea)) return;

    const normalized = tagName.toLowerCase();
    if (!BLOCK_TAGS.has(normalized)) return;

    const startBlock = closestBlock(range.startContainer);
    const endBlock = closestBlock(range.endContainer);

    if (startBlock && (range.collapsed || startBlock === endBlock)) {
      replaceTag(startBlock, normalized);
      editorArea.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }

    const blocks = collectIntersectingElements(range, editorArea, BLOCK_TAGS);
    if (blocks.length === 0 && startBlock) replaceTag(startBlock, normalized);
    else blocks.forEach((block) => replaceTag(block, normalized));

    editorArea.dispatchEvent(new Event('input', { bubbles: true }));
  }

  static setBlockStyle(root: Document | ShadowRoot, editorArea: HTMLElement, style: Partial<CSSStyleDeclaration>): void {
    const range = getCurrentRange(root, true);
    if (!range || !isRangeInsideEditor(range, editorArea)) return;
    const blocks = collectIntersectingElements(range, editorArea, BLOCK_TAGS);
    const targets = blocks.length ? blocks : [closestBlock(range.startContainer)].filter(Boolean) as HTMLElement[];
    targets.forEach((block) => Object.assign(block.style, style));
    editorArea.dispatchEvent(new Event('input', { bubbles: true }));
  }

  static insertHtml(root: Document | ShadowRoot, editorArea: HTMLElement, html: string): void {
    const template = document.createElement('template');
    template.innerHTML = html;
    const fragment = template.content.cloneNode(true);
    insertNodeAtSelection(root, editorArea, fragment);
    editorArea.dispatchEvent(new Event('input', { bubbles: true }));
  }

  static insertNode(root: Document | ShadowRoot, editorArea: HTMLElement, node: Node): void {
    insertNodeAtSelection(root, editorArea, node);
    editorArea.dispatchEvent(new Event('input', { bubbles: true }));
  }

  static insertText(root: Document | ShadowRoot, editorArea: HTMLElement, text: string): void {
    if (!text) return;
    insertNodeAtSelection(root, editorArea, document.createTextNode(text));
    editorArea.dispatchEvent(new Event('input', { bubbles: true }));
  }

  static moveCaretToEnd(root: Document | ShadowRoot, editorArea: HTMLElement): void {
    const selection = getSelectionFromRoot(root);
    if (!selection) return;
    const range = document.createRange();
    range.selectNodeContents(editorArea);
    range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
    editorArea.focus();
  }

  static clearFormat(root: Document | ShadowRoot, editorArea: HTMLElement): void {
    const range = getCurrentRange(root);
    if (!range || !isRangeInsideEditor(range, editorArea)) return;

    const targets = collectIntersectingElements(range, editorArea, INLINE_TAGS);
    targets.forEach((el) => {
      if (isProtectedNode(el)) {
        const anchorUid = el.dataset.anchorUid;
        const preserve = el.dataset.lpPreserve;
        const state = el.dataset.commentState;
        const threadCount = el.dataset.threadCount;
        el.removeAttribute('style');
        el.removeAttribute('id');
        el.className = [...el.classList].filter((name) => name === 'lp-comment-anchor' || name.startsWith('is-')).join(' ');
        if (anchorUid) el.dataset.anchorUid = anchorUid;
        if (preserve) el.dataset.lpPreserve = preserve;
        if (state) el.dataset.commentState = state;
        if (threadCount) el.dataset.threadCount = threadCount;
        return;
      }

      if (el.tagName.toLowerCase() === 'span') {
        el.removeAttribute('style');
        el.removeAttribute('class');
        if (el.attributes.length === 0) unwrapElement(el);
        return;
      }

      unwrapElement(el);
    });

    editorArea.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

export class StateUtils {
  static isTagActive(root: Document | ShadowRoot, tagName: string): boolean {
    const range = getCurrentRange(root, true);
    if (!range) return false;
    return Boolean(findClosestTag(range.startContainer, normalizeInlineTag(tagName)));
  }
}
