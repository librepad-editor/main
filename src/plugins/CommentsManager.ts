import { COMMENT_STATUS } from '../core/Constants.js';
import { escapeHtml, clamp } from '../core/DomUtils.js';
import { Plugin } from '../core/Plugin.js';
import {
  captureSelection,
  expandRangeToWord,
  getExistingAnchorForSnapshot,
  rangeFromPoint,
  restoreSelection,
  type SelectionSnapshot,
  unwrapAnchor,
  wrapRangeWithAnchor
} from '../core/SelectionUtils.js';
import type { CommentsPermissions } from '../core/Types.js';
import { DEFAULT_COMMENTS_PERMISSIONS } from '../core/Types.js';
import CommentsApiClient, { type CommentRecord, type ConversationRecord, type ConversationResponse } from './CommentsApiClient.js';

interface ComposerState {
  mode: 'new-comment' | 'reply' | 'edit';
  conversationId: string;
  selectedText: string;
  parentId?: number | null;
  commentId?: number;
  snapshot?: SelectionSnapshot | null;
  pendingAnchor?: HTMLElement | null;
  existingAnchor?: HTMLElement | null;
}

export default class CommentsManager extends Plugin {
  private api!: CommentsApiClient;
  private permissions!: CommentsPermissions;
  private sidebar!: HTMLElement;
  private sidebarBody!: HTMLElement;
  private composer!: HTMLElement;
  private composerTextarea!: HTMLTextAreaElement;
  private contextMenu!: HTMLElement;
  private toastEl!: HTMLElement;
  private state: ComposerState | null = null;
  private dragCleanup: (() => void) | null = null;
  private activeConversationId: string | null = null;

  getName(): string {
    return 'CommentsManager';
  }

  init(): void {
    if (!this.editor.options.commentsApiPath) return;

    this.permissions = {
      ...DEFAULT_COMMENTS_PERMISSIONS,
      ...(this.editor.options.commentsPermissions || {})
    };

    this.api = new CommentsApiClient({
      apiPath: this.editor.options.commentsApiPath,
      documentId: this.editor.options.documentId ?? null,
      getUserId: () => Number(this.editor.options.user?.id ?? this.editor.options.userId ?? 0),
      getUserName: () => this.getCurrentUserName()
    });

    this.renderSidebar();
    this.renderComposer();
    this.renderContextMenu();
    this.renderToast();
    this.applySidebarPlacement();
    this.bindEvents();
    this.renderEmptySidebar();

    this.editor.toolbar.addSeparator();
    this.editor.toolbar.addButton({
      name: 'comments-add',
      title: this.editor.t('toolbar.commentsAdd', 'Add comment'),
      icon: this.commentPlusIcon(),
      action: () => this.openAddComment()
    });

    this.editor.toolbar.addButton({
      name: 'comments-toggle',
      title: this.editor.t('toolbar.commentsToggle', 'Show comments'),
      icon: this.commentIcon(),
      action: () => this.toggleSidebar()
    });
  }

  public openAddComment(forceAnchor?: HTMLElement): void {
    if (!this.permissions.canCreate) {
      this.toast(this.editor.t('comments.permissionsDenied', 'Not enough permissions'));
      return;
    }

    const prepared = forceAnchor ? this.prepareFromExistingAnchor(forceAnchor) : this.prepareFromSelection();
    if (!prepared) {
      this.toast(this.editor.t('comments.selectText', 'Select text first'));
      return;
    }

    this.openComposer(prepared, this.editor.t('comments.addComment', 'Add comment'));
  }

  public onSelectionChange(): void {
    if (!this.state?.pendingAnchor) return;
    if (this.composer.classList.contains('is-visible')) return;
    unwrapAnchor(this.state.pendingAnchor);
    this.state = null;
  }

