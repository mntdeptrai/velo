import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileText,
  Headphones,
  Paperclip,
  Phone,
  Play,
  Plus,
  Search,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuthStore } from '../stores/auth.store';
import { useWorkspaceStore } from '../stores/workspace.store';
import { isBoss } from '../lib/permissions';
import {
  formatDateTime,
  formatShortDate,
  getDeadlineHealth,
  getInitials,
  TASK_PRIORITIES,
} from '../lib/workspace';
import { downloadAndOpenAttachment, resizeImageIfNeeded } from '../lib/local-files';
import { CustomSelect } from '../components/CustomSelect';
import { ChatImagePreview, ImageLightboxModal } from '../components/ChatImagePreview';
import type {
  SupportTicket,
  TaskPriority,
  TicketAttachment,
  TicketStatus,
} from '../types/domain';

type TicketFilter = 'active' | 'closed' | 'all';

const PRIORITY_BADGE: Record<TaskPriority, string> = {
  low: 'bg-slate-100 text-slate-600',
  medium: 'bg-sky-50 text-sky-700',
  high: 'bg-amber-50 text-amber-800',
  urgent: 'bg-rose-100 text-rose-700',
};

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const STATUS_META: Record<TicketStatus, { label: string; badge: string }> = {
  open: { label: 'Mới giao', badge: 'bg-sky-50 text-sky-700 border-sky-200' },
  in_progress: { label: 'Đang xử lý', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
  closed: { label: 'Đã đóng', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
};

export function TicketsPage() {
  const { user } = useAuthStore();
  const { tickets, users, loadTickets, refreshAnalytics } = useWorkspaceStore();
  const bossUser = isBoss(user);

  const [filter, setFilter] = useState<TicketFilter>('active');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const [reportText, setReportText] = useState('');
  const [attachments, setAttachments] = useState<TicketAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [submittingClose, setSubmittingClose] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{
    src: string;
    title: string;
    attId: string;
    url: string;
    ticketCode: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  const q = search.trim().toLowerCase();
  const filteredTickets = tickets.filter((t) => {
    if (filter === 'active' && t.status === 'closed') return false;
    if (filter === 'closed' && t.status !== 'closed') return false;
    if (q) {
      const hay = `${t.code} ${t.customerName} ${t.customerContact} ${t.title} ${t.assignee.fullName}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const activeTicket: SupportTicket | null =
    filteredTickets.find((t) => t.id === selectedId) ?? filteredTickets[0] ?? null;

  useEffect(() => {
    if (activeTicket) {
      setSelectedId(activeTicket.id);
      setReportText(activeTicket.resolutionReport ?? '');
      setAttachments(activeTicket.resolutionAttachments ?? []);
      setActionError(null);
      setActionMessage(null);
    } else {
      setReportText('');
      setAttachments([]);
    }
  }, [activeTicket?.id]);

  const canWorkOnTicket =
    !!activeTicket && (bossUser || activeTicket.assigneeId === user?.id);

  const handleUploadFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (list.length === 0) return;
    setUploading(true);
    setActionError(null);
    try {
      const uploaded: TicketAttachment[] = [];
      for (const raw of list) {
        const prepared = await resizeImageIfNeeded(raw);
        const saved = await api.uploadTicketAttachment(prepared);
        uploaded.push(saved);
      }
      setAttachments((prev) => [...prev, ...uploaded].slice(0, 15));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không thể tải tệp đính kèm');
    } finally {
      setUploading(false);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      void handleUploadFiles(e.target.files);
      e.target.value = '';
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files?.length) {
      void handleUploadFiles(e.dataTransfer.files);
    }
  };

  const handleStartWorking = async () => {
    if (!activeTicket) return;
    setStatusBusy(true);
    setActionError(null);
    try {
      await api.updateTicketStatus(activeTicket.id, 'in_progress');
      await Promise.all([loadTickets(), refreshAnalytics()]);
      setActionMessage('Đã chuyển trạng thái sang Đang xử lý');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái');
    } finally {
      setStatusBusy(false);
    }
  };

  const handleCloseTicket = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeTicket) return;
    if (!reportText.trim()) {
      setActionError('Vui lòng nhập báo cáo kết quả xử lý trước khi đóng ticket');
      return;
    }
    setSubmittingClose(true);
    setActionError(null);
    setActionMessage(null);
    try {
      await api.closeTicket(activeTicket.id, {
        resolutionReport: reportText.trim(),
        attachments,
      });
      await Promise.all([loadTickets(), refreshAnalytics()]);
      setActionMessage('Đã gửi báo cáo và đóng ticket thành công');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không thể đóng ticket');
    } finally {
      setSubmittingClose(false);
    }
  };

  const handleDeleteTicket = async () => {
    if (!activeTicket || !bossUser) return;
    setStatusBusy(true);
    setActionError(null);
    try {
      await api.deleteTicket(activeTicket.id);
      await Promise.all([loadTickets(), refreshAnalytics()]);
      setSelectedId(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không thể xóa ticket');
    } finally {
      setStatusBusy(false);
    }
  };

  const openCount = tickets.filter((t) => t.status !== 'closed').length;
  const closedCount = tickets.filter((t) => t.status === 'closed').length;

  return (
    <div className="flex h-full flex-col bg-slate-50 md:flex-row">
      <div className="flex w-full shrink-0 flex-col border-b border-slate-200 bg-white md:w-80 md:border-r md:border-b-0 lg:w-96">
        <div className="border-b border-slate-200 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
                <Headphones className="h-4 w-4" />
              </div>
              <div>
                <h1 className="text-[15px] font-semibold text-slate-900">Ticket hỗ trợ</h1>
                <p className="text-[11px] text-slate-500">
                  {openCount} đang mở · {closedCount} đã đóng
                </p>
              </div>
            </div>
            {bossUser && (
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Tạo ticket
              </button>
            )}
          </div>

          <div className="mt-3 flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            {(
              [
                { key: 'active', label: `Đang xử lý (${openCount})` },
                { key: 'closed', label: `Đã đóng (${closedCount})` },
                { key: 'all', label: 'Tất cả' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilter(tab.key)}
                className={`flex-1 rounded-md px-2 py-1.5 text-[12px] font-medium transition ${
                  filter === tab.key
                    ? 'bg-white text-indigo-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative mt-2.5">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
            <input
              aria-label="Tìm ticket"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-full border border-slate-200 bg-slate-100 py-1.5 pr-3 pl-8 text-[13px] text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5">
          {filteredTickets.length === 0 ? (
            <div className="px-4 py-12 text-center text-xs text-slate-400">
              {bossUser
                ? 'Chưa có ticket nào. Bấm "Tạo ticket" để giao hỗ trợ khách hàng.'
                : 'Chưa có ticket hỗ trợ nào được giao cho bạn.'}
            </div>
          ) : (
            <div className="space-y-1.5">
              {filteredTickets.map((ticket) => {
                const selected = activeTicket?.id === ticket.id;
                const statusMeta = STATUS_META[ticket.status];
                const priorityMeta = TASK_PRIORITIES.find((p) => p.key === ticket.priority);
                const health = getDeadlineHealth(ticket.deadline, ticket.status === 'closed');
                return (
                  <button
                    key={ticket.id}
                    type="button"
                    onClick={() => setSelectedId(ticket.id)}
                    className={`w-full rounded-xl border p-3 text-left transition ${
                      selected
                        ? 'border-indigo-300 bg-indigo-50/60 shadow-sm'
                        : 'border-slate-200/80 bg-white hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                          {ticket.code}
                        </span>
                        {priorityMeta && (
                          <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${PRIORITY_BADGE[ticket.priority]}`}>
                            {priorityMeta.label}
                          </span>
                        )}
                      </div>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusMeta.badge}`}>
                        {statusMeta.label}
                      </span>
                    </div>

                    <div className="mt-1.5 line-clamp-2 text-[13px] font-semibold text-slate-900">
                      {ticket.title}
                    </div>

                    <div className="mt-1 truncate text-[12px] font-medium text-indigo-700">
                      KH: {ticket.customerName}
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span className="flex min-w-0 items-center gap-1.5 truncate">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[9px] font-bold text-indigo-700">
                          {getInitials(ticket.assignee.fullName)}
                        </span>
                        <span className="truncate">{ticket.assignee.fullName}</span>
                      </span>
                      {ticket.deadline && (
                        <span
                          className={`shrink-0 font-medium tabular-nums ${
                            health === 'overdue'
                              ? 'text-rose-600'
                              : health === 'due_soon'
                                ? 'text-amber-600'
                                : 'text-slate-500'
                          }`}
                        >
                          {formatShortDate(ticket.deadline)}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        {!activeTicket ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
              <Headphones className="h-6 w-6" />
            </div>
            <h2 className="mt-3 text-[15px] font-semibold text-slate-900">
              Ticket hỗ trợ khách hàng
            </h2>
            <p className="mt-1 max-w-sm text-[13px] text-slate-500">
              Các yêu cầu hỗ trợ ngoài dự án do Boss tạo và chỉ định cho nhân sự xử lý, báo cáo và đóng lại sau khi hoàn thành.
            </p>
            {bossUser && (
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-[13px] font-semibold text-white hover:bg-indigo-700"
              >
                <Plus className="h-4 w-4" />
                Tạo ticket đầu tiên
              </button>
            )}
          </div>
        ) : (
          <div className="mx-auto max-w-3xl space-y-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-xs font-bold text-indigo-700">
                      {activeTicket.code}
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                        STATUS_META[activeTicket.status].badge
                      }`}
                    >
                      {STATUS_META[activeTicket.status].label}
                    </span>
                    {TASK_PRIORITIES.find((p) => p.key === activeTicket.priority) && (
                      <span
                        className={`rounded px-2 py-0.5 text-xs font-semibold ${
                          PRIORITY_BADGE[activeTicket.priority]
                        }`}
                      >
                        Ưu tiên: {TASK_PRIORITIES.find((p) => p.key === activeTicket.priority)!.label}
                      </span>
                    )}
                    {getDeadlineHealth(activeTicket.deadline, activeTicket.status === 'closed') ===
                      'overdue' && (
                      <span className="inline-flex items-center gap-1 rounded bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-700">
                        <AlertTriangle className="h-3 w-3" />
                        Quá hạn
                      </span>
                    )}
                  </div>
                  <h2 className="mt-2.5 text-[18px] font-semibold text-slate-900">
                    {activeTicket.title}
                  </h2>
                </div>

                <div className="flex items-center gap-2">
                  {activeTicket.status === 'open' && canWorkOnTicket && (
                    <button
                      type="button"
                      disabled={statusBusy}
                      onClick={() => void handleStartWorking()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 disabled:opacity-50"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Nhận xử lý
                    </button>
                  )}
                  {bossUser && (
                    <button
                      type="button"
                      disabled={statusBusy}
                      onClick={() => void handleDeleteTicket()}
                      title="Xóa ticket"
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-400 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-xs sm:grid-cols-2">
                <div className="flex items-center gap-2 text-slate-700">
                  <UserIcon className="h-4 w-4 shrink-0 text-indigo-600" />
                  <div>
                    <div className="text-[11px] text-slate-500">Khách hàng</div>
                    <div className="font-semibold text-slate-900">{activeTicket.customerName}</div>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-slate-700">
                  <Phone className="h-4 w-4 shrink-0 text-indigo-600" />
                  <div>
                    <div className="text-[11px] text-slate-500">Liên hệ</div>
                    <div className="font-medium text-slate-900">
                      {activeTicket.customerContact || 'Chưa cập nhật'}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-slate-700">
                  <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[10px] font-bold text-indigo-700">
                    {getInitials(activeTicket.assignee.fullName)}
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Người được chỉ định</div>
                    <div className="font-semibold text-slate-900">
                      {activeTicket.assignee.fullName}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-slate-700">
                  <Clock className="h-4 w-4 shrink-0 text-slate-500" />
                  <div>
                    <div className="text-[11px] text-slate-500">Hạn xử lý / Ngày tạo</div>
                    <div className="font-medium text-slate-900 tabular-nums">
                      {activeTicket.deadline
                        ? formatDateTime(activeTicket.deadline)
                        : 'Không giới hạn'}{' '}
                      · Tạo {formatShortDate(activeTicket.createdAt)}
                    </div>
                  </div>
                </div>
              </div>

              {activeTicket.description && (
                <div className="mt-4">
                  <div className="mb-1.5 text-xs font-semibold text-slate-600">
                    Thông tin &amp; yêu cầu hỗ trợ
                  </div>
                  <div className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 text-[13px] leading-relaxed text-slate-800">
                    {activeTicket.description}
                  </div>
                </div>
              )}
            </div>

            {activeTicket.status === 'closed' ? (
              <div className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-100 pb-3">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                    <div>
                      <h3 className="text-[15px] font-semibold text-emerald-900">
                        Báo cáo hoàn thành &amp; Đã đóng ticket
                      </h3>
                      <p className="text-xs text-slate-500">
                        Đóng bởi {activeTicket.closedBy?.fullName ?? activeTicket.assignee.fullName}{' '}
                        lúc {formatDateTime(activeTicket.closedAt)}
                      </p>
                    </div>
                  </div>
                  {bossUser && (
                    <button
                      type="button"
                      disabled={statusBusy}
                      onClick={() => void handleStartWorking()}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                    >
                      Mở lại ticket
                    </button>
                  )}
                </div>

                <div className="mt-3 whitespace-pre-wrap text-[13px] leading-relaxed text-slate-800">
                  {activeTicket.resolutionReport || 'Không có nội dung báo cáo.'}
                </div>

                {activeTicket.resolutionAttachments.length > 0 && (
                  <div className="mt-4 space-y-2.5">
                    <div className="text-xs font-semibold text-slate-600">
                      Tệp minh chứng ({activeTicket.resolutionAttachments.length})
                    </div>
                    <div className="flex flex-wrap gap-2.5">
                      {activeTicket.resolutionAttachments
                        .filter((att) => att.fileType === 'image')
                        .map((att) => (
                          <div key={att.id} className="w-44">
                            <ChatImagePreview
                              url={att.url}
                              alt={att.fileName}
                              onOpenLightbox={(src) =>
                                setLightbox({
                                  src,
                                  title: att.fileName,
                                  attId: att.id,
                                  url: att.url,
                                  ticketCode: activeTicket.code,
                                })
                              }
                            />
                          </div>
                        ))}
                    </div>
                    <div className="space-y-1.5">
                      {activeTicket.resolutionAttachments
                        .filter((att) => att.fileType !== 'image')
                        .map((att) => (
                          <button
                            key={att.id}
                            type="button"
                            onClick={() =>
                              void downloadAndOpenAttachment(
                                att.id,
                                att.url,
                                `Ticket-${activeTicket.code}`,
                                att.fileName,
                              )
                            }
                            className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs hover:border-indigo-300 hover:bg-indigo-50/40"
                          >
                            <span className="flex min-w-0 items-center gap-2 font-medium text-slate-800">
                              <FileText className="h-4 w-4 shrink-0 text-indigo-600" />
                              <span className="truncate">{att.fileName}</span>
                            </span>
                            <span className="shrink-0 text-[11px] text-slate-500">
                              {formatFileSize(att.fileSize)}
                            </span>
                          </button>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            ) : canWorkOnTicket ? (
              <form
                onSubmit={handleCloseTicket}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <h3 className="text-[15px] font-semibold text-slate-900">
                  Báo cáo kết quả &amp; Đóng ticket
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Nhập nội dung đã hỗ trợ khách hàng và đính kèm ảnh/tệp minh chứng (nếu có) để đóng ticket.
                </p>

                <div className="mt-3.5">
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Nội dung báo cáo hoàn thành *
                  </label>
                  <textarea
                    required
                    rows={4}
                    value={reportText}
                    onChange={(e) => setReportText(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-[13px] text-slate-900 outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100"
                  />
                </div>

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={handleDrop}
                  className={`mt-3.5 rounded-xl border border-dashed p-3.5 transition ${
                    dragging
                      ? 'border-indigo-500 bg-indigo-50/70'
                      : 'border-slate-300 bg-slate-50/60'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
                      <Paperclip className="h-3.5 w-3.5 text-slate-400" />
                      Ảnh / tệp minh chứng ({attachments.length})
                    </span>
                    <div>
                      <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        onChange={handleFileChange}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={() => fileInputRef.current?.click()}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        {uploading ? 'Đang tải...' : 'Chọn ảnh / file'}
                      </button>
                    </div>
                  </div>

                  {attachments.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {attachments.map((att) => (
                        <div
                          key={att.id}
                          className="relative flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                        >
                          <span className="max-w-[180px] truncate font-medium text-slate-800">
                            {att.fileName}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setAttachments((prev) => prev.filter((item) => item.id !== att.id))
                            }
                            className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {actionError && (
                  <div className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                    {actionError}
                  </div>
                )}
                {actionMessage && (
                  <div className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                    {actionMessage}
                  </div>
                )}

                <div className="mt-4 flex justify-end">
                  <button
                    type="submit"
                    disabled={submittingClose || uploading}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-[13px] font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {submittingClose ? 'Đang đóng ticket...' : 'Báo cáo & Đóng ticket'}
                  </button>
                </div>
              </form>
            ) : null}
          </div>
        )}
      </div>

      {createOpen && bossUser && (
        <CreateTicketModal
          users={users.filter((u) => u.isActive)}
          onClose={() => setCreateOpen(false)}
          onCreated={async (created) => {
            await Promise.all([loadTickets(), refreshAnalytics()]);
            setFilter('active');
            setSelectedId(created.id);
            setCreateOpen(false);
          }}
        />
      )}
      {lightbox && (
        <ImageLightboxModal
          src={lightbox.src}
          title={lightbox.title}
          savedLocalPath={null}
          onOpenExternal={() =>
            void downloadAndOpenAttachment(
              lightbox.attId,
              lightbox.url,
              `Ticket-${lightbox.ticketCode}`,
              lightbox.title,
            )
          }
          onRevealFolder={null}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
}

interface CreateTicketModalProps {
  users: { id: string; fullName: string; systemRole: string }[];
  onClose: () => void;
  onCreated: (ticket: SupportTicket) => Promise<void>;
}

function CreateTicketModal({ users, onClose, onCreated }: CreateTicketModalProps) {
  const [customerName, setCustomerName] = useState('');
  const [customerContact, setCustomerContact] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [deadline, setDeadline] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [assigneeSearch, setAssigneeSearch] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const q = assigneeSearch.trim().toLowerCase();
  const filteredUsers = users.filter((u) => !q || u.fullName.toLowerCase().includes(q));

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!assigneeId) {
      setError('Vui lòng chọn nhân sự xử lý ticket');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const created = await api.createTicket({
        customerName: customerName.trim(),
        customerContact: customerContact.trim() || undefined,
        title: title.trim(),
        description: description.trim() || undefined,
        priority,
        deadline: deadline ? new Date(deadline).toISOString() : null,
        assigneeId,
      });
      await onCreated(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo ticket');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Tạo ticket hỗ trợ khách hàng</h2>
            <p className="text-xs text-slate-500">
              Công việc hỗ trợ độc lập, không gắn với dự án nào
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Tên khách hàng *
              </label>
              <input
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-indigo-600"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Liên hệ (SĐT / Zalo)
              </label>
              <input
                value={customerContact}
                onChange={(e) => setCustomerContact(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-indigo-600"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Tiêu đề yêu cầu *
            </label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-600"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Thông tin chi tiết
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-indigo-600"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Ưu tiên</label>
              <CustomSelect
                value={priority}
                onChange={(val) => setPriority(val as TaskPriority)}
                options={TASK_PRIORITIES.map((p) => ({ value: p.key, label: p.label }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Hạn xử lý</label>
              <input
                type="datetime-local"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-indigo-600"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-600">
              Chỉ định nhân sự xử lý *
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-3.5 h-4 w-4 text-slate-400" />
              <input
                aria-label="Tìm nhân sự xử lý"
                value={assigneeSearch}
                onChange={(e) => setAssigneeSearch(e.target.value)}
                className="w-full rounded-full border border-slate-200 bg-slate-100 py-2 pr-4 pl-10 text-[13px] text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
              />
            </div>

            <div className="max-h-40 overflow-y-auto rounded-xl border border-slate-200 p-1">
              {filteredUsers.length === 0 ? (
                <div className="px-3 py-4 text-center text-xs text-slate-400">
                  Không tìm thấy nhân sự phù hợp.
                </div>
              ) : (
                <div className="space-y-0.5">
                  {filteredUsers.map((u) => {
                    const checked = assigneeId === u.id;
                    return (
                      <label
                        key={u.id}
                        className={`flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-1.5 transition hover:bg-slate-100 ${
                          checked ? 'bg-indigo-50/70' : ''
                        }`}
                      >
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[11px] font-semibold text-indigo-700">
                          {getInitials(u.fullName)}
                        </div>
                        <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-slate-900">
                          {u.fullName}
                        </span>
                        <input
                          type="radio"
                          name="ticket-assignee"
                          checked={checked}
                          onChange={() => setAssigneeId(u.id)}
                          className="ml-auto h-4 w-4 shrink-0 accent-indigo-600"
                        />
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {error && (
            <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-[13px] font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {submitting ? 'Đang tạo...' : 'Giao ticket'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
