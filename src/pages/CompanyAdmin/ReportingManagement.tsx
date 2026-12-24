import { useState, useEffect, useCallback } from "react";
import StorageService from "../../services/storage.service";
import { isReadOnlyRole } from "../../components/common/permissions";
import { jobCardService } from "../../services/Job card/jobCardService";
import type {
  JobCard,
  JobCardAuditLog,
} from "../../services/Job card/jobCardService";

// ============================================================
// TYPES
// ============================================================

type Role = "supervisor" | "operator" | "engineer" | "admin" | "artisan" | "unknown";
type Page = "reports" | "history";
type ToastType = "success" | "error" | "warning" | "info";

type ReportStatus = "pending" | "reviewed" | "approved" | "rejected";
type Priority = "low" | "medium" | "high" | "critical" | "unknown";

interface Report {
  id: string;
  title: string;
  type: "daily" | "weekly" | "incident" | "maintenance";
  status: ReportStatus;
  priority: Priority;
  submittedBy: string;
  role: Role;
  date: string;
  shift?: "morning" | "evening" | "night";
  description: string;
  tags: string[];
}

interface HistoryEntry {
  id: string;
  reportId: string;
  reportTitle: string;
  action: "submitted" | "reviewed" | "approved" | "rejected" | "updated";
  performedBy: string;
  performedByRole: Role;
  fromStatus?: ReportStatus;
  toStatus?: ReportStatus;
  timestamp: string;
  date: string;
  note?: string;
}

interface ToastItem {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
}

// ============================================================
// CONFIG
// ============================================================

const STATUS_CFG = {
  pending: {
    label: "Pending",
    bg: "bg-amber-50",
    text: "text-amber-700",
    dot: "bg-amber-400",
    border: "border-amber-200",
  },
  reviewed: {
    label: "Reviewed",
    bg: "bg-blue-50",
    text: "text-blue-700",
    dot: "bg-blue-400",
    border: "border-blue-200",
  },
  approved: {
    label: "Approved",
    bg: "bg-emerald-50",
    text: "text-emerald-700",
    dot: "bg-emerald-400",
    border: "border-emerald-200",
  },
  rejected: {
    label: "Rejected",
    bg: "bg-red-50",
    text: "text-red-700",
    dot: "bg-red-400",
    border: "border-red-200",
  },
};

const PRIORITY_CFG: Record<
  Priority,
  { label: string; bg: string; text: string }
> = {
  low: { label: "Low", bg: "bg-slate-100", text: "text-slate-600" },
  medium: { label: "Medium", bg: "bg-blue-100", text: "text-blue-700" },
  high: { label: "High", bg: "bg-orange-100", text: "text-orange-700" },
  critical: { label: "Critical", bg: "bg-red-100", text: "text-red-700" },
  unknown: { label: "Unknown", bg: "bg-slate-100", text: "text-slate-600" },
};

const ROLE_CFG: Record<Role, { label: string; color: string; bg: string }> = {
  supervisor: {
    label: "Supervisor",
    color: "text-blue-800",
    bg: "bg-blue-100",
  },
  operator: {
    label: "Operator",
    color: "text-indigo-700",
    bg: "bg-indigo-100",
  },
  engineer: {
    label: "Engineer",
    color: "text-sky-700",
    bg: "bg-sky-100",
  },
  admin: {
    label: "Admin",
    color: "text-emerald-700",
    bg: "bg-emerald-100",
  },
  artisan: {
    label: "Artisan",
    color: "text-violet-700",
    bg: "bg-violet-100"
  },
  unknown: {
    label: "Unknown",
    color: "text-slate-700",
    bg: "bg-slate-100",
  },
};

const ACTION_CFG: Record<
  HistoryEntry["action"],
  {
    label: string;
    icon: string;
    bg: string;
    text: string;
    dot: string;
    border: string;
  }
> = {
  submitted: {
    label: "Submitted",
    icon: "📤",
    bg: "bg-slate-50",
    text: "text-slate-600",
    dot: "bg-slate-400",
    border: "border-slate-200",
  },
  reviewed: {
    label: "Reviewed",
    icon: "🔍",
    bg: "bg-blue-50",
    text: "text-blue-700",
    dot: "bg-blue-500",
    border: "border-blue-200",
  },
  approved: {
    label: "Approved",
    icon: "✅",
    bg: "bg-emerald-50",
    text: "text-emerald-700",
    dot: "bg-emerald-500",
    border: "border-emerald-200",
  },
  rejected: {
    label: "Rejected",
    icon: "❌",
    bg: "bg-red-50",
    text: "text-red-700",
    dot: "bg-red-500",
    border: "border-red-200",
  },
  updated: {
    label: "Updated",
    icon: "✏️",
    bg: "bg-purple-50",
    text: "text-purple-700",
    dot: "bg-purple-500",
    border: "border-purple-200",
  },
};

const TYPE_ICONS: Record<string, string> = {
  daily: "📋",
  weekly: "📊",
  incident: "⚠️",
  maintenance: "🔧",
};

const TOAST_CFG: Record<
  ToastType,
  { icon: string; bar: string; bg: string; title: string; border: string }
> = {
  success: {
    icon: "✅",
    bar: "bg-emerald-500",
    bg: "bg-white",
    title: "text-emerald-700",
    border: "border-emerald-200",
  },
  error: {
    icon: "❌",
    bar: "bg-red-500",
    bg: "bg-white",
    title: "text-red-700",
    border: "border-red-200",
  },
  warning: {
    icon: "⚠️",
    bar: "bg-amber-400",
    bg: "bg-white",
    title: "text-amber-700",
    border: "border-amber-200",
  },
  info: {
    icon: "ℹ️",
    bar: "bg-blue-500",
    bg: "bg-white",
    title: "text-blue-700",
    border: "border-blue-200",
  },
};

const roleCanApprove = (role: Role) =>
  role === "supervisor" || role === "admin";

// ============================================================
// HELPERS
// ============================================================

const normalizeRole = (role?: string | null): Role => {
  const value = role?.toLowerCase().trim().replace(/[\s-]+/g, "_");
  if (value?.includes("supervisor")) return "supervisor";
  if (value?.includes("operator")) return "operator";
  if (value?.includes("engineer")) return "engineer";
  if (value?.includes("artisan")) return "artisan";
  if (value?.includes("admin")) return "admin";

  return "unknown";
};