  private bindEvents(): void {
    this.editor.editorArea.addEventListener('click', (event) => this.handleEditorClick(event));
    this.editor.editorArea.addEventListener('contextmenu', (event) => this.handleContextMenu(event));
    this.editor.root.addEventListener('keydown', (event) => {
      const keyEvent = event as KeyboardEvent;
      if (keyEvent.key !== 'Escape') return;
      if (this.contextMenu.classList.contains('is-visible')) this.hideContextMenu();
      else if (this.composer.classList.contains('is-visible')) this.closeComposer(true);
      else this.toggleSidebar(false);
    });
    window.addEventListener('resize', () => this.applySidebarPlacement());
    document.addEventListener('click', (event) => {
      const path = event.composedPath();
      if (!path.includes(this.contextMenu)) this.hideContextMenu();
    });
  }

  private handleEditorClick(event: MouseEvent): void {
    const anchor = (event.target as HTMLElement | null)?.closest('.lp-comment-anchor[data-anchor-uid]') as HTMLElement | null;
    if (!anchor) return;
    const conversationId = anchor.dataset.anchorUid;
    if (!conversationId) return;
    void this.loadConversation(conversationId, anchor);
  }

  private handleContextMenu(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    if (!target || !this.editor.editorArea.contains(target)) return;
    event.preventDefault();
    this.showContextMenu(event.clientX, event.clientY, target);
  }

  private showContextMenu(x: number, y: number, target: HTMLElement): void {
    this.contextMenu.style.left = `${x}px`;
    this.contextMenu.style.top = `${y}px`;
    this.contextMenu.classList.add('is-visible');
    this.contextMenu.dataset.targetConversationId = target.closest('.lp-comment-anchor[data-anchor-uid]')?.getAttribute('data-anchor-uid') || '';
    this.contextMenu.dataset.x = String(x);
    this.contextMenu.dataset.y = String(y);
  }

  private hideContextMenu(): void {
    this.contextMenu.classList.remove('is-visible');
  }

  private prepareFromExistingAnchor(anchor: HTMLElement): ComposerState | null {
    const conversationId = anchor.dataset.anchorUid;
    if (!conversationId) return null;
    return {
      mode: 'new-comment',
      conversationId,
      selectedText: anchor.textContent?.replace(/\s+/g, ' ').trim() || '',
      existingAnchor: anchor
    };
  }

  private prepareFromSelection(): ComposerState | null {
    const snapshot = captureSelection(this.editor.root, this.editor.editorArea);
    if (snapshot) {
      const existingAnchor = getExistingAnchorForSnapshot(snapshot);
      if (existingAnchor?.dataset.anchorUid) {
        return {
          mode: 'new-comment',
          conversationId: existingAnchor.dataset.anchorUid,
          selectedText: existingAnchor.textContent?.replace(/\s+/g, ' ').trim() || snapshot.text,
          snapshot,
          existingAnchor
        };
      }

      const pendingAnchor = wrapRangeWithAnchor(snapshot, 'pending');
      if (!pendingAnchor?.dataset.anchorUid) return null;
      return {
        mode: 'new-comment',
        conversationId: pendingAnchor.dataset.anchorUid,
        selectedText: snapshot.text,
        snapshot,
        pendingAnchor
      };
    }

    const x = Number(this.contextMenu?.dataset.x || 0);
    const y = Number(this.contextMenu?.dataset.y || 0);
    const clickRange = x && y ? rangeFromPoint(this.editor.root, x, y) : null;
    const wordSnapshot = clickRange ? expandRangeToWord(clickRange, this.editor.editorArea) : null;
    if (!wordSnapshot) return null;

    const existingAnchor = getExistingAnchorForSnapshot(wordSnapshot);
    if (existingAnchor?.dataset.anchorUid) return this.prepareFromExistingAnchor(existingAnchor);

    const pendingAnchor = wrapRangeWithAnchor(wordSnapshot, 'pending');
    if (!pendingAnchor?.dataset.anchorUid) return null;

    return {
      mode: 'new-comment',
      conversationId: pendingAnchor.dataset.anchorUid,
      selectedText: wordSnapshot.text,
      snapshot: wordSnapshot,
      pendingAnchor
    };
  }

