import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  Download,
  FileText,
  Image as ImageIcon,
  Paperclip,
  Plus,
  Send,
  Target,
  Trash2,
  Upload,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuthStore } from '../stores/auth.store';
import { useWorkspaceStore } from '../stores/workspace.store';
import { isBoss } from '../lib/permissions';
import { getInitials } from '../lib/workspace';
import { downloadAndOpenAttachment, resizeImageIfNeeded } from '../lib/local-files';
import { ChatImagePreview, ImageLightboxModal } from '../components/ChatImagePreview';
import type {
  DailyReport,
  DailyReportAttachment,
  DailyReportListResponse,
} from '../types/domain';

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shiftDateString(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
  const ny = dt.getFullYear();
  const nm = String(dt.getMonth() + 1).padStart(2, '0');
  const nd = String(dt.getDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

function formatDisplayDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('vi-VN', {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function formatShortDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-');
  if (!y || !m || !d) return dateStr;
  return `${d}/${m}/${y}`;
}

function formatDateTimeFull(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function formatTimeOnly(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileExtensionLabel(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  if (idx === -1 || idx === fileName.length - 1) return 'FILE';
  return fileName.slice(idx + 1).toUpperCase().slice(0, 5);
}

const MAX_ATTACHMENTS = 30;

export function DailyReportsPage() {
  const { user } = useAuthStore();
  const { dailyReportRefreshTick, dailyReportsByDate, setDailyReportCache } = useWorkspaceStore();
  const bossUser = isBoss(user);

  const today = getTodayDateString();
  const [activeTab, setActiveTab] = useState<'team' | 'mine'>(bossUser ? 'team' : 'mine');
  const [selectedDate, setSelectedDate] = useState(today);
  const isPastDate = selectedDate < today;
  const [staffFilter, setStaffFilter] = useState<string>('all');

  const initialCached = dailyReportsByDate[today] ?? null;
  const initialMyReport =
    initialCached?.myHistory.find((r) => r.reportDate === today) ??
    initialCached?.reports.find((r) => r.userId === user?.id && r.reportDate === today) ??
    null;

  const [listData, setListData] = useState<DailyReportListResponse | null>(initialCached);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const [completedWork, setCompletedWork] = useState(initialMyReport?.completedWork ?? '');
  const [nextPlan, setNextPlan] = useState(initialMyReport?.nextPlan ?? '');
  const [blockers, setBlockers] = useState(initialMyReport?.blockers ?? '');
  const [attachments, setAttachments] = useState<DailyReportAttachment[]>(
    initialMyReport?.attachments ?? [],
  );
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{ src: string; item: DailyReportAttachment } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dirtyRef = useRef(false);
  const attachmentsCountRef = useRef(attachments.length);
  const uploadQueueRef = useRef<File[]>([]);
  const isUploadingRef = useRef(false);
  const lastDateRef = useRef(selectedDate);

  useEffect(() => {
    attachmentsCountRef.current = attachments.length;
  }, [attachments.length]);

  const applyReportToForm = useCallback(
    (res: DailyReportListResponse, dateKey: string) => {
      const myExisting =
        res.myHistory.find((r) => r.reportDate === dateKey) ??
        res.reports.find((r) => r.userId === user?.id && r.reportDate === dateKey) ??
        null;

      dirtyRef.current = false;
      setUploadError(null);
      if (myExisting) {
        setCompletedWork(myExisting.completedWork);
        setNextPlan(myExisting.nextPlan);
        setBlockers(myExisting.blockers);
        const nextAttachments = myExisting.attachments ?? [];
        attachmentsCountRef.current = nextAttachments.length;
        setAttachments(nextAttachments);
      } else {
        setCompletedWork('');
        setNextPlan('');
        setBlockers('');
        attachmentsCountRef.current = 0;
        setAttachments([]);
      }
    },
    [user?.id],
  );

  const loadData = useCallback(
    async (forceApplyForm = false) => {
      const dateChanged = lastDateRef.current !== selectedDate;
      if (dateChanged) {
        lastDateRef.current = selectedDate;
        dirtyRef.current = false;
      }
      const shouldApply = forceApplyForm || dateChanged || !dirtyRef.current;

      const cached = useWorkspaceStore.getState().dailyReportsByDate[selectedDate] ?? null;
      if (cached) {
        setListData(cached);
        if (shouldApply) applyReportToForm(cached, selectedDate);
      } else {
        setLoading(true);
      }
      setApiError(null);
      try {
        const res = await api.listDailyReports({ date: selectedDate });
        setDailyReportCache(selectedDate, res);
        setListData(res);
        if (forceApplyForm || dateChanged || !dirtyRef.current) {
          applyReportToForm(res, selectedDate);
        }
      } catch (err) {
        if (!cached) {
          setApiError(
            err instanceof Error
              ? err.message
              : 'Không tải được dữ liệu báo cáo ngày.',
          );
        }
      } finally {
        setLoading(false);
      }
    },
    [selectedDate, applyReportToForm, setDailyReportCache],
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData, dailyReportRefreshTick]);

  const processUploadQueue = useCallback(async () => {
    if (isUploadingRef.current) return;
    isUploadingRef.current = true;
    setUploading(true);
    setSaveMessage(null);

    let done = 0;
    let total = uploadQueueRef.current.length;
    const errors: string[] = [];
    let limitReached = false;

    setUploadProgress({ done: 0, total });

    try {
      while (uploadQueueRef.current.length > 0) {
        const rawFile = uploadQueueRef.current.shift()!;
        if (attachmentsCountRef.current >= MAX_ATTACHMENTS) {
          limitReached = true;
          uploadQueueRef.current = [];
          break;
        }
        try {
          const prepared = await resizeImageIfNeeded(rawFile);
          const item = await api.uploadDailyReportAttachment(prepared);
          attachmentsCountRef.current += 1;
          dirtyRef.current = true;
          setAttachments((prev) => [...prev, item]);
        } catch (err) {
          const reason = err instanceof Error ? err.message : 'Tải lên thất bại';
          errors.push(`${rawFile.name}: ${reason}`);
        } finally {
          done += 1;
          total = Math.max(total, done + uploadQueueRef.current.length);
          setUploadProgress({ done, total });
        }
      }

      if (limitReached) {
        errors.push(`Đã đạt tối đa ${MAX_ATTACHMENTS} ảnh/tệp đính kèm cho mỗi báo cáo.`);
      }
      if (errors.length > 0) {
        setUploadError(errors.join(' · '));
      }
    } finally {
      isUploadingRef.current = false;
      setUploading(false);
      setUploadProgress(null);
    }
  }, []);

  const uploadFiles = (files: File[]) => {
    if (isPastDate || files.length === 0) return;
    setUploadError(null);
    uploadQueueRef.current.push(...files);
    void processUploadQueue();
  };

  const handleDropFiles = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
    if (isPastDate) return;
    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length > 0) void uploadFiles(files);
  };

  const handlePaste = (e: ClipboardEvent<HTMLFormElement>) => {
    if (isPastDate) return;
    const items = Array.from(e.clipboardData?.items ?? []);
    const fileItems = items.filter((it) => it.kind === 'file');
    if (fileItems.length === 0) return;
    e.preventDefault();
    const files: File[] = [];
    for (const item of fileItems) {
      const raw = item.getAsFile();
      if (!raw) continue;
      const mimeExtMap: Record<string, string> = {
        'image/png': '.png',
        'image/jpeg': '.jpg',
        'image/gif': '.gif',
        'image/webp': '.webp',
      };
      const hasExt = /\.[a-z0-9]+$/i.test(raw.name);
      const ext = mimeExtMap[raw.type] ?? '.png';
      const fileName =
        raw.name && raw.name !== 'image.png' && hasExt
          ? raw.name
          : `bao-cao-${Date.now()}${ext}`;
      files.push(new File([raw], fileName, { type: raw.type || 'image/png' }));
    }
    if (files.length > 0) void uploadFiles(files);
  };

  const handleRemoveAttachment = (id: string) => {
    if (isPastDate) return;
    dirtyRef.current = true;
    setUploadError(null);
    setAttachments((prev) => {
      const next = prev.filter((item) => item.id !== id);
      attachmentsCountRef.current = next.length;
      return next;
    });
  };

  const handleOpenFile = async (item: DailyReportAttachment) => {
    setApiError(null);
    try {
      await downloadAndOpenAttachment(item.id, item.url, 'BaoCaoNgay', item.fileName);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Không thể mở tệp đính kèm');
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (isPastDate || !completedWork.trim() || saving) return;
    setSaving(true);
    setSaveMessage(null);
    setApiError(null);
    try {
      const saved = await api.upsertDailyReport({
        reportDate: selectedDate,
        completedWork: completedWork.trim(),
        nextPlan: nextPlan.trim(),
        blockers: blockers.trim(),
        attachments,
      });
      setSaveMessage(`Đã gửi báo cáo lúc ${formatTimeOnly(saved.updatedAt)} — đã thông báo tới Boss/Admin.`);
      dirtyRef.current = false;
      await loadData(true);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Không thể gửi báo cáo');
    } finally {
      setSaving(false);
    }
  };

  const myHistory: DailyReport[] = listData?.myHistory ?? [];
  const existingForSelectedDate = useMemo(
    () =>
      myHistory.find((r) => r.reportDate === selectedDate) ??
      listData?.reports.find((r) => r.userId === user?.id && r.reportDate === selectedDate) ??
      null,
    [myHistory, listData?.reports, selectedDate, user?.id],
  );

  const teamReports = useMemo(() => {
    const rows = listData?.reports ?? [];
    if (staffFilter === 'all') return rows;
    return rows.filter((r) => r.userId === staffFilter);
  }, [listData, staffFilter]);

  const imageAttachments = attachments.filter((a) => a.fileType === 'image');
  const fileAttachments = attachments.filter((a) => a.fileType !== 'image');

  return (
    <div className="flex h-full overflow-hidden bg-slate-50">
      {/* Left column: History (Staff) or Team Status Roster (Boss) */}
      <aside className="hidden w-72 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="border-b border-slate-200 px-4 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[14px] font-semibold text-slate-900">
              {activeTab === 'team' && bossUser
                ? `Tình trạng nộp (${listData?.stats?.submittedStaffCount ?? 0}/${listData?.stats?.totalStaff ?? 0})`
                : `Lịch sử báo cáo (${myHistory.length})`}
            </h2>
            {selectedDate !== today && (
              <button
                type="button"
                onClick={() => {
                  setSaveMessage(null);
                  setSelectedDate(today);
                }}
                className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
              >
                Hôm nay
              </button>
            )}
          </div>
          <p className="mt-0.5 text-[11.5px] text-slate-400">
            {activeTab === 'team' && bossUser
              ? `Ngày ${formatShortDate(selectedDate)}`
              : 'Chọn ngày để xem hoặc chỉnh sửa'}
          </p>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5">
          {activeTab === 'team' && bossUser ? (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => setStaffFilter('all')}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[13px] font-medium transition ${
                  staffFilter === 'all'
                    ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200/80'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span>Tất cả báo cáo</span>
                <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200 tabular-nums">
                  {listData?.reports.length ?? 0}
                </span>
              </button>

              {(listData?.reports ?? []).length > 0 && (
                <div>
                  <div className="mb-1.5 px-2 text-[10.5px] font-semibold uppercase tracking-wider text-emerald-600">
                    Đã báo cáo ({listData?.reports.length ?? 0})
                  </div>
                  <div className="space-y-1">
                    {(listData?.reports ?? []).map((r) => {
                      const active = staffFilter === r.userId;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setStaffFilter(r.userId)}
                          className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition ${
                            active
                              ? 'bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200/80'
                              : 'hover:bg-slate-100'
                          }`}
                        >
                          <div className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-[10px] font-bold text-emerald-700">
                            {getInitials(r.user.fullName)}
                            <span className="absolute -right-0.5 -bottom-0.5 h-2 w-2 rounded-full border border-white bg-emerald-500" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[12.5px] font-semibold text-slate-800">
                              {r.user.fullName}
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                              <span>{formatTimeOnly(r.updatedAt)}</span>
                              {r.attachments.length > 0 && (
                                <>
                                  <span>·</span>
                                  <span className="inline-flex items-center gap-0.5 text-indigo-600">
                                    <Paperclip className="h-2.5 w-2.5" />
                                    {r.attachments.length}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {(listData?.stats?.missingStaff ?? []).length > 0 && (
                <div>
                  <div className="mb-1.5 px-2 text-[10.5px] font-semibold uppercase tracking-wider text-amber-600">
                    Chưa báo cáo ({listData?.stats?.missingStaff.length})
                  </div>
                  <div className="space-y-1">
                    {(listData?.stats?.missingStaff ?? []).map((staff) => (
                      <div
                        key={staff.id}
                        className="flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-slate-500"
                      >
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-50 text-[10px] font-semibold text-amber-700">
                          {getInitials(staff.fullName)}
                        </div>
                        <div className="min-w-0 flex-1 truncate text-[12.5px]">{staff.fullName}</div>
                        <span className="h-2 w-2 shrink-0 rounded-full bg-amber-400" />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : myHistory.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                <ClipboardList className="h-5 w-5" />
              </div>
              <p className="mt-2.5 text-[13px] font-medium text-slate-600">Chưa có lịch sử</p>
              <p className="mt-0.5 text-[11.5px] text-slate-400">
                Báo cáo đã gửi sẽ lưu theo ngày tại đây.
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {myHistory.map((item) => {
                const active = item.reportDate === selectedDate;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSaveMessage(null);
                      setSelectedDate(item.reportDate);
                    }}
                    className={`w-full rounded-xl border p-3 text-left transition ${
                      active
                        ? 'border-indigo-300 bg-indigo-50/70 shadow-[0_1px_2px_rgba(79,70,229,0.08)]'
                        : 'border-slate-100 bg-slate-50/60 hover:border-slate-200 hover:bg-slate-100/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-[12.5px] font-semibold ${
                          active ? 'text-indigo-700' : 'text-slate-800'
                        }`}
                      >
                        {formatShortDate(item.reportDate)}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                        <Clock className="h-3 w-3" />
                        {formatTimeOnly(item.updatedAt)}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-slate-600">
                      {item.completedWork}
                    </p>
                    {item.attachments.length > 0 && (
                      <div className="mt-1.5 inline-flex items-center gap-1 rounded bg-white px-1.5 py-0.5 text-[10.5px] font-medium text-indigo-600 ring-1 ring-slate-200/80">
                        <Paperclip className="h-2.5 w-2.5" />
                        {item.attachments.length} tệp đính kèm
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="shrink-0 border-b border-slate-200 bg-white px-5 py-3.5 sm:px-6">
          <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
                <ClipboardList className="h-[18px] w-[18px]" />
              </div>
              <div>
                <h1 className="text-[16.5px] font-semibold text-slate-900">
                  Báo cáo công việc hằng ngày
                </h1>
                <p className="text-[12px] capitalize text-slate-500">
                  {formatDisplayDate(selectedDate)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {bossUser && (
                <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                  <button
                    type="button"
                    onClick={() => setActiveTab('team')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] font-medium transition ${
                      activeTab === 'team'
                        ? 'bg-white text-indigo-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Users className="h-3.5 w-3.5" />
                    Báo cáo nhóm
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('mine')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] font-medium transition ${
                      activeTab === 'mine'
                        ? 'bg-white text-indigo-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <ClipboardList className="h-3.5 w-3.5" />
                    Báo cáo của tôi
                  </button>
                </div>
              )}

              <div className="flex items-center rounded-lg border border-slate-200 bg-white p-0.5">
                <button
                  type="button"
                  title="Ngày trước"
                  onClick={() => {
                    setSaveMessage(null);
                    setSelectedDate((prev) => shiftDateString(prev, -1));
                  }}
                  className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <div className="flex items-center px-1.5">
                  <Calendar className="mr-1.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="date"
                    value={selectedDate}
                    max={today}
                    onChange={(e) => {
                      if (e.target.value) {
                        setSaveMessage(null);
                        setSelectedDate(e.target.value);
                      }
                    }}
                    className="bg-transparent text-[13px] font-medium text-slate-700 outline-none"
                  />
                </div>
                <button
                  type="button"
                  title="Ngày sau"
                  disabled={selectedDate >= today}
                  onClick={() => {
                    setSaveMessage(null);
                    setSelectedDate((prev) => shiftDateString(prev, 1));
                  }}
                  className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-35"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          <div className="mx-auto max-w-4xl space-y-4">
            {apiError && (
              <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] text-rose-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <div>{apiError}</div>
              </div>
            )}

            {activeTab === 'team' && bossUser ? (
              loading && !listData ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-[13px] text-slate-400">
                  Đang tải báo cáo...
                </div>
              ) : teamReports.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-white py-16 text-center">
                  <ClipboardList className="mx-auto h-10 w-10 text-slate-300" />
                  <p className="mt-3 text-[15px] font-semibold text-slate-700">
                    Chưa có báo cáo nào cho ngày {formatShortDate(selectedDate)}
                  </p>
                  <p className="mt-1 text-[13px] text-slate-400">
                    Khi nhân sự gửi báo cáo, bạn sẽ nhận được thông báo ngay lập tức.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {teamReports.map((report) => {
                    const imgs = report.attachments.filter((a) => a.fileType === 'image');
                    const files = report.attachments.filter((a) => a.fileType !== 'image');
                    return (
                      <article
                        key={report.id}
                        className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)]"
                      >
                        {/* Author + Date + Time header */}
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-3.5">
                          <div className="flex min-w-0 items-center gap-3">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[12px] font-semibold text-white">
                              {getInitials(report.user.fullName)}
                            </div>
                            <div className="min-w-0">
                              <div className="truncate text-[14px] font-semibold text-slate-900">
                                {report.user.fullName}
                              </div>
                              <div className="truncate text-[12px] text-slate-500">
                                {report.user.email}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
                            <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 font-medium text-slate-600 ring-1 ring-slate-200">
                              <Calendar className="h-3 w-3 text-slate-400" />
                              Ngày {formatShortDate(report.reportDate)}
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700 ring-1 ring-emerald-200/70">
                              <Clock className="h-3 w-3" />
                              Nộp lúc {formatDateTimeFull(report.updatedAt)}
                            </span>
                          </div>
                        </div>

                        <div className="space-y-4 p-5">
                          <div>
                            <div className="mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-slate-700">
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                              Công việc đã thực hiện
                            </div>
                            <div className="whitespace-pre-wrap rounded-xl border border-slate-100 bg-slate-50/80 px-4 py-3 text-[13.5px] leading-relaxed text-slate-800">
                              {report.completedWork}
                            </div>
                          </div>

                          {(report.nextPlan.trim() || report.blockers.trim()) && (
                            <div className="grid gap-3 md:grid-cols-2">
                              {report.nextPlan.trim() && (
                                <div>
                                  <div className="mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-slate-700">
                                    <Target className="h-3.5 w-3.5 text-indigo-600" />
                                    Kế hoạch tiếp theo
                                  </div>
                                  <div className="whitespace-pre-wrap rounded-xl border border-indigo-100 bg-indigo-50/40 px-3.5 py-2.5 text-[13px] leading-relaxed text-slate-700">
                                    {report.nextPlan}
                                  </div>
                                </div>
                              )}
                              {report.blockers.trim() && (
                                <div>
                                  <div className="mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-rose-600">
                                    <AlertTriangle className="h-3.5 w-3.5" />
                                    Khó khăn / Vướng mắc
                                  </div>
                                  <div className="whitespace-pre-wrap rounded-xl border border-rose-100 bg-rose-50/60 px-3.5 py-2.5 text-[13px] leading-relaxed text-rose-900">
                                    {report.blockers}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                          {report.attachments.length > 0 && (
                            <div className="border-t border-slate-100 pt-3.5">
                              <div className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold text-slate-600">
                                <Paperclip className="h-3.5 w-3.5 text-slate-400" />
                                Ảnh &amp; tệp đính kèm ({report.attachments.length})
                              </div>

                              {imgs.length > 0 && (
                                <div className="mb-3 grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-5">
                                  {imgs.map((img) => (
                                    <div
                                      key={img.id}
                                      className="aspect-square w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
                                    >
                                      <ChatImagePreview
                                        url={img.url}
                                        alt={img.fileName}
                                        compact
                                        onOpenLightbox={(src) => setLightbox({ src, item: img })}
                                      />
                                    </div>
                                  ))}
                                </div>
                              )}

                              {files.length > 0 && (
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3">
                                  {files.map((f) => (
                                    <button
                                      key={f.id}
                                      type="button"
                                      title={f.fileName}
                                      onClick={() => void handleOpenFile(f)}
                                      className="group flex w-full items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-left transition hover:border-indigo-300 hover:bg-indigo-50/60"
                                    >
                                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-indigo-600 ring-1 ring-slate-200/80 group-hover:ring-indigo-200">
                                        <FileText className="h-4 w-4" />
                                      </div>
                                      <div className="min-w-0 flex-1">
                                        <div className="truncate text-[12.5px] font-medium text-slate-800 group-hover:text-indigo-700">
                                          {f.fileName}
                                        </div>
                                        <div className="mt-0.5 text-[11px] text-slate-400">
                                          {getFileExtensionLabel(f.fileName)}
                                          {f.fileSize > 0 ? ` · ${formatFileSize(f.fileSize)}` : ''}
                                        </div>
                                      </div>
                                      <Download className="h-3.5 w-3.5 shrink-0 text-slate-400 group-hover:text-indigo-600" />
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )
            ) : (
              /* Staff / My Report Composer */
              <form
                onSubmit={handleSave}
                onPaste={handlePaste}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (e.dataTransfer.types.includes('Files')) setDragOver(true);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setDragOver(false);
                  }
                }}
                onDrop={handleDropFiles}
                className={`relative overflow-hidden rounded-2xl border bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition ${
                  dragOver ? 'border-indigo-500 ring-2 ring-indigo-200' : 'border-slate-200'
                }`}
              >
                {dragOver && (
                  <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center bg-indigo-50/90 backdrop-blur-[1px]">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-md">
                      <Upload className="h-6 w-6" />
                    </div>
                    <p className="mt-3 text-[15px] font-semibold text-indigo-900">
                      Thả ảnh hoặc tệp vào đây để đính kèm báo cáo
                    </p>
                  </div>
                )}
                {/* Report Metadata Strip: Who + Date + Timestamp */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/80 px-5 py-3.5">
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[12px] font-semibold text-white">
                      {getInitials(user?.fullName ?? 'U')}
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5 text-[13.5px] font-semibold text-slate-900">
                        <UserIcon className="h-3.5 w-3.5 text-slate-400" />
                        {user?.fullName}
                      </div>
                      <div className="text-[11.5px] text-slate-500">{user?.email}</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
                    <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 font-medium text-slate-600 ring-1 ring-slate-200">
                      <Calendar className="h-3 w-3 text-indigo-500" />
                      Ngày {formatShortDate(selectedDate)}
                    </span>
                    {existingForSelectedDate ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700 ring-1 ring-emerald-200/80">
                        <CheckCircle2 className="h-3 w-3" />
                        Đã gửi lúc {formatDateTimeFull(existingForSelectedDate.updatedAt)}
                      </span>
                    ) : isPastDate ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-600 ring-1 ring-slate-200">
                        <Clock className="h-3 w-3" />
                        Đã qua ngày (đã khóa)
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 font-medium text-amber-700 ring-1 ring-amber-200/70">
                        <Clock className="h-3 w-3" />
                        Chưa gửi hôm nay
                      </span>
                    )}
                  </div>
                </div>

                {/* Body */}
                <div className="space-y-5 p-5">
                  <div>
                    <label className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-slate-800">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      Công việc đã thực hiện <span className="text-rose-500">*</span>
                    </label>
                    <textarea
                      required
                      rows={5}
                      disabled={isPastDate}
                      value={completedWork}
                      onChange={(e) => {
                        dirtyRef.current = true;
                        setCompletedWork(e.target.value);
                      }}
                      placeholder={
                        isPastDate
                          ? 'Không có báo cáo cho ngày này.'
                          : 'Ghi rõ các đầu việc bạn đã làm hôm nay (kết quả, tiến độ, hạng mục hoàn thành)...'
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-3 text-[13.5px] leading-relaxed text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-100 disabled:cursor-not-allowed disabled:bg-slate-100/80 disabled:text-slate-600"
                    />
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    <div>
                      <label className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-slate-800">
                        <Target className="h-4 w-4 text-indigo-600" />
                        Kế hoạch tiếp theo
                      </label>
                      <textarea
                        rows={3}
                        disabled={isPastDate}
                        value={nextPlan}
                        onChange={(e) => {
                          dirtyRef.current = true;
                          setNextPlan(e.target.value);
                        }}
                        placeholder={isPastDate ? 'Không có dữ liệu.' : 'Dự kiến công việc ngày mai...'}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-[13px] leading-relaxed text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-100 disabled:cursor-not-allowed disabled:bg-slate-100/80 disabled:text-slate-600"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-slate-800">
                        <AlertTriangle className="h-4 w-4 text-amber-500" />
                        Khó khăn / Đề xuất hỗ trợ
                      </label>
                      <textarea
                        rows={3}
                        disabled={isPastDate}
                        value={blockers}
                        onChange={(e) => {
                          dirtyRef.current = true;
                          setBlockers(e.target.value);
                        }}
                        placeholder={isPastDate ? 'Không có dữ liệu.' : 'Để trống nếu không có vướng mắc...'}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-[13px] leading-relaxed text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-100 disabled:cursor-not-allowed disabled:bg-slate-100/80 disabled:text-slate-600"
                      />
                    </div>
                  </div>

                  {/* Attachments Dropzone + Previews */}
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <label className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-800">
                        <Paperclip className="h-4 w-4 text-slate-500" />
                        Đính kèm ảnh / tệp minh chứng
                        <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 tabular-nums">
                          {attachments.length}/{MAX_ATTACHMENTS}
                        </span>
                      </label>
                      {!isPastDate && (
                        <button
                          type="button"
                          disabled={attachments.length >= MAX_ATTACHMENTS}
                          onClick={() => fileInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[12px] font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-50"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          {uploading && uploadProgress
                            ? `Đang tải (${uploadProgress.done}/${uploadProgress.total})...`
                            : 'Chọn ảnh / file'}
                        </button>
                      )}
                    </div>

                    {uploadError && (
                      <div className="mb-2.5 flex items-start justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-700">
                        <div className="flex items-start gap-1.5">
                          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                          <span>{uploadError}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setUploadError(null)}
                          className="shrink-0 rounded p-0.5 text-rose-400 hover:bg-rose-100 hover:text-rose-700"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}

                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        const files = Array.from(e.target.files ?? []);
                        if (files.length > 0) uploadFiles(files);
                        e.target.value = '';
                      }}
                    />

                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (!isPastDate) setDragOver(true);
                      }}
                      onDragLeave={() => setDragOver(false)}
                      onDrop={handleDropFiles}
                      onClick={() => {
                        if (!isPastDate && attachments.length === 0) fileInputRef.current?.click();
                      }}
                      className={`rounded-xl border-2 border-dashed p-4 transition ${
                        dragOver
                          ? 'border-indigo-500 bg-indigo-50/70'
                          : isPastDate
                            ? 'border-slate-200 bg-slate-50/60'
                            : 'border-slate-200 bg-slate-50/40 hover:border-slate-300'
                      } ${!isPastDate && attachments.length === 0 ? 'cursor-pointer' : ''}`}
                    >
                      {attachments.length === 0 ? (
                        isPastDate ? (
                          <div className="py-3 text-center text-[12.5px] text-slate-400">
                            Không có tệp đính kèm.
                          </div>
                        ) : (
                          <div className="flex flex-col items-center justify-center py-3 text-center">
                            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-slate-400 shadow-sm ring-1 ring-slate-200">
                              <ImageIcon className="h-[18px] w-[18px]" />
                            </div>
                            <p className="mt-2 text-[13px] font-medium text-slate-600">
                              Kéo thả ảnh/file vào đây, bấm chọn hoặc dán ảnh chụp màn hình (Ctrl/⌘+V)
                            </p>
                            <p className="mt-0.5 text-[11.5px] text-slate-400">
                              Tối đa {MAX_ATTACHMENTS} tệp · PNG, JPG, HEIC, PDF, Word, Excel, ZIP/RAR, MP4 (20MB/tệp)
                            </p>
                          </div>
                        )
                      ) : (
                        <div className="space-y-3">
                          {(imageAttachments.length > 0 || attachments.length < MAX_ATTACHMENTS) && (
                            <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-5">
                              {imageAttachments.map((img) => (
                                <div
                                  key={img.id}
                                  className="group relative aspect-square w-full overflow-hidden rounded-xl border border-slate-200 bg-white"
                                >
                                  <ChatImagePreview
                                    url={img.url}
                                    alt={img.fileName}
                                    compact
                                    onOpenLightbox={(src) => setLightbox({ src, item: img })}
                                  />
                                  {!isPastDate && (
                                    <button
                                      type="button"
                                      title="Xóa ảnh"
                                      onClick={() => handleRemoveAttachment(img.id)}
                                      className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-slate-900/75 text-white opacity-90 transition hover:bg-rose-600"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                              ))}

                              {!isPastDate && attachments.length < MAX_ATTACHMENTS && (
                                <button
                                  type="button"
                                  onClick={() => fileInputRef.current?.click()}
                                  className="flex aspect-square w-full flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-300 bg-white/80 text-slate-500 transition hover:border-indigo-400 hover:bg-indigo-50/60 hover:text-indigo-600"
                                >
                                  <Plus className="h-5 w-5" />
                                  <span className="text-[11.5px] font-medium">Thêm tệp</span>
                                </button>
                              )}
                            </div>
                          )}

                          {fileAttachments.length > 0 && (
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3">
                              {fileAttachments.map((f) => (
                                <div
                                  key={f.id}
                                  className="flex w-full items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-slate-700"
                                >
                                  <button
                                    type="button"
                                    title={f.fileName}
                                    onClick={() => void handleOpenFile(f)}
                                    className="group flex min-w-0 flex-1 items-center gap-2.5 text-left"
                                  >
                                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                                      <FileText className="h-4 w-4" />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                      <div className="truncate text-[12.5px] font-medium text-slate-800 group-hover:text-indigo-700">
                                        {f.fileName}
                                      </div>
                                      <div className="mt-0.5 text-[11px] text-slate-400">
                                        {getFileExtensionLabel(f.fileName)}
                                        {f.fileSize > 0 ? ` · ${formatFileSize(f.fileSize)}` : ''}
                                      </div>
                                    </div>
                                  </button>
                                  {!isPastDate && (
                                    <button
                                      type="button"
                                      title="Xóa tệp"
                                      onClick={() => handleRemoveAttachment(f.id)}
                                      className="shrink-0 rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Footer Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/60 px-5 py-3.5">
                  <div className="flex items-center gap-2 text-[12px]">
                    {isPastDate ? (
                      <span className="inline-flex items-center gap-1.5 text-slate-500">
                        <Clock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        Đã qua ngày — báo cáo đã khóa, chỉ có thể xem lại.
                      </span>
                    ) : saveMessage ? (
                      <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        {saveMessage}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-slate-500">
                        <Bell className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                        Khi gửi sẽ tự động lưu ngày giờ và gửi thông báo tới Admin / Boss.
                      </span>
                    )}
                  </div>

                  {!isPastDate && (
                    <button
                      type="submit"
                      disabled={saving || uploading || !completedWork.trim()}
                      className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-[13.5px] font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50"
                    >
                      <Send className="h-4 w-4" />
                      {saving
                        ? 'Đang gửi...'
                        : existingForSelectedDate
                          ? 'Cập nhật báo cáo'
                          : 'Gửi báo cáo'}
                    </button>
                  )}
                </div>
              </form>
            )}
          </div>
        </div>
      </div>

      {lightbox && (
        <ImageLightboxModal
          src={lightbox.src}
          title={lightbox.item.fileName}
          savedLocalPath={null}
          onOpenExternal={() => void handleOpenFile(lightbox.item)}
          onRevealFolder={null}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
}
