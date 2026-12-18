import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  CheckSquare,
  FolderOpen,
  Paperclip,
  Pin,
  Reply,
  Send,
  Smile,
  ThumbsUp,
  Undo2,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { getSocket } from '../api/socket';
import { useAuthStore } from '../stores/auth.store';
import { useWorkspaceStore } from '../stores/workspace.store';
import {
  downloadAndOpenAttachment,
  getSavedLocalFile,
  isTauriRuntime,
  resizeImageIfNeeded,
  revealLocalAttachment,
  saveBytesToLocalVelo,
} from '../lib/local-files';
import { formatDateTime, getInitials } from '../lib/workspace';
import { isAppWindowFocused, subscribeWindowFocus } from '../lib/desktop';
import type { Message } from '../types/domain';
import { ChatImagePreview, ImageLightboxModal } from './ChatImagePreview';

interface ProjectChatPaneProps {
  conversationId: string | null;
  title: string;
  canPinAndConvert: boolean;
  onConvertToTask?: (message: Message) => void;
  onOpenTaskCard?: (taskId: string) => void;
}

const QUICK_EMOJIS = ['👍', '✅', '🔥', '👀'];

interface MentionCandidate {
  id: string;
  token: string;
  label: string;
  sublabel: string;
  isAll: boolean;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function renderMessageContent(content: string, mine: boolean, mentionNames: string[]) {
  const uniqueTargets = Array.from(
    new Set(['All', ...mentionNames.map((n) => n.trim()).filter(Boolean)]),
  ).sort((a, b) => b.length - a.length);
  const namePattern = uniqueTargets.map(escapeRegExp).join('|');
  const mentionRegex = new RegExp(`(@(?:${namePattern}))`, 'gi');
  const parts = content.split(mentionRegex);
  return parts.map((part, index) => {
    if (part.startsWith('@') && uniqueTargets.some((t) => `@${t.toLowerCase()}` === part.toLowerCase())) {
      return (
        <span
          key={index}
          className={`rounded px-1 py-0.5 font-semibold ${
            mine ? 'bg-indigo-500/70 text-white' : 'bg-indigo-50 text-indigo-700'
          }`}
        >
          {part}
        </span>
      );
    }
    return <span key={index}>{part}</span>;
  });
}

export function ProjectChatPane({
  conversationId,
  title,
  canPinAndConvert,
  onConvertToTask,
  onOpenTaskCard,
}: ProjectChatPaneProps) {
  const { user } = useAuthStore();
  const {
    conversations,
    messagesByConversation,
    nextCursorByConversation,
    typingByConversation,
    loadOlderMessages,
    upsertMessage,
    markConversationReadLocal,
  } = useWorkspaceStore();

  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [contextMsg, setContextMsg] = useState<{ msg: Message; x: number; y: number } | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ src: string; msg: Message } | null>(null);
  const [sending, setSending] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [, setLocalFilesRevision] = useState(0);
  const [mentionDismissed, setMentionDismissed] = useState(false);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [windowFocused, setWindowFocused] = useState(() => isAppWindowFocused());
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textInputRef = useRef<HTMLInputElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const lastMarkedReadRef = useRef<string | null>(null);

  const activeConversation = conversations.find((c) => c.id === conversationId) ?? null;

  const mentionMatch = useMemo(() => {
    if (mentionDismissed) return null;
    const match = text.match(/(?:^|\s)@([^\s@]*)$/);
    if (!match) return null;
    return {
      query: match[1].toLowerCase(),
      replaceLength: match[1].length + 1,
    };
  }, [text, mentionDismissed]);

  const mentionOptions = useMemo(() => {
    if (!mentionMatch || !activeConversation) return [];
    const list: MentionCandidate[] = [];
    if (activeConversation.type === 'project') {
      list.push({
        id: 'all',
        token: '@All',
        label: 'Báo cho cả nhóm',
        sublabel: '@All',
        isAll: true,
      });
    }
    for (const p of activeConversation.participants) {
      if (p.userId === user?.id) continue;
      list.push({
        id: p.userId,
        token: `@${p.user.fullName}`,
        label: p.user.fullName,
        sublabel: p.user.systemRole === 'boss' ? 'Boss' : 'Thành viên',
        isAll: false,
      });
    }
    const q = mentionMatch.query;
    if (!q) return list;
    return list.filter(
      (item) =>
        item.label.toLowerCase().includes(q) || item.sublabel.toLowerCase().includes(q),
    );
  }, [mentionMatch, activeConversation, user?.id]);