  private openComposer(state: ComposerState, title: string, initialValue = ''): void {
    this.closeComposer(false);
    this.state = state;
    this.composer.querySelector('[data-role="title"]')!.textContent = title;
    this.composer.querySelector('[data-role="selected-text"]')!.textContent = `${this.editor.t('comments.selectedText', 'Selected text')}: ${state.selectedText}`;
    this.composer.querySelector('[data-role="hint"]')!.textContent = state.mode === 'new-comment'
      ? this.editor.t('comments.newCommentHint', 'This will create a new top-level comment for the selected fragment.')
      : this.editor.t('comments.replyHint', 'Your reply will be added to the current discussion.');
    this.composerTextarea.value = initialValue;
    this.composer.classList.add('is-visible');

    const anchor = state.pendingAnchor || state.existingAnchor;
    const rect = anchor?.getBoundingClientRect();
    const fallback = this.editor.editorContainer.getBoundingClientRect();
    const left = clamp(rect?.left ?? fallback.left, 12, window.innerWidth - 390);
    const top = clamp((rect?.bottom ?? fallback.top) + 12, 12, window.innerHeight - 260);
    this.setComposerPosition(left, top);

    requestAnimationFrame(() => this.composerTextarea.focus());
  }

  private async saveComposer(): Promise<void> {
    const content = this.composerTextarea.value.trim();
    if (!content || !this.state) return;

    try {
      if (this.state.mode === 'new-comment') {
        const conversation = await this.api.addComment({
          conversationId: this.state.conversationId,
          selectedText: this.state.selectedText,
          content,
          parentId: null
        });

        const anchor = this.state.pendingAnchor || this.state.existingAnchor || this.findAnchor(conversation.conversationId);
        if (anchor) this.updateAnchorState(anchor, conversation);

        this.closeComposer(false);
        this.editor.emitEditorInput({ reason: 'comment-created' });
        this.toast(this.editor.t('comments.created', 'Comment created'));
        await this.loadConversation(conversation.conversationId, anchor || undefined);
        return;
      }

      if (this.state.mode === 'reply') {
        const conversation = await this.api.reply(this.state.conversationId, content, this.state.parentId ?? null);
        this.closeComposer(false);
        this.toast(this.editor.t('comments.created', 'Comment created'));
        await this.loadConversation(conversation.conversationId, this.findAnchor(conversation.conversationId) || undefined);
        return;
      }

      if (this.state.mode === 'edit' && this.state.commentId) {
        const conversationId = this.state.conversationId;
        await this.api.editComment(this.state.commentId, content);
        this.closeComposer(false);
        this.toast(this.editor.t('comments.updated', 'Comment updated'));
        await this.loadConversation(conversationId, this.findAnchor(conversationId) || undefined);
      }
    } catch (error) {
      console.error(error);
      this.toast(error instanceof Error ? error.message : 'Comments API error');
    }
  }

  private closeComposer(removePendingAnchor: boolean): void {
    if (removePendingAnchor && this.state?.pendingAnchor) {
      unwrapAnchor(this.state.pendingAnchor);
      this.editor.emitEditorInput({ reason: 'comment-cancelled' });
    }
    this.composer.classList.remove('is-visible');
    this.composerTextarea.value = '';
    this.state = null;
  }

  private async loadConversation(conversationId: string, anchor?: HTMLElement): Promise<void> {
    try {
      this.activeConversationId = conversationId;
      const response = await this.api.lookupConversation(conversationId);
      this.updateAnchorState(anchor || this.findAnchor(conversationId), response.conversation);
      this.renderConversation(response);
      this.toggleSidebar(true);
    } catch (error) {
      console.error(error);
      this.toast('Failed to load comments');
    }
  }

