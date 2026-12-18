import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  Save,
  Sparkles,
  Users,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuthStore } from '../stores/auth.store';
import { useWorkspaceStore } from '../stores/workspace.store';
import { isBoss } from '../lib/permissions';
import { getInitials } from '../lib/workspace';
import type { DailyReport, DailyReportDraft, DailyReportListResponse } from '../types/domain';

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

function formatUpdatedTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

export function DailyReportsPage() {
  const { user } = useAuthStore();
  const { myTasks, dailyReportRefreshTick } = useWorkspaceStore();
  const bossUser = isBoss(user);

  const today = getTodayDateString();
  const [activeTab, setActiveTab] = useState<'team' | 'mine'>(bossUser ? 'team' : 'mine');
  const [selectedDate, setSelectedDate] = useState(today);
  const [staffFilter, setStaffFilter] = useState<string>('all');

  const [listData, setListData] = useState<DailyReportListResponse | null>(null);
  const [draftData, setDraftData] = useState<DailyReportDraft | null>(null);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const [completedWork, setCompletedWork] = useState('');
  const [nextPlan, setNextPlan] = useState('');
  const [blockers, setBlockers] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const [reportsRes, draftRes] = await Promise.all([
        api.listDailyReports({ date: selectedDate }),
        api.getDailyReportDraft(selectedDate),
      ]);
      setListData(reportsRes);
      setDraftData(draftRes);

      if (draftRes.existingReport) {
        setCompletedWork(draftRes.existingReport.completedWork);
        setNextPlan(draftRes.existingReport.nextPlan);
        setBlockers(draftRes.existingReport.blockers);
      } else {
        setCompletedWork('');
        setNextPlan('');
        setBlockers('');
      }
    } catch (err) {
      setApiError(
        err instanceof Error
          ? err.message
          : 'Không tải được dữ liệu báo cáo ngày. Hãy chắc chắn backend đã cập nhật bản mới nhất.',
      );
    } finally {
      setLoading(false);
    }
  }, [selectedDate]);

  useEffect(() => {
    void loadData();
  }, [loadData, dailyReportRefreshTick]);

  const handleAutoFill = () => {
    setSaveMessage(null);
    if (draftData && (draftData.suggestedCompletedWork || draftData.suggestedNextPlan)) {
      if (draftData.suggestedCompletedWork) {
        setCompletedWork(draftData.suggestedCompletedWork);
      }
      if (draftData.suggestedNextPlan) {
        setNextPlan(draftData.suggestedNextPlan);
      }
      return;
    }

    // Fallback from local store tasks if backend draft is empty/unavailable
    const completedLines = myTasks
      .filter((t) => t.status === 'done' || t.status === 'review' || t.progressPercent > 0)
      .slice(0, 10)
      .map((t) => {
        const prefix = t.projectCode ? `[${t.projectCode}] ` : '';
        const statusText =
          t.status === 'done'
            ? 'Hoàn thành 100%'
            : t.status === 'review'
              ? `Chờ review (${t.progressPercent}%)`
              : `Đang làm (${t.progressPercent}%)`;
        return `- ${prefix}${t.title} — ${statusText}`;
      });

    const nextLines = myTasks
      .filter((t) => t.status === 'todo' || t.status === 'in_progress')
      .slice(0, 8)
      .map((t) => {
        const prefix = t.projectCode ? `[${t.projectCode}] ` : '';
        return `- ${prefix}${t.title} (${t.progressPercent}%)`;
      });

    if (completedLines.length > 0) setCompletedWork(completedLines.join('\n'));
    if (nextLines.length > 0) setNextPlan(nextLines.join('\n'));
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!completedWork.trim()) return;
    setSaving(true);
    setSaveMessage(null);
    setApiError(null);
    try {
      await api.upsertDailyReport({
        reportDate: selectedDate,
        completedWork: completedWork.trim(),
        nextPlan: nextPlan.trim(),
        blockers: blockers.trim(),
      });
      setSaveMessage('Đã lưu báo cáo ngày thành công.');
      await loadData();
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Không thể lưu báo cáo');
    } finally {
      setSaving(false);
    }
  };

  const teamReports = useMemo(() => {
    const rows = listData?.reports ?? [];
    if (staffFilter === 'all') return rows;
    return rows.filter((r) => r.userId === staffFilter);
  }, [listData, staffFilter]);

  const myHistory: DailyReport[] = listData?.myHistory ?? [];
  const existingForSelectedDate = draftData?.existingReport ?? null;

  return (
    <div className="flex h-full flex-col overflow-hidden bg-slate-50">
      <header className="shrink-0 border-b border-slate-200 bg-white px-6 py-4">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <ClipboardList className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-[18px] font-semibold text-slate-900">Báo cáo công việc hằng ngày</h1>
              <p className="text-[12.5px] text-slate-500 capitalize">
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
              <div className="relative flex items-center px-1.5">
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

            {selectedDate !== today && (
              <button
                type="button"
                onClick={() => {
                  setSaveMessage(null);
                  setSelectedDate(today);
                }}
                className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[12.5px] font-medium text-indigo-700 hover:bg-indigo-100"
              >
                Hôm nay
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-6 py-5">
        <div className="mx-auto max-w-6xl">
          {apiError && (
            <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <div className="font-semibold">Chưa kết nối được API báo cáo ngày</div>
                <div className="mt-0.5 text-amber-700">{apiError}</div>
              </div>
            </div>
          )}

          {activeTab === 'team' && bossUser ? (
            <div className="space-y-4">
              {listData?.stats && (
                <div className="grid gap-3 md:grid-cols-3">
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="text-[12px] font-medium text-slate-500">Đã nộp báo cáo</div>
                    <div className="mt-1 flex items-baseline gap-1.5">
                      <span className="text-[24px] font-bold text-emerald-600 tabular-nums">
                        {listData.stats.submittedStaffCount}
                      </span>
                      <span className="text-[13px] text-slate-400">
                        / {listData.stats.totalStaff} nhân viên
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-4 md:col-span-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-medium text-slate-500">
                        Chưa nộp báo cáo ({listData.stats.missingStaff.length})
                      </span>
                      {listData.stats.missingStaff.length === 0 && (
                        <span className="inline-flex items-center gap-1 text-[12px] font-medium text-emerald-600">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Đầy đủ 100%
                        </span>
                      )}
                    </div>
                    {listData.stats.missingStaff.length > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {listData.stats.missingStaff.map((staff) => (
                          <span
                            key={staff.id}
                            className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[12px] font-medium text-amber-800"
                          >
                            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                            {staff.fullName}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-1.5 text-[13px] text-slate-400">
                        Tất cả nhân sự đang hoạt động đã gửi báo cáo cho ngày này.
                      </p>
                    )}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[14px] font-semibold text-slate-800">
                  Danh sách báo cáo ({teamReports.length})
                </h2>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setStaffFilter('all')}
                    className={`rounded-lg px-2.5 py-1 text-[12px] font-medium transition ${
                      staffFilter === 'all'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    Tất cả
                  </button>
                  {(listData?.reports ?? []).map((r) => (
                    <button
                      key={r.userId}
                      type="button"
                      onClick={() => setStaffFilter(r.userId)}
                      className={`rounded-lg px-2.5 py-1 text-[12px] font-medium transition ${
                        staffFilter === r.userId
                          ? 'bg-indigo-600 text-white'
                          : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {r.user.fullName}
                    </button>
                  ))}
                </div>
              </div>

              {loading && !listData ? (
                <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-[13px] text-slate-400">
                  Đang tải báo cáo...
                </div>
              ) : teamReports.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-white py-14 text-center">
                  <ClipboardList className="mx-auto h-9 w-9 text-slate-300" />
                  <p className="mt-2.5 text-[15px] font-semibold text-slate-700">
                    Chưa có báo cáo nào cho ngày {selectedDate}
                  </p>
                  <p className="mt-1 text-[13px] text-slate-400">
                    Nhân sự sẽ được nhắc tự động lúc 17:00 hằng ngày.
                  </p>
                </div>
              ) : (
                <div className="grid gap-4 lg:grid-cols-2">
                  {teamReports.map((report) => (
                    <article
                      key={report.id}
                      className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[12px] font-semibold text-indigo-700">
                            {getInitials(report.user.fullName)}
                          </div>
                          <div className="min-w-0">
                            <div className="truncate text-[14px] font-semibold text-slate-900">
                              {report.user.fullName}
                            </div>
                            <div className="text-[11.5px] text-slate-400">{report.user.email}</div>
                          </div>
                        </div>
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700">
                          <Clock className="h-3 w-3" />
                          {formatUpdatedTime(report.updatedAt)}
                        </span>
                      </div>

                      <div className="mt-3 space-y-3 text-[13px]">
                        <div>
                          <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            Đã làm hôm nay
                          </div>
                          <div className="whitespace-pre-wrap rounded-lg bg-slate-50 px-3 py-2 leading-relaxed text-slate-800">
                            {report.completedWork}
                          </div>
                        </div>

                        {report.nextPlan.trim() && (
                          <div>
                            <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                              Kế hoạch ngày mai
                            </div>
                            <div className="whitespace-pre-wrap rounded-lg bg-indigo-50/50 px-3 py-2 leading-relaxed text-slate-700">
                              {report.nextPlan}
                            </div>
                          </div>
                        )}

                        {report.blockers.trim() && (
                          <div>
                            <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-rose-500">
                              Vướng mắc / Cần hỗ trợ
                            </div>
                            <div className="whitespace-pre-wrap rounded-lg border border-rose-100 bg-rose-50/70 px-3 py-2 leading-relaxed text-rose-900">
                              {report.blockers}
                            </div>
                          </div>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="grid gap-5 lg:grid-cols-3">
              {/* Editor form */}
              <form
                onSubmit={handleSave}
                className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] lg:col-span-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-[15px] font-semibold text-slate-900">
                        {existingForSelectedDate ? 'Chỉnh sửa báo cáo' : 'Viết báo cáo ngày'}
                      </h2>
                      {existingForSelectedDate && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" />
                          Đã nộp lúc {formatUpdatedTime(existingForSelectedDate.updatedAt)}
                        </span>
                      )}
                    </div>
                    {draftData && (
                      <p className="mt-0.5 text-[12px] text-slate-500">
                        Hôm nay cập nhật {draftData.summary.updatedTodayCount} task (
                        {draftData.summary.doneTodayCount} hoàn thành) · {draftData.summary.openCount}{' '}
                        task đang mở.
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleAutoFill}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-[12.5px] font-medium text-indigo-700 transition hover:bg-indigo-100"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Tự tổng hợp từ task
                  </button>
                </div>

                <div>
                  <label className="mb-1.5 block text-[13px] font-semibold text-slate-700">
                    1. Công việc đã làm hôm nay <span className="text-rose-500">*</span>
                  </label>
                  <textarea
                    required
                    rows={5}
                    value={completedWork}
                    onChange={(e) => setCompletedWork(e.target.value)}
                    placeholder="- Hoàn thiện tính năng...&#10;- Kiểm thử và bàn giao..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-[13.5px] leading-relaxed text-slate-900 outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-[13px] font-semibold text-slate-700">
                    2. Kế hoạch ngày mai
                  </label>
                  <textarea
                    rows={3}
                    value={nextPlan}
                    onChange={(e) => setNextPlan(e.target.value)}
                    placeholder="- Tiếp tục triển khai...&#10;- Phối hợp review..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-[13.5px] leading-relaxed text-slate-900 outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-[13px] font-semibold text-slate-700">
                    3. Khó khăn / Vướng mắc cần hỗ trợ
                  </label>
                  <textarea
                    rows={2}
                    value={blockers}
                    onChange={(e) => setBlockers(e.target.value)}
                    placeholder="Để trống nếu không có vướng mắc..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-[13.5px] leading-relaxed text-slate-900 outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div>
                    {saveMessage && (
                      <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-emerald-700">
                        <CheckCircle2 className="h-4 w-4" />
                        {saveMessage}
                      </span>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={saving || !completedWork.trim()}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-[13.5px] font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <Save className="h-4 w-4" />
                    {saving
                      ? 'Đang lưu...'
                      : existingForSelectedDate
                        ? 'Cập nhật báo cáo'
                        : 'Gửi báo cáo ngày'}
                  </button>
                </div>
              </form>

              {/* My report history */}
              <aside className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                <h3 className="border-b border-slate-100 pb-3 text-[14px] font-semibold text-slate-900">
                  Lịch sử báo cáo của tôi ({myHistory.length})
                </h3>
                <div className="mt-2.5 flex-1 space-y-1.5 overflow-y-auto max-h-[520px]">
                  {myHistory.length === 0 ? (
                    <div className="py-8 text-center text-[13px] text-slate-400">
                      Bạn chưa có báo cáo nào.
                    </div>
                  ) : (
                    myHistory.map((item) => {
                      const active = item.reportDate === selectedDate;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setSaveMessage(null);
                            setSelectedDate(item.reportDate);
                          }}
                          className={`w-full rounded-xl border px-3 py-2.5 text-left transition ${
                            active
                              ? 'border-indigo-300 bg-indigo-50/70'
                              : 'border-slate-100 bg-slate-50/60 hover:border-slate-200 hover:bg-slate-100/70'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[13px] font-semibold text-slate-800">
                              {item.reportDate}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {formatUpdatedTime(item.updatedAt)}
                            </span>
                          </div>
                          <p className="mt-1 line-clamp-2 text-[12px] text-slate-600">
                            {item.completedWork}
                          </p>
                        </button>
                      );
                    })
                  )}
                </div>
              </aside>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
