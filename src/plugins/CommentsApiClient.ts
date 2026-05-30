import { COMMENT_STATUS } from '../core/Constants.js';

export interface CommentRecord {
  id: number;
  conversationId: string;
  parentId: number | null;
  userId: number;
  authorName: string | null;
  content: string;
  status: number;
  createdAt: string;
  updatedAt: string | null;
}

export interface ConversationRecord {
  id: number;
  conversationId: string;
  documentId: string | number | null;
  selectedText: string;
  status: number;
  createdBy: number;
  createdAt: string;
  resolvedAt: string | null;
  comments: CommentRecord[];
}

export interface ConversationResponse {
  conversationId: string;
  selectedText: string;
  conversation: ConversationRecord;
}

export interface CreateCommentPayload {
  conversationId: string;
  selectedText: string;
  content: string;
  parentId?: number | null;
}

export interface CommentsApiClientOptions {
  apiPath: string;
  documentId?: string | number | null;
  getUserId: () => number;
  getUserName?: () => string | null;
}

type ApiEnvelope<T> = {
  success?: boolean;
  data?: T;
  error?: string;
};

export default class CommentsApiClient {
  private apiPath: string;
  private documentId?: string | number | null;
  private getUserId: () => number;
  private getUserName: () => string | null;

  constructor(options: CommentsApiClientOptions) {
    this.apiPath = options.apiPath;
    this.documentId = options.documentId;
    this.getUserId = options.getUserId;
    this.getUserName = options.getUserName || (() => null);
  }

  addComment(payload: CreateCommentPayload): Promise<ConversationRecord> {
    return this.post<ConversationRecord>('add_comment', { ...payload, parentId: payload.parentId ?? null });
  }

  lookupConversation(conversationId: string): Promise<ConversationResponse> {
    return this.get<ConversationResponse>('lookup_conversation', { conversationId });
  }

  listDocumentConversations(): Promise<{ conversations: ConversationRecord[] }> {
    return this.get<{ conversations: ConversationRecord[] }>('list_document_conversations');
  }

  reply(conversationId: string, content: string, parentId?: number | null): Promise<ConversationRecord> {
    return this.post<ConversationRecord>('reply', { conversationId, content, parentId: parentId ?? null });
  }

  editComment(commentId: number, content: string): Promise<CommentRecord> {
    return this.post<CommentRecord>('edit_comment', { commentId, content });
  }

  deleteComment(commentId: number): Promise<{ ok: true }> {
    return this.post<{ ok: true }>('delete_comment', { commentId });
  }

  resolveComment(commentId: number): Promise<CommentRecord> {
    return this.post<CommentRecord>('resolve_comment', { commentId, status: COMMENT_STATUS.RESOLVED });
  }

  reopenComment(commentId: number): Promise<CommentRecord> {
    return this.post<CommentRecord>('resolve_comment', { commentId, status: COMMENT_STATUS.ACTIVE });
  }

  deleteConversation(conversationId: string): Promise<{ ok: true }> {
    return this.post<{ ok: true }>('delete_conversation', { conversationId });
  }

  private hasDocumentId(): boolean {
    return this.documentId !== undefined && this.documentId !== null && String(this.documentId).trim() !== '';
  }

  private buildUrl(action: string, query: Record<string, string | number | undefined | null> = {}): string {
    const url = new URL(this.apiPath, window.location.href);
    url.searchParams.set('action', action);
    if (this.hasDocumentId()) url.searchParams.set('documentId', String(this.documentId));
    Object.entries(query).forEach(([key, value]) => {
      if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
    });
    return url.toString();
  }

  private async get<T>(action: string, query: Record<string, string | number | undefined | null> = {}): Promise<T> {
    const response = await fetch(this.buildUrl(action, query), {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' }
    });
    return this.parse<T>(response);
  }

  private async post<T>(action: string, payload: Record<string, unknown>): Promise<T> {
    const body: Record<string, unknown> = {
      action,
      userId: this.getUserId(),
      userName: this.getUserName(),
      ...payload
    };

    if (this.hasDocumentId()) body.documentId = this.documentId;

    const response = await fetch(this.buildUrl(action), {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });
    return this.parse<T>(response);
  }

  private async parse<T>(response: Response): Promise<T> {
    const text = await response.text();
    let json: ApiEnvelope<T>;

    try {
      json = JSON.parse(text) as ApiEnvelope<T>;
    } catch {
      const preview = text.replace(/\s+/g, ' ').trim().slice(0, 220);
      throw new Error(
        `LibrePad comments API returned non-JSON response from ${response.url}. ` +
        `Usually this means PHP is not running, the API path points to Vite instead of the PHP server, or PHP returned an HTML error page. ` +
        `HTTP ${response.status}. Response preview: ${preview || '<empty response>'}`
      );
    }

    if (!response.ok || !json.success) {
      throw new Error(json.error || `LibrePad comments API error. HTTP ${response.status}`);
    }

    return json.data as T;
  }
}