  private renderConversation(response: ConversationResponse): void {
    const conversation = response.conversation;
    const root = document.createElement('div');
    root.className = 'lp-comments-anchor-view';
    root.innerHTML = `
      <div class="lp-comments-selected-text">${escapeHtml(response.selectedText || '')}</div>
      <button type="button" class="lp-comments-add-thread" data-role="new-comment">+ ${this.editor.t('comments.addAnotherComment', 'New comment for this text')}</button>
    `;

    root.querySelector('[data-role="new-comment"]')?.addEventListener('click', () => {
      const anchor = this.findAnchor(response.conversationId);
      if (anchor) this.openAddComment(anchor);
    });

    const comments = conversation.comments.filter((comment) => this.shouldShowComment(comment));
    const topLevel = comments.filter((comment) => comment.parentId === null);

    if (topLevel.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'lp-comments-empty';
      empty.innerHTML = `<div class="lp-comments-empty__text">${this.editor.t('comments.noMessages', 'No messages')}</div>`;
      root.appendChild(empty);
    }

    topLevel.forEach((comment) => root.appendChild(this.renderTopLevelComment(comment, conversation, comments)));
    this.sidebarBody.replaceChildren(root);
  }

  private renderTopLevelComment(comment: CommentRecord, conversation: ConversationRecord, allComments: CommentRecord[]): HTMLElement {
    const card = document.createElement('section');
    card.className = 'lp-thread-card';
    card.dataset.commentId = String(comment.id);
    card.classList.toggle('is-resolved', comment.status === COMMENT_STATUS.RESOLVED);

    const title = comment.content || this.editor.t('comments.emptyThread', 'Empty discussion');
    const replies = this.getRepliesForRoot(comment, allComments);
    card.innerHTML = `
      <div class="lp-thread-card__head">
        <div>
          <div class="lp-thread-card__title">${escapeHtml(title.length > 84 ? `${title.slice(0, 84)}…` : title)}</div>
          <div class="lp-thread-card__meta">${1 + replies.length} ${this.editor.t('comments.messagesCount', 'msgs')}</div>
        </div>
      </div>
      <div class="lp-thread-card__body"></div>
    `;

    const body = card.querySelector('.lp-thread-card__body') as HTMLElement;
    body.appendChild(this.renderComment(comment, conversation, false));
    replies.forEach((reply) => body.appendChild(this.renderComment(reply, conversation, true)));

    if (this.permissions.canReply && comment.status !== COMMENT_STATUS.RESOLVED && conversation.status !== COMMENT_STATUS.DELETED) {
      const reply = this.actionButton(this.editor.t('comments.reply', 'Reply'), 'reply lp-thread-reply');
      reply.addEventListener('click', () => this.openReplyComposer(conversation, comment.id));
      body.appendChild(reply);
    }

    return card;
  }