  const messages = conversationId ? (messagesByConversation[conversationId] ?? []) : [];
  const nextCursor = conversationId ? (nextCursorByConversation[conversationId] ?? null) : null;
  const pinnedMessages = messages.filter((m) => m.isPinned);
  const typingNames = conversationId ? (typingByConversation[conversationId] ?? []) : [];
  const lastMessageId = messages.length > 0 ? messages[messages.length - 1].id : null;

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [conversationId, lastMessageId]);

  useEffect(() => {
    setWindowFocused(isAppWindowFocused());
    return subscribeWindowFocus((focused) => {
      setWindowFocused(focused);
    });
  }, []);

  useEffect(() => {
    if (!conversationId || !lastMessageId || !windowFocused) return;
    markConversationReadLocal(conversationId);
    if (lastMarkedReadRef.current === `${conversationId}:${lastMessageId}`) return;
    lastMarkedReadRef.current = `${conversationId}:${lastMessageId}`;
    void api.markConversationRead(conversationId, lastMessageId).catch(() => {});
  }, [conversationId, lastMessageId, windowFocused, markConversationReadLocal]);

  useEffect(() => {
    setChatError(null);
    return () => {
      if (typingTimerRef.current !== null) {
        window.clearTimeout(typingTimerRef.current);
        typingTimerRef.current = null;
      }
      if (conversationId) {
        getSocket()?.emit('typing_stop', { conversationId });
      }
    };
  }, [conversationId]);

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!conversationId || !text.trim() || sending) return;
    setSending(true);
    setChatError(null);
    try {
      const created = await api.sendMessage(conversationId, text.trim(), replyTo?.id ?? null);
      upsertMessage(created);
      setText('');
      setReplyTo(null);
      if (typingTimerRef.current !== null) {
        window.clearTimeout(typingTimerRef.current);
        typingTimerRef.current = null;
      }
      getSocket()?.emit('typing_stop', { conversationId });
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Không thể gửi tin nhắn');
    } finally {
      setSending(false);
    }
  };

  const handleUpload = async (rawFile: File) => {
    if (!conversationId) return;
    setSending(true);
    setChatError(null);
    try {
      const file = await resizeImageIfNeeded(rawFile);
      const created = await api.uploadAttachment(conversationId, file);
      if (isTauriRuntime()) {
        const buffer = await file.arrayBuffer();
        await saveBytesToLocalVelo(created.id, title, file.name, new Uint8Array(buffer));
        setLocalFilesRevision((n) => n + 1);
      }
      upsertMessage(created);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Không thể tải tệp đính kèm');
    } finally {
      setSending(false);
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const fileItem = items.find((item) => item.kind === 'file');
    const rawFile = fileItem?.getAsFile() ?? e.clipboardData?.files?.[0] ?? null;
    if (!rawFile) return;

    e.preventDefault();
    const mimeExtMap: Record<string, string> = {
      'image/png': '.png',
      'image/jpeg': '.jpg',
      'image/gif': '.gif',
      'image/webp': '.webp',
    };
    const hasExt = /\.[a-z0-9]+$/i.test(rawFile.name);
    const ext = mimeExtMap[rawFile.type] ?? '.png';
    const fileName =
      rawFile.name && rawFile.name !== 'image.png' && hasExt
        ? rawFile.name
        : `pasted-${Date.now()}${ext}`;
    const file = new File([rawFile], fileName, {
      type: rawFile.type || 'image/png',
    });
    void handleUpload(file);
  };

  const handleReaction = async (messageId: string, emoji: string) => {
    setChatError(null);
    try {
      const updated = await api.toggleReaction(messageId, emoji);
      upsertMessage(updated);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Không thể cập nhật cảm xúc');
    }
  };

  const handlePin = async (messageId: string) => {
    setChatError(null);
    try {
      const updated = await api.togglePinMessage(messageId);
      upsertMessage(updated);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Không thể ghim tin nhắn');
    }
  };

  const handleRecall = async (messageId: string) => {
    if (!window.confirm('Thu hồi tin nhắn này cho mọi người?')) return;
    setChatError(null);
    try {
      const updated = await api.recallMessage(messageId);
      upsertMessage(updated);
      if (replyTo?.id === messageId) setReplyTo(null);
      if (lightboxImage?.msg.id === messageId) setLightboxImage(null);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Không thể thu hồi tin nhắn');
    }
  };

  const handleOpenAttachment = async (messageId: string, url: string, filename: string) => {
    setChatError(null);
    try {
      await downloadAndOpenAttachment(messageId, url, title, filename);
      setLocalFilesRevision((n) => n + 1);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Không thể mở tệp đính kèm');
    }
  };

  const handleRevealAttachment = async (localPath: string) => {
    setChatError(null);
    try {
      await revealLocalAttachment(localPath);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Không thể mở thư mục chứa tệp');
    }
  };

  const handleLoadOlder = async () => {
    if (!conversationId || !nextCursor || loadingOlder) return;
    setLoadingOlder(true);
    setChatError(null);
    try {
      await loadOlderMessages(conversationId);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Không thể tải tin nhắn cũ hơn');
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) void handleUpload(file);
  };

  const handleTyping = (value: string) => {
    setText(value);
    setMentionDismissed(false);
    setMentionIndex(0);
    if (!conversationId) return;
    if (typingTimerRef.current !== null) {
      window.clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    if (value.trim()) {
      getSocket()?.emit('typing_start', { conversationId });
      typingTimerRef.current = window.setTimeout(() => {
        getSocket()?.emit('typing_stop', { conversationId });
        typingTimerRef.current = null;
      }, 2000);
    } else {
      getSocket()?.emit('typing_stop', { conversationId });
    }
  };

  const insertMention = (option: MentionCandidate) => {
    if (!mentionMatch) return;
    const prefix = text.slice(0, text.length - mentionMatch.replaceLength);
    setText(`${prefix}${option.token} `);
    setMentionDismissed(false);
    setMentionIndex(0);
    window.requestAnimationFrame(() => textInputRef.current?.focus());
  };

  const handleInputKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (mentionOptions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setMentionIndex((i) => (i + 1) % mentionOptions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setMentionIndex((i) => (i - 1 + mentionOptions.length) % mentionOptions.length);
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      const chosen = mentionOptions[Math.min(mentionIndex, mentionOptions.length - 1)];
      if (chosen) insertMention(chosen);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setMentionDismissed(true);
    }
  };

  if (!conversationId) {
    return (
      <div className="flex h-full items-center justify-center bg-slate-50 p-6 text-xs text-slate-400">
        Chưa có phòng chat cho mục này.
      </div>
    );
  }

  return (
    <div
      className="relative flex h-full flex-col bg-white"
      onClick={() => setContextMsg(null)}
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
    >
      <div className="flex h-13 shrink-0 items-center justify-between border-b border-slate-200 px-4">
        <div className="truncate text-sm font-bold text-slate-900">{title}</div>
        <span className="text-[11px] text-slate-400">Kéo thả file · Chuột phải để thao tác</span>
      </div>

      {pinnedMessages.length > 0 && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
          <div className="flex items-center gap-1.5 font-semibold">
            <Pin className="h-3.5 w-3.5" />
            <span>Đã ghim ({pinnedMessages.length}):</span>
            <span className="truncate font-normal">
              {pinnedMessages[pinnedMessages.length - 1].content}
            </span>
          </div>
        </div>
      )}

      {chatError && (
        <div className="flex items-center justify-between border-b border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700">
          <span className="truncate">{chatError}</span>
          <button type="button" onClick={() => setChatError(null)} className="ml-2 text-red-500">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div ref={scrollContainerRef} className="flex-1 space-y-3 overflow-y-auto p-4">
        {nextCursor && (
          <div className="flex justify-center">
            <button
              type="button"
              disabled={loadingOlder}
              onClick={() => void handleLoadOlder()}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50"
            >
              {loadingOlder ? 'Đang tải...' : 'Tải tin nhắn cũ hơn'}
            </button>
          </div>
        )}
        {messages.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            Chưa có tin nhắn nào. Bắt đầu trao đổi ngay.
          </div>
        ) : (
          messages.map((msg) => {
            const mine = msg.senderId === user?.id;
            const isRecalled = msg.messageType === 'system';
            const canRecall = mine && !isRecalled && msg.messageType !== 'task_card';
            return (
              <div
                key={msg.id}
                onContextMenu={(e) => {
                  if (isRecalled) return;
                  e.preventDefault();
                  setContextMsg({
                    msg,
                    x: Math.max(8, Math.min(e.clientX, window.innerWidth - 208)),
                    y: Math.max(8, Math.min(e.clientY, window.innerHeight - 220)),
                  });
                }}
                className={`group flex gap-2.5 ${mine ? 'flex-row-reverse' : ''}`}
              >
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[10px] font-bold text-slate-700">
                  {getInitials(msg.sender.fullName)}
                </div>

                <div className={`max-w-[80%] ${mine ? 'items-end text-right' : ''}`}>
                  <div className="mb-0.5 flex items-center gap-2 text-[11px] text-slate-500">
                    <span className="font-semibold text-slate-800">{msg.sender.fullName}</span>
                    <span>{formatDateTime(msg.createdAt)}</span>
                    {msg.isPinned && <Pin className="h-3 w-3 text-amber-600" />}
                  </div>

                  {msg.replyTo && (
                    <div className="mb-1 rounded border-l-2 border-slate-400 bg-slate-100 px-2 py-1 text-left text-[11px] text-slate-600">
                      <span className="font-semibold">{msg.replyTo.sender.fullName}: </span>
                      {msg.replyTo.content}
                    </div>
                  )}

                  <div className="relative inline-block max-w-full">
                    {isRecalled ? (
                      <div className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-2 text-left text-[12.5px] italic text-slate-400">
                        <Undo2 className="h-3.5 w-3.5 shrink-0" />
                        <span>{msg.content}</span>
                      </div>
                    ) : msg.messageType === 'task_card' && msg.linkedTask ? (
                      <button
                        type="button"
                        onClick={() => onOpenTaskCard?.(msg.linkedTask!.id)}
                        className="w-full rounded-xl border border-amber-300 bg-amber-50 p-3 text-left transition hover:bg-amber-100"
                      >
                        <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-amber-800">
                          <CheckSquare className="h-3.5 w-3.5" />
                          Task được giao từ chat
                        </div>
                        <div className="mt-1 text-xs font-bold text-slate-900">
                          {msg.linkedTask.title}
                        </div>
                        <div className="mt-1 text-[11px] text-slate-600">
                          Trạng thái: {msg.linkedTask.status} · Ưu tiên: {msg.linkedTask.priority}
                        </div>
                      </button>
                    ) : msg.messageType === 'image' && msg.attachmentUrl ? (
                      <ChatImagePreview
                        url={msg.attachmentUrl}
                        alt={msg.content}
                        onOpenLightbox={(src) => setLightboxImage({ src, msg })}
                      />
                    ) : (
                      <div
                        className={`inline-block rounded-xl px-3 py-2 text-left text-[13px] whitespace-pre-wrap ${
                          mine
                            ? 'bg-indigo-600 text-white'
                            : 'border border-slate-200 bg-slate-50 text-slate-800'
                        }`}
                      >
                        {renderMessageContent(
                          msg.content,
                          mine,
                          activeConversation?.participants.map((p) => p.user.fullName) ?? [],
                        )}
                        {msg.attachmentUrl && (() => {
                          const savedLocal = getSavedLocalFile(msg.id);
                          return (
                            <div className="mt-1.5 flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  void handleOpenAttachment(msg.id, msg.attachmentUrl!, msg.content)
                                }
                                className={`underline ${mine ? 'text-indigo-100' : 'text-indigo-600'}`}
                              >
                                {savedLocal ? 'Mở file' : 'Tải & Mở'}
                              </button>
                              {savedLocal && (
                                <button
                                  type="button"
                                  title="Mở thư mục chứa file"
                                  onClick={() => void handleRevealAttachment(savedLocal.absolutePath)}
                                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] ${
                                    mine
                                      ? 'bg-indigo-500/50 text-white hover:bg-indigo-500'
                                      : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                                  }`}
                                >
                                  <FolderOpen className="h-3 w-3" />
                                  Thư mục
                                </button>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    )}

                    {!isRecalled && (
                      <div
                        className={`pointer-events-none absolute top-1/2 z-10 flex -translate-y-1/2 items-center gap-0.5 rounded-lg border border-slate-200 bg-white/95 px-1 py-0.5 opacity-0 shadow-sm transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 ${
                          mine ? 'right-full mr-1.5' : 'left-full ml-1.5'
                        }`}
                      >
                        <button
                          type="button"
                          title="Trả lời"
                          onClick={() => setReplyTo(msg)}
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <Reply className="h-3 w-3" />
                        </button>
                        {canPinAndConvert && (
                          <>
                            <button
                              type="button"
                              title="Ghim tin nhắn"
                              onClick={() => void handlePin(msg.id)}
                              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-amber-600"
                            >
                              <Pin className="h-3 w-3" />
                            </button>
                            {onConvertToTask && (
                              <button
                                type="button"
                                title="Giao thành Task"
                                onClick={() => onConvertToTask(msg)}
                                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
                              >
                                <CheckSquare className="h-3 w-3" />
                              </button>
                            )}
                          </>
                        )}
                        {canRecall && (
                          <button
                            type="button"
                            title="Thu hồi tin nhắn"
                            onClick={() => void handleRecall(msg.id)}
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Undo2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    )}

                    {!mine && !isRecalled && (
                      <div className="group/react pointer-events-none absolute -right-2.5 -bottom-2.5 z-10 opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100">
                        <div className="pointer-events-none absolute right-0 bottom-full mb-1 flex items-center gap-0.5 rounded-full border border-slate-200 bg-white px-1.5 py-0.5 opacity-0 shadow-md transition-opacity group-hover/react:pointer-events-auto group-hover/react:opacity-100">
                          {QUICK_EMOJIS.map((emoji) => (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() => void handleReaction(msg.id, emoji)}
                              className="rounded-full px-1 py-0.5 text-[12px] transition hover:scale-110 hover:bg-slate-100"
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          title="Thả cảm xúc"
                          onClick={() => void handleReaction(msg.id, '👍')}
                          className="flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-sm transition hover:border-indigo-300 hover:text-indigo-600"
                        >
                          <ThumbsUp className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {msg.reactions.length > 0 && (
                    <div className={`mt-1.5 flex flex-wrap items-center gap-1 ${mine ? 'justify-end' : ''}`}>
                      {msg.reactions.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => void handleReaction(msg.id, r.emoji)}
                          className="rounded-full border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] hover:bg-slate-100"
                        >
                          {r.emoji}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {typingNames.length > 0 && (
        <div className="px-4 py-1 text-[11px] text-slate-500">
          {typingNames.join(', ')} đang nhập...
        </div>
      )}

      {replyTo && (
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-1.5 text-xs text-slate-600">
          <span className="truncate">
            Trả lời <strong>{replyTo.sender.fullName}</strong>: {replyTo.content}
          </span>
          <button type="button" onClick={() => setReplyTo(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <form
        onSubmit={handleSend}
        className="relative flex items-center gap-2 border-t border-slate-200 bg-white p-3"
      >
        {mentionOptions.length > 0 && (
          <div className="absolute bottom-full left-3 z-40 mb-2 max-h-64 w-72 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1.5 shadow-lg">
            {mentionOptions.map((item, idx) => {
              const active = idx === Math.min(mentionIndex, mentionOptions.length - 1);
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    insertMention(item);
                  }}
                  className={`flex w-full items-center gap-2.5 px-3 py-2 text-left transition ${
                    active ? 'bg-slate-100' : 'hover:bg-slate-50'
                  }`}
                >
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold ${
                      item.isAll
                        ? 'bg-indigo-600 text-white'
                        : 'bg-indigo-100 text-indigo-700'
                    }`}
                  >
                    {item.isAll ? '@' : getInitials(item.label)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-medium text-slate-900">
                      {item.label}
                      {item.isAll && (
                        <span className="ml-1.5 font-medium text-indigo-600">· @All</span>
                      )}
                    </div>
                    {!item.isAll && (
                      <div className="truncate text-[11px] text-slate-500">{item.sublabel}</div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleUpload(file);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          title="Đính kèm file / ảnh"
          onClick={() => fileInputRef.current?.click()}
          className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
        >
          <Paperclip className="h-4 w-4" />
        </button>

        <input
          ref={textInputRef}
          value={text}
          onChange={(e) => handleTyping(e.target.value)}
          onKeyDown={handleInputKeyDown}
          onPaste={handlePaste}
          placeholder="Nhập tin nhắn (@tên để nhắc, kéo thả hoặc dán ảnh)..."
          className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-[13px] outline-none focus:border-indigo-600"
        />

        <button
          type="submit"
          disabled={sending || !text.trim()}
          className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3.5 py-2 text-[13px] font-medium text-white hover:bg-indigo-700 disabled:opacity-40"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>

      {contextMsg && (
        <div
          style={{ top: contextMsg.y, left: contextMsg.x }}
          className="fixed z-50 w-48 rounded-xl border border-slate-200 bg-white py-1 text-xs shadow-lg"
        >
          <button
            type="button"
            onClick={() => {
              setReplyTo(contextMsg.msg);
              setContextMsg(null);
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-100"
          >
            <Reply className="h-3.5 w-3.5" />
            Trả lời trích dẫn
          </button>
          <button
            type="button"
            onClick={() => {
              void handleReaction(contextMsg.msg.id, '👍');
              setContextMsg(null);
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-100"
          >
            <Smile className="h-3.5 w-3.5" />
            Thả 👍
          </button>
          {canPinAndConvert && (
            <>
              <button
                type="button"
                onClick={() => {
                  void handlePin(contextMsg.msg.id);
                  setContextMsg(null);
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-100"
              >
                <Pin className="h-3.5 w-3.5" />
                {contextMsg.msg.isPinned ? 'Bỏ ghim tin nhắn' : 'Ghim tin nhắn'}
              </button>
              {onConvertToTask && (
                <button
                  type="button"
                  onClick={() => {
                    onConvertToTask(contextMsg.msg);
                    setContextMsg(null);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left font-semibold text-amber-800 hover:bg-amber-50"
                >
                  <CheckSquare className="h-3.5 w-3.5" />
                  Giao thành Task
                </button>
              )}
            </>
          )}
          {contextMsg.msg.senderId === user?.id &&
            contextMsg.msg.messageType !== 'system' &&
            contextMsg.msg.messageType !== 'task_card' && (
              <button
                type="button"
                onClick={() => {
                  const targetId = contextMsg.msg.id;
                  setContextMsg(null);
                  void handleRecall(targetId);
                }}
                className="flex w-full items-center gap-2 border-t border-slate-100 px-3 py-2 text-left font-medium text-rose-600 hover:bg-rose-50"
              >
                <Undo2 className="h-3.5 w-3.5" />
                Thu hồi tin nhắn
              </button>
            )}
        </div>
      )}

      {lightboxImage && (() => {
        const savedLocal = getSavedLocalFile(lightboxImage.msg.id);
        return (
          <ImageLightboxModal
            src={lightboxImage.src}
            title={lightboxImage.msg.content}
            savedLocalPath={savedLocal?.absolutePath ?? null}
            onOpenExternal={() =>
              void handleOpenAttachment(
                lightboxImage.msg.id,
                lightboxImage.msg.attachmentUrl!,
                lightboxImage.msg.content,
              )
            }
            onRevealFolder={
              savedLocal
                ? () => void handleRevealAttachment(savedLocal.absolutePath)
                : null
            }
            onClose={() => setLightboxImage(null)}
          />
        );
      })()}
    </div>
  );
}
