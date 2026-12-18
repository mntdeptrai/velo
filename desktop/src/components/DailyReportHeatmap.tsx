import { useMemo } from 'react';

interface DailyReportHeatmapProps {
  todayDate: string;
  submittedDates: string[];
}

const MONTH_LABELS = [
  'Th1',
  'Th2',
  'Th3',
  'Th4',
  'Th5',
  'Th6',
  'Th7',
  'Th8',
  'Th9',
  'Th10',
  'Th11',
  'Th12',
];

const WEEKDAY_FULL = [
  'Chủ nhật',
  'Thứ Hai',
  'Thứ Ba',
  'Thứ Tư',
  'Thứ Năm',
  'Thứ Sáu',
  'Thứ Bảy',
];

function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
}

function toDateKey(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatTooltip(dt: Date, submitted: boolean): string {
  const dayName = WEEKDAY_FULL[dt.getUTCDay()] ?? '';
  const d = String(dt.getUTCDate()).padStart(2, '0');
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const y = dt.getUTCFullYear();
  return `${dayName}, ${d}/${m}/${y} — ${submitted ? 'Đã báo cáo' : 'Chưa báo cáo'}`;
}

export function DailyReportHeatmap({ todayDate, submittedDates }: DailyReportHeatmapProps) {
  const submittedSet = useMemo(() => new Set(submittedDates), [submittedDates]);

  const { weeks, monthHeaders, totalInRange } = useMemo(() => {
    const today = parseDateKey(todayDate);
    const endOfWeek = new Date(today.getTime());
    const daysToSaturday = 6 - today.getUTCDay();
    endOfWeek.setUTCDate(endOfWeek.getUTCDate() + daysToSaturday);

    const totalWeeks = 53;
    const startDate = new Date(endOfWeek.getTime());
    startDate.setUTCDate(startDate.getUTCDate() - (totalWeeks * 7 - 1));

    const cols: {
      dateKey: string;
      dt: Date;
      isFuture: boolean;
      isToday: boolean;
      submitted: boolean;
    }[][] = [];

    const headers: { colIndex: number; label: string }[] = [];
    let lastMonth = -1;
    let count = 0;

    const cursor = new Date(startDate.getTime());
    for (let w = 0; w < totalWeeks; w += 1) {
      const col: (typeof cols)[number] = [];
      let firstMonthInCol: number | null = null;
      for (let d = 0; d < 7; d += 1) {
        const dt = new Date(cursor.getTime());
        const key = toDateKey(dt);
        const isFuture = key > todayDate;
        const submitted = !isFuture && submittedSet.has(key);
        if (submitted) count += 1;
        if (!isFuture && firstMonthInCol === null) {
          firstMonthInCol = dt.getUTCMonth();
        }
        col.push({
          dateKey: key,
          dt,
          isFuture,
          isToday: key === todayDate,
          submitted,
        });
        cursor.setUTCDate(cursor.getUTCDate() + 1);
      }

      if (firstMonthInCol !== null && firstMonthInCol !== lastMonth) {
        const prevHeader = headers[headers.length - 1];
        if (!prevHeader || w - prevHeader.colIndex >= 3) {
          headers.push({ colIndex: w, label: MONTH_LABELS[firstMonthInCol] });
        }
        lastMonth = firstMonthInCol;
      }

      cols.push(col);
    }

    return { weeks: cols, monthHeaders: headers, totalInRange: count };
  }, [todayDate, submittedSet]);

  return (
    <div className="w-full">
      <div className="overflow-x-auto pb-1">
        <div className="inline-block min-w-full">
          <div className="mb-1.5 flex pl-8">
            <div className="relative h-4" style={{ width: `${weeks.length * 15}px` }}>
              {monthHeaders.map((mh) => (
                <span
                  key={`${mh.colIndex}-${mh.label}`}
                  style={{ left: `${mh.colIndex * 15}px` }}
                  className="absolute top-0 text-[11px] font-medium text-slate-500"
                >
                  {mh.label}
                </span>
              ))}
            </div>
          </div>

          <div className="flex items-start gap-1.5">
            <div className="flex w-6 shrink-0 flex-col gap-[3px] pt-[1px] text-[10px] font-medium text-slate-400">
              <span className="h-[12px]" />
              <span className="flex h-[12px] items-center">T2</span>
              <span className="h-[12px]" />
              <span className="flex h-[12px] items-center">T4</span>
              <span className="h-[12px]" />
              <span className="flex h-[12px] items-center">T6</span>
              <span className="h-[12px]" />
            </div>

            <div className="flex gap-[3px]">
              {weeks.map((week, colIdx) => (
                <div key={colIdx} className="flex flex-col gap-[3px]">
                  {week.map((cell) => {
                    if (cell.isFuture) {
                      return <div key={cell.dateKey} className="h-[12px] w-[12px]" />;
                    }
                    return (
                      <div
                        key={cell.dateKey}
                        title={formatTooltip(cell.dt, cell.submitted)}
                        className={`h-[12px] w-[12px] rounded-[3px] transition ${
                          cell.submitted
                            ? 'bg-emerald-500 hover:bg-emerald-600'
                            : 'bg-slate-200/85 hover:bg-slate-300'
                        } ${cell.isToday ? 'ring-1 ring-indigo-600 ring-offset-1' : ''}`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <span className="tabular-nums">
          Tổng <strong className="font-semibold text-slate-700">{totalInRange}</strong> ngày đã báo
          cáo trong 12 tháng qua
        </span>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-[11px] w-[11px] rounded-[3px] bg-slate-200/85" />
            Chưa báo cáo
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-[11px] w-[11px] rounded-[3px] bg-emerald-500" />
            Đã báo cáo
          </span>
        </div>
      </div>
    </div>
  );
}