const mapJobCardStatus = (
  value?: string | null,
): ReportStatus | undefined => {
  const status = value?.toUpperCase().trim();

  switch (status) {
    case "WAITING_FOR_APPROVAL":
      return "pending";

    case "APPROVED":
    case "CLOSED":
      return "approved";

    case "REVIEWED":
      return "reviewed";

    case "REJECTED":
      return "rejected";

    default:
      return undefined;
  }
};

const mapPriority = (value?: string | null): Priority => {
  const priority = value?.toLowerCase().trim();

  if (
    priority === "low" ||
    priority === "medium" ||
    priority === "high" ||
    priority === "critical"
  ) {
    return priority;
  }

  return "unknown";
};

const formatDate = (value?: string | Date | null): string => {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const formatTime = (value?: string | Date | null): string => {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
  });
};
const isSubmissionLog = (log: JobCardAuditLog) =>
  log.newValue?.toUpperCase().trim() === "WAITING_FOR_APPROVAL" &&
  log.oldValue?.toUpperCase().trim() !== "WAITING_FOR_APPROVAL";

const fetchAllJobCards = async (): Promise<JobCard[]> => {
  const all = new Map<string, JobCard>();

  for (let page = 1; ; page++) {
    const res = await jobCardService.getJobCards({ page, limit: 100 });
    if (!res.success) throw new Error("Unable to fetch job cards.");

    const before = all.size;
    res.data.items.forEach((card) => all.set(card.id, card));

    if (all.size >= res.data.total) break;
    if (all.size === before) throw new Error("Job card pagination incomplete.");
  }

  return [...all.values()];
};
const fetchAllAuditLogs = async (
  cards: JobCard[],
): Promise<JobCardAuditLog[]> => {
  const results = await Promise.all(
    cards.map(async (card) => {
      const res = await jobCardService.getAuditLogs(card.id);
      if (!res.success) throw new Error("Unable to fetch audit history.");

      return res.data.map((log) => ({ ...log, jobCard: log.jobCard ?? card }));
    }),
  );

  return results
    .flat()
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
};
// ============================================================
// BADGES
// ============================================================

function StatusBadge({ status }: { status: ReportStatus }) {
  const c = STATUS_CFG[status];

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${c.bg} ${c.text} ${c.border}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${c.dot}`} />
      {c.label}
    </span>
  );
}

function PriorityBadge({ priority }: { priority: Priority }) {
  const c = PRIORITY_CFG[priority];

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold ${c.bg} ${c.text}`}
    >
      {priority === "critical" && <span className="mr-1">🔴</span>}
      {c.label}
    </span>
  );
}

function RoleBadge({ role }: { role: Role }) {
  const c = ROLE_CFG[role];

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${c.bg} ${c.color}`}
    >
      {c.label}
    </span>
  );
}

function ActionBadge({ action }: { action: HistoryEntry["action"] }) {
  const c = ACTION_CFG[action];

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${c.bg} ${c.text} ${c.border}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${c.dot}`} />
      {c.label}
    </span>
  );
}

// ============================================================
// STAT CARD
// ============================================================