  private renderComment(comment: CommentRecord, conversation: ConversationRecord, isReply: boolean): HTMLElement {
    const item = document.createElement('article');
    item.className = 'lp-comment-item';
    item.classList.toggle('is-reply', isReply);
    item.classList.toggle('is-deleted', comment.status === COMMENT_STATUS.DELETED);
    item.classList.toggle('is-resolved', comment.status === COMMENT_STATUS.RESOLVED);
    item.dataset.commentId = String(comment.id);

    item.innerHTML = `
      <div class="lp-comment-avatar">${escapeHtml(this.getAuthorLabel(comment.userId, comment.authorName).slice(0, 1))}</div>
      <div class="lp-comment-body">
        <div class="lp-comment-meta">
          <strong>${escapeHtml(this.getAuthorLabel(comment.userId, comment.authorName))}</strong>
          <span>${this.formatDate(comment.createdAt)}</span>
        </div>
        <div class="lp-comment-text">${escapeHtml(comment.content)}</div>
        <div class="lp-comment-actions"></div>
      </div>`;

    const actions = item.querySelector('.lp-comment-actions') as HTMLElement;
    if (this.permissions.canReply && comment.status !== COMMENT_STATUS.RESOLVED && conversation.status !== COMMENT_STATUS.DELETED) {
      const reply = this.actionButton(this.editor.t('comments.reply', 'Reply'), 'reply');
      reply.addEventListener('click', () => this.openReplyComposer(conversation, comment.id));
      actions.appendChild(reply);
    }

    if (this.canEdit(comment) && comment.status !== COMMENT_STATUS.RESOLVED) {
      const edit = this.actionButton(this.editor.t('comments.edit', 'Edit'), 'edit');
      edit.addEventListener('click', () => this.openEditComposer(conversation, comment));
      actions.appendChild(edit);
    }

    if (this.permissions.canResolve && comment.status !== COMMENT_STATUS.RESOLVED) {
      const resolve = this.actionButton(this.editor.t('comments.resolve', 'Resolve'), 'resolve');
      resolve.addEventListener('click', () => void this.resolveComment(conversation, comment));
      actions.appendChild(resolve);
    } else if (this.permissions.canResolve && comment.status === COMMENT_STATUS.RESOLVED) {
      const reopen = this.actionButton(this.editor.t('comments.reopen', 'Reopen'), 'reopen');
      reopen.addEventListener('click', () => void this.reopenComment(conversation, comment));
      actions.appendChild(reopen);
    }

    if (this.canDelete(comment)) {
      const del = this.actionButton(this.editor.t('comments.delete', 'Delete'), 'delete');
      del.addEventListener('click', () => void this.deleteComment(conversation, comment));
      actions.appendChild(del);
    }

    return item;
  }

  private openReplyComposer(conversation: ConversationRecord, parentId: number | null): void {
    this.openComposer({
      mode: 'reply',
      conversationId: conversation.conversationId,
      selectedText: conversation.selectedText,
      parentId
    }, this.editor.t('comments.reply', 'Reply'));
  }

  private openEditComposer(conversation: ConversationRecord, comment: CommentRecord): void {
    this.openComposer({
      mode: 'edit',
      conversationId: conversation.conversationId,
      selectedText: conversation.selectedText,
      commentId: comment.id
    }, this.editor.t('comments.edit', 'Edit'), comment.content);
  }

  private async resolveComment(conversation: ConversationRecord, comment: CommentRecord): Promise<void> {
    await this.api.resolveComment(comment.id);
    this.toast(this.editor.t('comments.resolvedMessage', 'Comment resolved'));
    await this.loadConversation(conversation.conversationId, this.findAnchor(conversation.conversationId) || undefined);
  }

  private async reopenComment(conversation: ConversationRecord, comment: CommentRecord): Promise<void> {
    await this.api.reopenComment(comment.id);
    this.toast(this.editor.t('comments.reopenedMessage', 'Comment reopened'));
    await this.loadConversation(conversation.conversationId, this.findAnchor(conversation.conversationId) || undefined);
  }

  private async deleteComment(conversation: ConversationRecord, comment: CommentRecord): Promise<void> {
    if (!confirm(this.editor.t('comments.confirmDelete', 'Delete this comment?'))) return;
    await this.api.deleteComment(comment.id);
    this.toast(this.editor.t('comments.deletedMessage', 'Comment deleted'));
    await this.loadConversation(conversation.conversationId, this.findAnchor(conversation.conversationId) || undefined);
  }

  private updateAnchorState(anchor: HTMLElement | null, conversation: ConversationRecord): void {
    if (!anchor) return;
    const visible = conversation.comments.filter((comment) => comment.status !== COMMENT_STATUS.DELETED);
    const topLevel = visible.filter((comment) => comment.parentId === null);
    anchor.dataset.threadCount = String(topLevel.length);
    anchor.classList.remove('is-pending', 'is-active', 'is-resolved');
    if (visible.length > 0 && visible.every((comment) => comment.status === COMMENT_STATUS.RESOLVED)) {
      anchor.classList.add('is-resolved');
      anchor.dataset.commentState = 'resolved';
    } else {
      anchor.classList.add('is-active');
      anchor.dataset.commentState = 'active';
    }
  }

  private shouldShowComment(comment: CommentRecord): boolean {
    if (comment.status === COMMENT_STATUS.DELETED && !this.editor.options.commentsShowDeleted) return false;
    if (comment.status === COMMENT_STATUS.RESOLVED && !this.editor.options.commentsShowResolved) return false;
    return true;
  }

  private getRepliesForRoot(root: CommentRecord, comments: CommentRecord[]): CommentRecord[] {
    const ids = new Set<number>([root.id]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const comment of comments) {
        if (comment.parentId !== null && ids.has(comment.parentId) && !ids.has(comment.id)) {
          ids.add(comment.id);
          changed = true;
        }
      }
    }
    return comments.filter((comment) => comment.id !== root.id && ids.has(comment.id));
  }

  private findAnchor(conversationId: string): HTMLElement | null {
    return this.editor.editorArea.querySelector(`.lp-comment-anchor[data-anchor-uid="${CSS.escape(conversationId)}"]`) as HTMLElement | null;
  }

  private actionButton(text: string, className: string): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `lp-comment-btn ${className}`;
    button.textContent = text;
    return button;
  }

  private canEdit(comment: CommentRecord): boolean {
    const current = Number(this.editor.options.user?.id ?? this.editor.options.userId ?? 0);
    return this.permissions.canEditAll || (this.permissions.canEditOwn && comment.userId === current);
  }

  private canDelete(comment: CommentRecord): boolean {
    const current = Number(this.editor.options.user?.id ?? this.editor.options.userId ?? 0);
    return this.permissions.canDeleteAll || (this.permissions.canDeleteOwn && comment.userId === current);
  }

  private getAuthorLabel(userId: number, authorName?: string | null): string {
    const currentUserId = Number(this.editor.options.user?.id ?? this.editor.options.userId ?? 0);
    if (userId === currentUserId && currentUserId !== 0) {
      return this.editor.t('comments.you', 'You');
    }

    const normalizedName = String(authorName || '').trim();
    if (normalizedName) return normalizedName;

    return `${this.editor.t('comments.user', 'User')} #${userId || 0}`;
  }

  private getCurrentUserName(): string | null {
    const user = this.editor.options.user;
    const explicit = String(
      user?.displayName ||
      user?.name ||
      this.editor.options.userName ||
      ''
    ).trim();
    if (explicit) return explicit;

    const firstName = String(user?.firstName || this.editor.options.userFirstName || '').trim();
    const lastName = String(user?.lastName || this.editor.options.userLastName || '').trim();
    const fullName = [firstName, lastName].filter(Boolean).join(' ').trim();
    return fullName || null;
  }

  private formatDate(dateIso: string): string {
    const date = this.parseServerDate(dateIso);
    if (!date) return this.editor.t('comments.justNow', 'just now');

    const diff = Math.max(0, Date.now() - date.getTime());
    const mins = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);

    if (mins < 1) return this.editor.t('comments.justNow', 'just now');
    if (mins < 60) return `${mins} ${this.editor.t('comments.minutesAgo', 'min ago')}`;
    if (hours < 24) return `${hours} ${this.editor.t('comments.hoursAgo', 'h ago')}`;

    return date.toLocaleDateString();
  }

  private parseServerDate(value: string): Date | null {
    const raw = String(value || '').trim();
    if (!raw) return null;

    // API should return UTC ISO strings: 2026-05-30T08:20:00Z.
    // Older PHP/SQLite rows may contain "YYYY-MM-DD HH:mm:ss" without timezone.
    // Treat those legacy values as UTC too, otherwise browsers parse them as local time
    // and a freshly created comment can look like it was written several hours ago.
    const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw)
      ? `${raw.replace(' ', 'T')}Z`
      : raw;

    const date = new Date(normalized);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  private toggleSidebar(force?: boolean): void {
    const next = typeof force === 'boolean' ? force : !this.sidebar.classList.contains('is-open');
    this.sidebar.classList.toggle('is-open', next);
    this.editor.toolbar.setActive('comments-toggle', next);
    if (next && !this.activeConversationId) this.renderEmptySidebar();
  }

  private renderEmptySidebar(): void {
    this.sidebarBody.innerHTML = `
      <div class="lp-comments-empty">
        <div class="lp-comments-empty__title">${this.editor.t('comments.noThreadsTitle', 'No comments')}</div>
        <div class="lp-comments-empty__text">${this.editor.t('comments.noThreadsText', 'Select text and add the first comment.')}</div>
      </div>`;
  }

  private renderSidebar(): void {
    const sidebar = document.createElement('aside');
    sidebar.className = 'lp-comments-sidebar';
    sidebar.innerHTML = `
      <div class="lp-comments-sidebar__inner">
        <div class="lp-comments-sidebar__header">
          <div>
            <div class="lp-comments-sidebar__label">${this.editor.t('comments.sidebarLabel', 'Discussion')}</div>
            <div class="lp-comments-sidebar__title">${this.editor.t('comments.sidebarTitle', 'Comments')}</div>
          </div>
          <button type="button" class="lp-comments-icon-btn" data-role="close">×</button>
        </div>
        <div class="lp-comments-sidebar__body"></div>
      </div>`;
    this.editor.root.appendChild(sidebar);
    this.sidebar = sidebar;
    this.sidebarBody = sidebar.querySelector('.lp-comments-sidebar__body') as HTMLElement;
    sidebar.querySelector('[data-role="close"]')?.addEventListener('click', () => this.toggleSidebar(false));
  }

  private renderComposer(): void {
    const composer = document.createElement('div');
    composer.className = 'lp-comments-composer';
    composer.innerHTML = `
      <div class="lp-comments-popover__content">
        <div class="lp-comments-popover__header">
          <div>
            <div class="lp-comments-popover__meta" data-role="selected-text"></div>
            <div class="lp-comments-popover__title" data-role="title"></div>
            <div class="lp-comments-popover__hint" data-role="hint"></div>
          </div>
          <button type="button" class="lp-comments-icon-btn" data-role="close">×</button>
        </div>
        <label class="lp-comments-field">
          <span class="lp-comments-field__label">${this.editor.t('comments.inputLabel', 'Comment')}</span>
          <textarea class="lp-comments-textarea" placeholder="${this.editor.t('comments.placeholder', 'Write a comment')}"></textarea>
        </label>
        <div class="lp-comments-popover__footer">
          <button type="button" class="lp-comments-btn lp-comments-btn--secondary" data-role="cancel">${this.editor.t('comments.cancel', 'Cancel')}</button>
          <button type="button" class="lp-comments-btn lp-comments-btn--primary" data-role="save">${this.editor.t('comments.save', 'Save')}</button>
        </div>
      </div>`;
    this.editor.root.appendChild(composer);
    this.composer = composer;
    this.composerTextarea = composer.querySelector('textarea') as HTMLTextAreaElement;
    composer.querySelector('[data-role="close"]')?.addEventListener('click', () => this.closeComposer(true));
    composer.querySelector('[data-role="cancel"]')?.addEventListener('click', () => this.closeComposer(true));
    composer.querySelector('[data-role="save"]')?.addEventListener('click', () => void this.saveComposer());
    this.composerTextarea.addEventListener('mousedown', () => restoreSelection(this.editor.root, this.state?.snapshot || null));
    this.makeDraggable(composer, composer.querySelector('.lp-comments-popover__header') as HTMLElement);
  }

  private renderContextMenu(): void {
    const menu = document.createElement('div');
    menu.className = 'lp-comments-context-menu';
    menu.innerHTML = `<button type="button" data-role="add">${this.editor.t('comments.addComment', 'Add comment')}</button>`;
    this.editor.root.appendChild(menu);
    this.contextMenu = menu;
    menu.querySelector('[data-role="add"]')?.addEventListener('click', () => {
      const conversationId = menu.dataset.targetConversationId;
      this.hideContextMenu();
      const anchor = conversationId ? this.findAnchor(conversationId) : null;
      this.openAddComment(anchor || undefined);
    });
  }

  private renderToast(): void {
    const toast = document.createElement('div');
    toast.className = 'lp-comments-toast';
    this.editor.root.appendChild(toast);
    this.toastEl = toast;
  }

  private toast(message: string): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.add('is-visible');
    window.setTimeout(() => this.toastEl.classList.remove('is-visible'), 2400);
  }

  private applySidebarPlacement(): void {
    if (!this.sidebar) return;
    const isMobile = window.innerWidth <= 768;
    const mode = this.editor.options.commentsDisplayMode || 'sidebar';
    const direction = this.editor.options.commentsDisplayDirection || 'right';
    this.sidebar.removeAttribute('style');

    if (isMobile) return;
    if (mode === 'modal') {
      Object.assign(this.sidebar.style, {
        left: '50%',
        top: '50%',
        width: 'min(720px, calc(100vw - 40px))',
        maxHeight: 'min(80vh, 720px)',
        transform: 'translate(-50%, -50%)'
      });
      return;
    }

    this.sidebar.style.top = '18px';
    this.sidebar.style.bottom = 'auto';
    this.sidebar.style.width = '380px';
    if (direction === 'left') this.sidebar.style.left = '18px';
    else this.sidebar.style.right = '18px';
  }

  private setComposerPosition(x: number, y: number): void {
    this.composer.style.left = '0';
    this.composer.style.top = '0';
    this.composer.style.transform = `translate(${x}px, ${y}px)`;
    this.composer.dataset.x = String(x);
    this.composer.dataset.y = String(y);
  }

  private makeDraggable(popover: HTMLElement, handle: HTMLElement): void {
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let originX = 0;
    let originY = 0;

    const move = (event: PointerEvent) => {
      if (!dragging) return;
      const nextX = clamp(originX + event.clientX - startX, 8, window.innerWidth - popover.offsetWidth - 8);
      const nextY = clamp(originY + event.clientY - startY, 8, window.innerHeight - popover.offsetHeight - 8);
      this.setComposerPosition(nextX, nextY);
    };

    const up = () => {
      dragging = false;
      handle.classList.remove('is-dragging');
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };

    const down = (event: PointerEvent) => {
      if ((event.target as HTMLElement).closest('button, textarea, input, a')) return;
      dragging = true;
      startX = event.clientX;
      startY = event.clientY;
      originX = Number(popover.dataset.x || 16);
      originY = Number(popover.dataset.y || 120);
      handle.classList.add('is-dragging');
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    };

    handle.addEventListener('pointerdown', down);
    this.dragCleanup = () => {
      handle.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }

  private commentPlusIcon(): string {
    return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5A3.5 3.5 0 0 1 7.5 2h7A3.5 3.5 0 0 1 18 5.5v4A3.5 3.5 0 0 1 14.5 13H9l-5 4v-11.5z"/><path d="M18 14h3"/><path d="M19.5 12.5v3"/></svg>';
  }

  private commentIcon(): string {
    return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5A3.5 3.5 0 0 1 7.5 2h9A3.5 3.5 0 0 1 20 5.5v6A3.5 3.5 0 0 1 16.5 15H10l-6 5v-14.5z"/><path d="M8 7h8"/><path d="M8 11h5"/></svg>';
  }

  destroy(): void {
    this.dragCleanup?.();
    this.sidebar?.remove();
    this.composer?.remove();
    this.contextMenu?.remove();
    this.toastEl?.remove();
  }
}