function StatCard({
  label,
  value,
  sub,
  icon,
  color,
  loading = false,
}: {
  label: string;
  value: string | number;
  sub?: string;
  icon: string;
  color: string;
  loading?: boolean;
}) {
  return (
    <div className="bg-white rounded-xl border border-blue-100 p-5 flex items-start gap-4 shadow-sm hover:shadow-md transition-shadow">
      <div
        className={`w-11 h-11 rounded-lg flex items-center justify-center text-xl flex-shrink-0 ${color}`}
      >
        {icon}
      </div>

      <div className="min-w-0">
        {loading ? (
          <div className="space-y-2">
            <div className="h-7 w-12 bg-slate-200 rounded animate-pulse" />
            <div className="h-3 w-20 bg-slate-100 rounded animate-pulse" />
          </div>
        ) : (
          <>
            <p className="text-2xl font-bold text-slate-800 leading-none">
              {value}
            </p>
            <p className="text-sm text-slate-500 mt-0.5">{label}</p>
            {sub && (
              <p className="text-xs text-blue-500 mt-1 font-medium">{sub}</p>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ============================================================
// SKELETONS
// ============================================================

function SkeletonRow() {
  return (
    <tr className="border-b border-blue-50">
      <td className="px-4 py-4">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-slate-100 rounded-lg animate-pulse" />
          <div className="space-y-1.5">
            <div className="h-3.5 w-48 bg-slate-200 rounded animate-pulse" />
            <div className="h-2.5 w-20 bg-slate-100 rounded animate-pulse" />
          </div>
        </div>
      </td>

      <td className="px-4 py-4 hidden md:table-cell">
        <div className="space-y-1.5">
          <div className="h-3.5 w-28 bg-slate-200 rounded animate-pulse" />
          <div className="h-5 w-20 bg-slate-100 rounded-full animate-pulse" />
        </div>
      </td>

      <td className="px-4 py-4 hidden lg:table-cell">
        <div className="h-5 w-16 bg-slate-100 rounded animate-pulse" />
      </td>

      <td className="px-4 py-4">
        <div className="h-5 w-20 bg-slate-100 rounded-full animate-pulse" />
      </td>

      <td className="px-4 py-4 hidden sm:table-cell">
        <div className="h-3.5 w-20 bg-slate-100 rounded animate-pulse" />
      </td>

      <td className="px-4 py-4">
        <div className="h-3.5 w-10 bg-slate-100 rounded animate-pulse" />
      </td>
    </tr>
  );
}

function SkeletonHistoryCard() {
  return (
    <div className="flex gap-4 mb-4">
      <div className="flex flex-col items-center">
        <div className="w-9 h-9 rounded-full bg-slate-200 animate-pulse" />
        <div
          className="w-0.5 flex-1 bg-slate-100 mt-1"
          style={{ minHeight: 24 }}
        />
      </div>

      <div className="flex-1 rounded-xl border border-slate-100 bg-white p-4">
        <div className="flex justify-between gap-4">
          <div className="space-y-1.5">
            <div className="h-4 w-52 bg-slate-200 rounded animate-pulse" />
            <div className="h-3 w-20 bg-slate-100 rounded animate-pulse" />
          </div>
          <div className="h-5 w-24 bg-slate-100 rounded-full animate-pulse" />
        </div>

        <div className="flex items-center gap-2 mt-3">
          <div className="w-6 h-6 rounded-full bg-slate-200 animate-pulse" />
          <div className="h-3 w-28 bg-slate-200 rounded animate-pulse" />
          <div className="h-5 w-20 bg-slate-100 rounded-full animate-pulse" />
        </div>
      </div>
    </div>
  );
}

// ============================================================
// EMPTY STATE
// ============================================================

function EmptyState({
  icon,
  title,
  message,
  action,
}: {
  icon: string;
  title: string;
  message: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div className="flex flex-col items-center justify-center py-20 px-4 text-center">
      <div className="w-16 h-16 bg-blue-50 rounded-2xl flex items-center justify-center text-3xl mb-4 border border-blue-100">
        {icon}
      </div>

      <h3 className="text-base font-bold text-slate-700 mb-1">{title}</h3>
      <p className="text-sm text-slate-400 max-w-xs">{message}</p>

      {action && (
        <button
          onClick={action.onClick}
          className="mt-5 px-5 py-2 bg-blue-600 text-white rounded-lg text-sm font-semibold hover:bg-blue-700 transition-colors shadow-sm"
        >
          {action.label}
        </button>
      )}
    </div>
  );
}

// ============================================================
// TOAST SYSTEM
// ============================================================

function ToastMessage({
  toast,
  onDismiss,
}: {
  toast: ToastItem;
  onDismiss: (id: string) => void;
}) {
  const c = TOAST_CFG[toast.type];
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const t1 = setTimeout(() => setVisible(true), 10);

    const t2 = setTimeout(() => {
      setVisible(false);
      setTimeout(() => onDismiss(toast.id), 300);
    }, 4000);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [toast.id, onDismiss]);

  return (
    <div
      className={`relative flex items-start gap-3 bg-white rounded-xl shadow-lg border overflow-hidden min-w-[300px] max-w-sm transition-all duration-300 ${c.border} ${visible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-2"
        }`}
    >
      <div className={`absolute left-0 top-0 bottom-0 w-1 ${c.bar}`} />

      <div className="flex items-start gap-3 px-4 py-3 pl-5 w-full">
        <span className="text-lg flex-shrink-0 mt-0.5">{c.icon}</span>

        <div className="flex-1 min-w-0">
          <p className={`text-sm font-bold ${c.title}`}>{toast.title}</p>
          {toast.message && (
            <p className="text-xs text-slate-500 mt-0.5">{toast.message}</p>
          )}
        </div>

        <button
          onClick={() => {
            setVisible(false);
            setTimeout(() => onDismiss(toast.id), 300);
          }}
          className="text-slate-300 hover:text-slate-500 transition-colors flex-shrink-0 mt-0.5 text-sm"
        >
          ✕
        </button>
      </div>
    </div>
  );
}

function ToastContainer({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  return (
    <div className="fixed bottom-6 right-6 z-[100] flex flex-col gap-2 items-end">
      {toasts.map((toast) => (
        <ToastMessage
          key={toast.id}
          toast={toast}
          onDismiss={onDismiss}
        />
      ))}
    </div>
  );
}

function useToast() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((previous) => previous.filter((toast) => toast.id !== id));
  }, []);

  const push = useCallback(
    (type: ToastType, title: string, message?: string) => {
      const id = `T-${Date.now()}`;
      setToasts((previous) => [
        ...previous,
        { id, type, title, message },
      ]);
    },
    [],
  );

  return { toasts, dismiss, push };
}

// ============================================================
// SPINNER
// ============================================================

function Spinner({ size = "sm" }: { size?: "sm" | "md" }) {
  const dimension = size === "sm" ? "w-4 h-4" : "w-6 h-6";

  return (
    <span
      className={`${dimension} border-2 border-current border-t-transparent rounded-full animate-spin inline-block`}
    />
  );
}

// ============================================================
// REPORT DETAIL MODAL
// ============================================================

function ReportModal({
  report,
  userRole,
  readOnly = false,
  onClose,
  onAction,
}: {
  report: Report;
  userRole: Role;
  readOnly?: boolean;
  onClose: () => void;
  onAction: (
    id: string,
    status: ReportStatus,
    note?: string,
  ) => Promise<void>;
}) {
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const canApprove =
    !readOnly &&
    roleCanApprove(userRole) &&
    report.status === "pending";

  const handleAction = async () => {
    if (!canApprove || submitting) return;

    setSubmitting(true);

    try {
      await onAction(report.id, "approved", note.trim() || undefined);
      onClose();
    } catch (error) {
      console.error("Report approval failed:", error);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(15,23,42,0.55)" }}
    >
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto border border-blue-100">
        {/* Header */}
        <div className="flex items-start justify-between p-6 border-b border-blue-50">
          <div className="flex items-start gap-3">
            <span className="text-3xl mt-0.5">
              {TYPE_ICONS[report.type]}
            </span>

            <div>
              <h2 className="text-lg font-bold text-slate-800 leading-tight">
                {report.title}
              </h2>

              <p className="text-sm text-slate-400 mt-0.5">
                {report.id} · {report.date}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            disabled={submitting}
            className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 transition-colors ml-4 flex-shrink-0 disabled:opacity-50"
          >
            ✕
          </button>
        </div>

        {/* Badges */}
        <div className="flex flex-wrap gap-2 px-6 pt-4">
          <StatusBadge status={report.status} />
          <PriorityBadge priority={report.priority} />
          <RoleBadge role={report.role} />

          {report.shift && (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200 capitalize">
              🕐 {report.shift} shift
            </span>
          )}
        </div>

        {/* Info grid */}
        <div className="grid grid-cols-2 gap-4 px-6 pt-4">
          <div className="bg-blue-50 rounded-xl p-3">
            <p className="text-xs text-blue-400 font-medium uppercase tracking-wide">
              Submitted By
            </p>

            <p className="text-sm font-semibold text-slate-700 mt-1">
              {report.submittedBy}
            </p>
          </div>

          <div className="bg-blue-50 rounded-xl p-3">
            <p className="text-xs text-blue-400 font-medium uppercase tracking-wide">
              Report Type
            </p>

            <p className="text-sm font-semibold text-slate-700 mt-1 capitalize">
              {report.type}
            </p>
          </div>
        </div>

        {/* Description */}
        <div className="px-6 pt-4">
          <p className="text-xs text-slate-400 font-medium uppercase tracking-wide mb-2">
            Description
          </p>

          <p className="text-sm text-slate-600 leading-relaxed bg-slate-50 rounded-xl p-4 border border-slate-100 whitespace-pre-line">
            {report.description}
          </p>
        </div>

        {/* Tags */}
        <div className="px-6 pt-4">
          <p className="text-xs text-slate-400 font-medium uppercase tracking-wide mb-2">
            Tags
          </p>

          <div className="flex flex-wrap gap-2">
            {report.tags.length > 0 ? (
              report.tags.map((tag) => (
                <span
                  key={tag}
                  className="px-2.5 py-1 bg-blue-50 text-blue-600 rounded-lg text-xs font-medium border border-blue-100"
                >
                  #{tag}
                </span>
              ))
            ) : (
              <span className="text-xs text-slate-400">No tags available</span>
            )}
          </div>
        </div>

        {/* Note */}
        {canApprove && (
          <div className="px-6 pt-4">
            <p className="text-xs text-slate-400 font-medium uppercase tracking-wide mb-2">
              Remark / Note{" "}
              <span className="normal-case text-slate-300">(optional)</span>
            </p>

            <textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Add a remark that will be saved in the activity log…"
              rows={2}
              disabled={submitting}
              className="w-full px-3 py-2 text-sm border border-blue-100 rounded-xl bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-300 resize-none placeholder-slate-300 disabled:opacity-60"
            />
          </div>
        )}

        {/* Action footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-5 mt-2 border-t border-blue-50">
          {canApprove && (
            <button
              onClick={handleAction}
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 text-sm font-semibold transition-colors shadow-sm disabled:opacity-60 flex items-center gap-2"
            >
              {submitting ? (
                <>
                  <Spinner />
                  Processing…
                </>
              ) : (
                "Approve Report"
              )}
            </button>
          )}

          {(readOnly || !roleCanApprove(userRole)) && (
            <p className="text-xs text-slate-400 italic">
              Read-only access for your role
            </p>
          )}

          <button
            onClick={onClose}
            disabled={submitting}
            className="px-4 py-2 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 text-sm font-semibold transition-colors disabled:opacity-50"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// REPORT TABLE ROW
// ============================================================

function ReportRow({
  report,
  onClick,
}: {
  report: Report;
  onClick: () => void;
}) {
  return (
    <tr
      onClick={onClick}
      className="border-b border-blue-50 hover:bg-blue-50/60 cursor-pointer transition-colors group"
    >
      <td className="px-4 py-3.5">
        <div className="flex items-center gap-3">
          <span className="text-xl flex-shrink-0">
            {TYPE_ICONS[report.type]}
          </span>

          <div>
            <p className="text-sm font-semibold text-slate-800 group-hover:text-blue-700 transition-colors leading-tight">
              {report.title}
            </p>

            <p className="text-xs text-slate-400 mt-0.5">{report.id}</p>
          </div>
        </div>
      </td>

      <td className="px-4 py-3.5 hidden md:table-cell">
        <p className="text-sm text-slate-700 font-medium">
          {report.submittedBy}
        </p>
        <RoleBadge role={report.role} />
      </td>

      <td className="px-4 py-3.5 hidden lg:table-cell">
        <PriorityBadge priority={report.priority} />
      </td>

      <td className="px-4 py-3.5">
        <StatusBadge status={report.status} />
      </td>

      <td className="px-4 py-3.5 hidden sm:table-cell text-sm text-slate-400">
        {report.date}
      </td>

      <td className="px-4 py-3.5">
        <span className="text-blue-400 hover:text-blue-600 text-sm font-medium group-hover:underline">
          View →
        </span>
      </td>
    </tr>
  );
}

// ============================================================
// HISTORY CARD
// ============================================================

function HistoryCard({
  entry,
  isLast,
  onClick,
}: {
  entry: HistoryEntry;
  isLast: boolean;
  onClick: (entry: HistoryEntry) => void;
}) {
  const actionConfig = ACTION_CFG[entry.action];

  return (
    <div
      className="flex gap-4 cursor-pointer group"
      onClick={() => onClick(entry)}
    >
      <div className="flex flex-col items-center">
        <div
          className={`w-9 h-9 rounded-full flex items-center justify-center text-base flex-shrink-0 border-2 border-white shadow-sm ${actionConfig.bg}`}
        >
          {actionConfig.icon}
        </div>

        {!isLast && (
          <div
            className="w-0.5 flex-1 bg-blue-100 mt-1"
            style={{ minHeight: 24 }}
          />
        )}
      </div>

      <div
        className={`flex-1 rounded-xl border p-4 mb-4 ${entry.action === "approved"
          ? "border-emerald-100 bg-emerald-50/30"
          : entry.action === "rejected"
            ? "border-red-100 bg-red-50/20"
            : "border-blue-100 bg-white"
          }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-sm font-bold text-slate-800">
              {entry.reportTitle}
            </p>

            <p className="text-xs text-slate-400 mt-0.5">
              {entry.reportId}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <ActionBadge action={entry.action} />

            <span className="text-xs text-slate-400 whitespace-nowrap">
              {entry.date} · {entry.timestamp}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 mt-3">
          <div className="flex items-center gap-1.5">
            <div className="w-6 h-6 rounded-full bg-blue-600 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
              {entry.performedBy.charAt(0)}
            </div>

            <span className="text-xs text-slate-600 font-medium">
              {entry.performedBy}
            </span>
          </div>

          <RoleBadge role={entry.performedByRole} />

          {entry.fromStatus && entry.toStatus && (
            <div className="flex items-center gap-1.5 ml-auto">
              <StatusBadge status={entry.fromStatus} />
              <span className="text-slate-300 text-xs font-bold">→</span>
              <StatusBadge status={entry.toStatus} />
            </div>
          )}

          {!entry.fromStatus && entry.toStatus && (
            <div className="ml-auto">
              <StatusBadge status={entry.toStatus} />
            </div>
          )}
        </div>

        {entry.note && (
          <div className="mt-3 px-3 py-2 bg-white rounded-lg border border-slate-100">
            <p className="text-xs text-slate-500">
              <span className="font-semibold text-slate-700">Note:</span>{" "}
              {entry.note}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================
// REPORTS PAGE
// ============================================================

function ReportsPage({
  reports,
  loading,
  activeRole,
  readOnly = false,
  onAction,
}: {
  reports: Report[];
  loading: boolean;
  activeRole: Role;
  readOnly?: boolean;
  onAction: (
    id: string,
    status: ReportStatus,
    note?: string,
  ) => Promise<void>;
}) {
  const [selected, setSelected] = useState<Report | null>(null);
  const [filterStatus, setFS] = useState("all");
  const [filterType, setFT] = useState("all");
  const [filterRole, setFR] = useState("all");
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<"all" | "pending" | "mine">("all");

  const pendingCount = reports.filter(
    (report) => report.status === "pending",
  ).length;

  const approvedCount = reports.filter(
    (report) => report.status === "approved",
  ).length;

  const criticalCount = reports.filter(
    (report) => report.priority === "critical",
  ).length;

  const filtered = reports.filter((report) => {
    if (activeTab === "pending" && report.status !== "pending") return false;
    if (activeTab === "mine" && report.role !== activeRole) return false;

    if (filterStatus !== "all" && report.status !== filterStatus) return false;
    if (filterType !== "all" && report.type !== filterType) return false;
    if (filterRole !== "all" && report.role !== filterRole) return false;

    const query = search.toLowerCase();

    if (
      query &&
      !report.title.toLowerCase().includes(query) &&
      !report.submittedBy.toLowerCase().includes(query) &&
      !report.id.toLowerCase().includes(query)
    ) {
      return false;
    }

    return true;
  });

  const hasFilters =
    filterStatus !== "all" ||
    filterType !== "all" ||
    filterRole !== "all" ||
    !!search;

  const clearFilters = () => {
    setFS("all");
    setFT("all");
    setFR("all");
    setSearch("");
  };

  return (
    <div>
      {/* Header */}
      <div className="relative mb-6 overflow-hidden rounded-[28px] border border-indigo-300/20 bg-gradient-to-r from-[#3B37E6] via-[#3730D9] to-[#2E2AD9] px-6 py-6 shadow-sm">
        {/* Decorative Effects */}
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.12),transparent_35%)]" />
        <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10 blur-3xl" />
        <div className="absolute bottom-0 left-0 h-40 w-40 rounded-full bg-cyan-400/10 blur-3xl" />

        <div className="relative">
          {/* Breadcrumb */}
          <div className="mb-3 flex items-center gap-2 text-xs text-blue-100">
            <span>Dashboard</span>
            <span>›</span>
            <span className="font-semibold text-white">Reports</span>
          </div>

          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-3xl font-black tracking-tight text-white">
                Report Management
              </h1>

              <p className="mt-2 text-sm text-blue-100">
                Review, verify and approve field reports · Role:{" "}
                <span className="font-bold text-white">
                  {ROLE_CFG[activeRole].label}
                </span>
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <StatCard
          label="Total Reports"
          value={reports.length}
          sub="Available reports"
          icon="📋"
          color="bg-blue-50"
          loading={loading}
        />

        <StatCard
          label="Pending Review"
          value={pendingCount}
          sub="Needs attention"
          icon="⏳"
          color="bg-amber-50"
          loading={loading}
        />

        <StatCard
          label="Approved"
          value={approvedCount}
          sub="Completed"
          icon="✅"
          color="bg-emerald-50"
          loading={loading}
        />

        <StatCard
          label="Critical Priority"
          value={criticalCount}
          sub="Immediate action"
          icon="🚨"
          color="bg-red-50"
          loading={loading}
        />
      </div>

      {/* Main table */}
      <div className="bg-white rounded-2xl border border-blue-100 shadow-sm overflow-hidden">
        {/* Tabs */}
        <div className="flex items-center border-b border-blue-50 px-4 pt-1">
          {(["all", "pending", "mine"] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`px-4 py-3 text-sm font-semibold capitalize border-b-2 transition-colors mr-1 ${activeTab === tab
                ? "border-blue-600 text-blue-700"
                : "border-transparent text-slate-400 hover:text-slate-700"
                }`}
            >
              {tab === "all"
                ? "All Reports"
                : tab === "pending"
                  ? `Pending (${pendingCount})`
                  : "My Role"}
            </button>
          ))}
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3 px-4 py-3 bg-slate-50/70 border-b border-blue-50">
          <div className="flex-1 min-w-[200px] relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm">
              🔍
            </span>

            <input
              type="text"
              placeholder="Search by title, ID, or name…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="w-full pl-9 pr-4 py-2 text-sm border border-blue-100 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-300 placeholder-slate-300"
            />
          </div>

          {[
            {
              value: filterStatus,
              set: setFS,
              options: [
                ["all", "All Status"],
                ["pending", "Pending"],
                ["reviewed", "Reviewed"],
                ["approved", "Approved"],
                ["rejected", "Rejected"],
              ],
            },
            {
              value: filterType,
              set: setFT,
              options: [
                ["all", "All Types"],
                ["daily", "Daily"],
                ["weekly", "Weekly"],
                ["incident", "Incident"],
                ["maintenance", "Maintenance"],
              ],
            },
            {
              value: filterRole,
              set: setFR,
              options: [
                ["all", "All Roles"],
                ["supervisor", "Supervisor"],
                ["operator", "Operator"],
                ["engineer", "Engineer"],
                ["artisan", "Artisan"],
                ["admin", "Admin"],
                ["unknown", "Unknown"],
              ],
            },
          ].map(({ value, set, options }, index) => (
            <select
              key={index}
              value={value}
              onChange={(event) => set(event.target.value)}
              className="px-3 py-2 text-sm border border-blue-100 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-300 text-slate-600"
            >
              {options.map(([optionValue, label]) => (
                <option key={optionValue} value={optionValue}>
                  {label}
                </option>
              ))}
            </select>
          ))}

          {hasFilters && (
            <button
              onClick={clearFilters}
              className="px-3 py-2 text-xs font-medium text-blue-600 hover:bg-blue-50 rounded-lg border border-blue-100 transition-colors"
            >
              Clear filters
            </button>
          )}

          <span className="text-xs text-slate-400 ml-auto font-medium">
            {filtered.length} reports
          </span>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-blue-50/50">
                {[
                  "Report",
                  "Submitted By",
                  "Priority",
                  "Status",
                  "Date",
                  "",
                ].map((heading, index) => (
                  <th
                    key={index}
                    className={`px-4 py-3 text-left text-xs font-bold text-blue-600 uppercase tracking-wider ${index === 1
                      ? "hidden md:table-cell"
                      : index === 2
                        ? "hidden lg:table-cell"
                        : index === 4
                          ? "hidden sm:table-cell"
                          : ""
                      }`}
                  >
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {loading ? (
                Array.from({ length: 4 }).map((_, index) => (
                  <SkeletonRow key={index} />
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6}>
                    <EmptyState
                      icon={hasFilters ? "🔎" : "📭"}
                      title={
                        hasFilters
                          ? "No reports match your filters"
                          : "No reports yet"
                      }
                      message={
                        hasFilters
                          ? "Try adjusting the filters or clearing your search to see more results."
                          : "Reports submitted by operators and engineers will appear here."
                      }
                      action={
                        hasFilters
                          ? {
                            label: "Clear all filters",
                            onClick: clearFilters,
                          }
                          : undefined
                      }
                    />
                  </td>
                </tr>
              ) : (
                filtered.map((report) => (
                  <ReportRow
                    key={report.id}
                    report={report}
                    onClick={() => setSelected(report)}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Footer */}
        {!loading && filtered.length > 0 && (
          <div className="px-4 py-3 border-t border-blue-50 bg-slate-50/50 flex items-center justify-between">
            <p className="text-xs text-slate-400">
              Showing{" "}
              <span className="font-semibold text-slate-600">
                {filtered.length}
              </span>{" "}
              of{" "}
              <span className="font-semibold text-slate-600">
                {reports.length}
              </span>{" "}
              reports
            </p>
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="mt-4 flex flex-wrap items-center gap-4 px-2">
        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
          Legend:
        </p>

        {Object.entries(STATUS_CFG).map(([key, value]) => (
          <div key={key} className="flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full ${value.dot}`} />
            <span className="text-xs text-slate-500">{value.label}</span>
          </div>
        ))}

        <div className="ml-auto text-xs text-slate-400">
          <span className={`font-semibold ${ROLE_CFG[activeRole].color}`}>
            {ROLE_CFG[activeRole].label}
          </span>
          {" · "}
          {roleCanApprove(activeRole) ? "Can approve" : "View only"}
        </div>
      </div>

      {/* Modal */}
      {selected && (
        <ReportModal
          report={selected}
          userRole={activeRole}
          readOnly={readOnly}
          onClose={() => setSelected(null)}
          onAction={onAction}
        />
      )}
    </div>
  );
}

// ============================================================
// HISTORY DETAIL MODAL
// ============================================================

function HistoryDetailModal({
  entry,
  report,
  onClose,
}: {
  entry: HistoryEntry;
  report?: Report;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(15,23,42,0.55)" }}
    >
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl border border-slate-100 overflow-hidden">
        <div className="flex items-start justify-between p-6 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-bold text-slate-800">
              {entry.reportTitle}
            </h2>

            <p className="text-sm text-slate-400 mt-1">
              {entry.reportId}
            </p>
          </div>

          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center"
          >
            ✕
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-slate-50 rounded-xl p-4">
              <p className="text-xs text-slate-400 uppercase">Action</p>
              <div className="mt-2">
                <ActionBadge action={entry.action} />
              </div>
            </div>

            <div className="bg-slate-50 rounded-xl p-4">
              <p className="text-xs text-slate-400 uppercase">Date & Time</p>
              <p className="text-sm font-semibold text-slate-700 mt-2">
                {entry.date} · {entry.timestamp}
              </p>
            </div>

            <div className="bg-slate-50 rounded-xl p-4">
              <p className="text-xs text-slate-400 uppercase">Performed By</p>
              <p className="text-sm font-semibold text-slate-700 mt-2">
                {entry.performedBy}
              </p>
              <div className="mt-2">
                <RoleBadge role={entry.performedByRole} />
              </div>
            </div>

            <div className="bg-slate-50 rounded-xl p-4">
              <p className="text-xs text-slate-400 uppercase">Status Change</p>

              <div className="flex items-center gap-2 mt-2">
                {entry.fromStatus && (
                  <StatusBadge status={entry.fromStatus} />
                )}

                <span>→</span>

                {entry.toStatus && (
                  <StatusBadge status={entry.toStatus} />
                )}
              </div>
            </div>
          </div>

          {report?.description && (
            <div>
              <p className="text-xs text-slate-400 uppercase mb-2">
                Description
              </p>

              <div className="bg-slate-50 rounded-xl p-4 border border-slate-100">
                <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                  {report.description}
                </p>
              </div>
            </div>
          )}

          {entry.note && (
            <div>
              <p className="text-xs text-slate-400 uppercase mb-2">Note</p>

              <div className="bg-slate-50 rounded-xl p-4 border border-slate-100">
                {entry.note}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================
// HISTORY PAGE
// ============================================================

function HistoryPage({
  history,
  reports,
  loading,
}: {
  history: HistoryEntry[];
  reports: Report[];
  loading: boolean;
}) {
  const [search, setSearch] = useState("");
  const [selectedEntry, setSelectedEntry] = useState<HistoryEntry | null>(null);
  const [filterAction, setFilterAction] = useState("all");
  const [filterRole, setFilterRole] = useState("all");
  const [filterDate, setFilterDate] = useState("all");
  const [groupBy, setGroupBy] = useState<"date" | "report">("date");

  const dates = [...new Set(history.map((entry) => entry.date))];
  const filtered = history.filter((entry) => {
    if (filterAction !== "all" && entry.action !== filterAction) return false;
    if (filterRole !== "all" && entry.performedByRole !== filterRole)
      return false;
    if (filterDate !== "all" && entry.date !== filterDate) return false;

    const query = search.toLowerCase();

    if (
      query &&
      !entry.reportTitle.toLowerCase().includes(query) &&
      !entry.reportId.toLowerCase().includes(query) &&
      !entry.performedBy.toLowerCase().includes(query)
    ) {
      return false;
    }

    return true;
  });

  const hasFilters =
    filterAction !== "all" ||
    filterRole !== "all" ||
    filterDate !== "all" ||
    !!search;

  const clearFilters = () => {
    setFilterAction("all");
    setFilterRole("all");
    setFilterDate("all");
    setSearch("");
  };

  const grouped: Record<string, HistoryEntry[]> = {};

  filtered.forEach((entry) => {
    const key =
      groupBy === "date"
        ? entry.date
        : `${entry.reportId}|||${entry.reportTitle}`;

    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(entry);
  });

  const groupKeys = Object.keys(grouped);

  const approvedCount = history.filter(
    (entry) => entry.action === "approved",
  ).length;

  const rejectedCount = history.filter(
    (entry) => entry.action === "rejected",
  ).length;

  const reviewedCount = history.filter(
    (entry) => entry.action === "reviewed",
  ).length;

  return (
    <div>
      {/* Header */}
      <div className="mb-6">
        <div className="flex items-center gap-2 text-xs text-slate-400 mb-2">
          <span>Dashboard</span>
          <span>›</span>
          <span className="text-blue-600 font-medium">Activity History</span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
              Activity History
            </h1>

            <p className="text-sm text-slate-500 mt-0.5">
              Complete audit trail of all report actions and status changes
            </p>
          </div>

          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 text-blue-700 rounded-lg text-xs font-semibold border border-blue-200">
            🗂️ {history.length} total entries
          </span>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <StatCard
          label="Total Actions"
          value={history.length}
          sub="All time"
          icon="🗂️"
          color="bg-blue-50"
          loading={loading}
        />

        <StatCard
          label="Approved"
          value={approvedCount}
          sub="Successfully done"
          icon="✅"
          color="bg-emerald-50"
          loading={loading}
        />

        <StatCard
          label="Reviewed"
          value={reviewedCount}
          sub="Checked"
          icon="🔍"
          color="bg-sky-50"
          loading={loading}
        />

        <StatCard
          label="Rejected"
          value={rejectedCount}
          sub="Returned"
          icon="❌"
          color="bg-red-50"
          loading={loading}
        />
      </div>

      {/* History card */}
      <div className="bg-white rounded-2xl border border-blue-100 shadow-sm mb-6">
        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3 px-4 py-3 border-b border-blue-50">
          <div className="flex-1 min-w-[200px] relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm">
              🔍
            </span>

            <input
              type="text"
              placeholder="Search by report, ID, or person…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="w-full pl-9 pr-4 py-2 text-sm border border-blue-100 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-300 placeholder-slate-300"
            />
          </div>

          <select
            value={filterAction}
            onChange={(event) => setFilterAction(event.target.value)}
            className="px-3 py-2 text-sm border border-blue-100 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-300 text-slate-600"
          >
            <option value="all">All Actions</option>
            <option value="submitted">Submitted</option>
            <option value="reviewed">Reviewed</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="updated">Updated</option>
          </select>

          <select
            value={filterRole}
            onChange={(event) => setFilterRole(event.target.value)}
            className="px-3 py-2 text-sm border border-blue-100 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-300 text-slate-600"
          >
            <option value="all">All Roles</option>
            <option value="supervisor">Supervisor</option>
            <option value="engineer">Engineer</option>
            <option value="artisan">Artisan</option>
            <option value="operator">Operator</option>
            <option value="admin">Admin</option>
            <option value="unknown">Unknown</option>
          </select>

          <select
            value={filterDate}
            onChange={(event) => setFilterDate(event.target.value)}
            className="px-3 py-2 text-sm border border-blue-100 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-300 text-slate-600"
          >
            <option value="all">All Dates</option>

            {dates.map((date) => (
              <option key={date} value={date}>
                {date}
              </option>
            ))}
          </select>

          <div className="flex bg-blue-50 rounded-lg p-0.5 border border-blue-100">
            {(["date", "report"] as const).map((group) => (
              <button
                key={group}
                onClick={() => setGroupBy(group)}
                className={`px-3 py-1 rounded-md text-xs font-semibold capitalize transition-all ${groupBy === group
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-slate-500 hover:text-blue-700"
                  }`}
              >
                By {group}
              </button>
            ))}
          </div>

          {hasFilters && (
            <button
              onClick={clearFilters}
              className="px-3 py-1.5 text-xs text-blue-600 hover:bg-blue-50 rounded-lg border border-blue-100 transition-colors"
            >
              Clear
            </button>
          )}
        </div>

        <div className="px-4 py-2 bg-slate-50/50 border-b border-blue-50">
          <p className="text-xs text-slate-400">
            <span className="font-semibold text-slate-600">
              {filtered.length}
            </span>{" "}
            entries found
          </p>
        </div>

        {/* Timeline */}
        <div className="px-6 py-5">
          {loading ? (
            Array.from({ length: 4 }).map((_, index) => (
              <SkeletonHistoryCard key={index} />
            ))
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={hasFilters ? "🔎" : "🗂️"}
              title={
                hasFilters ? "No entries match your filters" : "No activity yet"
              }
              message={
                hasFilters
                  ? "Try changing the filters to find what you're looking for."
                  : "When reports are approved or updated, the activity will appear here."
              }
              action={
                hasFilters
                  ? { label: "Clear all filters", onClick: clearFilters }
                  : undefined
              }
            />
          ) : (
            groupKeys.map((groupKey) => {
              const entries = grouped[groupKey];

              const displayLabel =
                groupBy === "date"
                  ? groupKey
                  : groupKey.split("|||")[1];

              return (
                <div key={groupKey} className="mb-6">
                  <div className="flex items-center gap-3 mb-4">
                    <div className="h-px flex-1 bg-blue-100" />

                    <span className="px-3 py-1 bg-blue-600 text-white rounded-full text-xs font-bold whitespace-nowrap">
                      {displayLabel}
                    </span>

                    <span className="text-xs text-slate-400">
                      {entries.length} action{entries.length > 1 ? "s" : ""}
                    </span>

                    <div className="h-px flex-1 bg-blue-100" />
                  </div>

                  {entries.map((entry, index) => (
                    <HistoryCard
                      key={entry.id}
                      entry={entry}
                      isLast={index === entries.length - 1}
                      onClick={setSelectedEntry}
                    />
                  ))}
                </div>
              );
            })
          )}
        </div>
      </div>

      {selectedEntry && (
        <HistoryDetailModal
          entry={selectedEntry}
          report={reports.find(
            (report) => report.id === selectedEntry.reportId,
          )}
          onClose={() => setSelectedEntry(null)}
        />
      )}
    </div>
  );
}

// ============================================================
// ROOT APP
// ============================================================

export default function ReportDashboard() {
  const [activePage, setActivePage] = useState<Page>("reports");

  const storedRole = StorageService.getRole();
  const activeRole = normalizeRole(storedRole);
  const readOnly = isReadOnlyRole(storedRole);

  const [reports, setReports] = useState<Report[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [loadingReports, setLoadingReports] = useState(true);
  const [loadingHistory, setLoadingHistory] = useState(true);

  const { toasts, dismiss, push } = useToast();

  // ----------------------------------------------------------
  // MAP JOB CARD TO REPORT
  // ----------------------------------------------------------

  const mapReport = useCallback(
    (card: JobCard, logs: readonly JobCardAuditLog[]): Report | null => {
      const status =
        mapJobCardStatus(card.status) ??
        (card.supervisorApprovedAt ? "approved" : undefined);

      if (status !== "pending" && status !== "approved") return null;

      const submissionLog = logs
        .filter((log) => log.jobCardId === card.id && isSubmissionLog(log))
        .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))[0];

      const description = [
        card.description,
        card.rootCause ? `Root Cause: ${card.rootCause}` : "",
        card.correctiveAction
          ? `Corrective Action: ${card.correctiveAction}`
          : "",
      ]
        .filter(Boolean)
        .join("\n\n");

      return {
        id: card.id,
        title: card.title || card.jobCardNumber || "Job Card",
        type: "maintenance",
        status,
        priority: mapPriority(card.priority),
        submittedBy: submissionLog?.userName || "Not recorded",
        role: normalizeRole(submissionLog?.userRole),
        date: formatDate(
          submissionLog?.createdAt ||
          card.actualFinishDate ||
          card.createdAt,
        ),
        description: description || "No description available.",
        tags: [],
      };
    },
    [],
  );

  // ----------------------------------------------------------
  // MAP AUDIT LOG TO HISTORY
  // ----------------------------------------------------------

  const mapHistory = useCallback(
    (log: JobCardAuditLog): HistoryEntry => {
      const action = log.action?.toUpperCase() || "";

      let mappedAction: HistoryEntry["action"] = "updated";

      if (action.includes("APPROVED")) {
        mappedAction = "approved";
      } else if (action.includes("REJECTED")) {
        mappedAction = "rejected";
      } else if (isSubmissionLog(log)) {
        mappedAction = "submitted";
      } else if (action.includes("REVIEWED")) {
        mappedAction = "reviewed";
      }

      const fromStatus = mapJobCardStatus(log.oldValue);
      const toStatus =
        mappedAction === "approved"
          ? "approved"
          : mapJobCardStatus(log.newValue);

      return {
        id: log.id,
        reportId: log.jobCardId,
        reportTitle:
          log.jobCard?.title || log.jobCard?.jobCardNumber || "Job Card",
        action: mappedAction,
        performedBy: log.userName || "Unknown",
        performedByRole: normalizeRole(log.userRole),
        fromStatus,
        toStatus,
        timestamp: formatTime(log.createdAt),
        date: formatDate(log.createdAt),
        note: log.description || undefined,
      };
    },
    [],
  );

  // ----------------------------------------------------------
  // LOAD REPORTS AND HISTORY
  // ----------------------------------------------------------
  const loadReports = useCallback(async () => {
    setLoadingReports(true);
    setLoadingHistory(true);

    try {
      const cards = await fetchAllJobCards();
      const logs = await fetchAllAuditLogs(cards);

      const mappedReports = cards
        .map((card) => mapReport(card, logs))
        .filter((report): report is Report => report !== null);

      const mappedHistory = logs.map(mapHistory);

      setReports(mappedReports);
      setHistory(mappedHistory);
    } catch (error) {
      console.error("Reports loading failed:", error);

      // Clear stale data when API fails.
      setReports([]);
      setHistory([]);

      push(
        "error",
        "Reports Loading Failed",
        "Unable to fetch reports from the server.",
      );
    } finally {
      setLoadingReports(false);
      setLoadingHistory(false);
    }
  }, [mapReport, mapHistory, push]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);
  // ----------------------------------------------------------
  // APPROVE REPORT
  // ----------------------------------------------------------

  const handleAction = useCallback(
    async (
      id: string,
      status: ReportStatus,
      note?: string,
    ): Promise<void> => {
      if (readOnly || !roleCanApprove(activeRole)) {
        push(
          "error",
          "Access Denied",
          "You do not have permission to approve this report.",
        );

        throw new Error("Approval permission denied.");
      }

      if (status !== "approved") {
        push(
          "error",
          "Action Not Supported",
          "Only report approval is supported by the backend.",
        );

        throw new Error("Unsupported report action.");
      }

      try {
        const response = await jobCardService.approveJobCard(
          id,
          { notes: note },
        );

        if (!response.success) {
          throw new Error("Approval failed.");
        }

        push(
          "success",
          "Report Approved",
          "Job Card report has been approved successfully.",
        );

        await loadReports();
      } catch (error) {
        console.error("Report action failed:", error);

        push(
          "error",
          "Action Failed",
          "Unable to approve the report. Please try again.",
        );

        throw error;
      }
    },
    [readOnly, activeRole, push, loadReports],
  );

  const pendingCount = reports.filter(
    (report) => report.status === "pending",
  ).length;

  // ==========================================================
  // RENDER
  // ==========================================================

  return (
    <div className="min-h-screen bg-slate-50 font-sans">
      <div className="max-w-screen-xl mx-auto px-4 sm:px-6 pt-4">
        <div className="flex justify-end">
          <div className="flex items-center bg-white border border-slate-200 rounded-xl p-1 shadow-sm">
            <button
              onClick={() => setActivePage("reports")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[13px] font-medium transition-all duration-200 ${activePage === "reports"
                ? "bg-blue-600 text-white shadow-sm"
                : "text-slate-500 hover:text-slate-800 hover:bg-slate-100"
                }`}
            >
              <span className="text-sm">📋</span>
              Reports

              {pendingCount > 0 && (
                <span
                  className={`ml-1 min-w-[18px] h-[18px] px-1 text-[10px] font-semibold rounded-full flex items-center justify-center ${activePage === "reports"
                    ? "bg-white/20 text-white"
                    : "bg-amber-100 text-amber-700"
                    }`}
                >
                  {pendingCount}
                </span>
              )}
            </button>

            <button
              onClick={() => setActivePage("history")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[13px] font-medium transition-all duration-200 ${activePage === "history"
                ? "bg-blue-600 text-white shadow-sm"
                : "text-slate-500 hover:text-slate-800 hover:bg-slate-100"
                }`}
            >
              <span className="text-sm">🕘</span>
              History
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-screen-xl mx-auto px-4 sm:px-6 py-6">
        {activePage === "reports" ? (
          <ReportsPage
            reports={reports}
            loading={loadingReports}
            activeRole={activeRole}
            readOnly={readOnly}
            onAction={handleAction}
          />
        ) : (
          <HistoryPage
            history={history}
            reports={reports}
            loading={loadingHistory}
          />
        )}
      </div>

      <ToastContainer
        toasts={toasts}
        onDismiss={dismiss}
      />
    </div>
  );
}
