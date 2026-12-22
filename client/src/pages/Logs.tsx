import React from "react";
import {
  AlertTriangle,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
  X
} from "lucide-react";
import { api, useApi } from "../api/client";
import { DateInput, TimeInput } from "../components/DateTimeInputs";
import { Page } from "../components/Page";
import { Spinner } from "../components/Spinner";
import { useToast } from "../context/ToastContext";

type LogLevel = "info" | "warn" | "error";
type DeleteMode = "all" | "range";
type RangePreset = "last1h" | "last24h" | "today" | "older7d" | "older30d" | "custom";

type DateTimeRangeValues = {
  fromDate: string;
  fromTime: string;
  toDate: string;
  toTime: string;
};

type LogEntry = {
  id: number;
  level: LogLevel;
  event: string;
  message: string;
  metadata: Record<string, unknown>;
  createdAt: string;
};

type LogsResponse = {
  rows: LogEntry[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
};

function pad2(value: number) {
  return String(value).padStart(2, "0");
}

function formatLocalDate(date: Date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function formatLocalTime(date: Date) {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

function parseLocalDateTime(dateStr: string, timeStr: string, isEnd: boolean): Date | null {
  if (!dateStr) return null;
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  let hour = isEnd ? 23 : 0;
  let minute = isEnd ? 59 : 0;
  if (timeStr) {
    const timeMatch = timeStr.match(/^(\d{2}):(\d{2})$/);
    if (!timeMatch) return null;
    hour = Number(timeMatch[1]);
    minute = Number(timeMatch[2]);
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  }
  const date = new Date(year, month, day, hour, minute, isEnd ? 59 : 0, isEnd ? 999 : 0);
  if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) {
    return null;
  }
  return date;
}

function validateRangeValues(values: DateTimeRangeValues, requireAtLeastOne: boolean): string | null {
  if (values.fromTime && !values.fromDate) {
    return "Select a From date before specifying a From time.";
  }
  if (values.toTime && !values.toDate) {
    return "Select a To date before specifying a To time.";
  }
  if (requireAtLeastOne && !values.fromDate && !values.toDate) {
    return "Select at least a From date or a To date to delete by range.";
  }
  const from = values.fromDate ? parseLocalDateTime(values.fromDate, values.fromTime, false) : null;
  const to = values.toDate ? parseLocalDateTime(values.toDate, values.toTime, true) : null;
  if (values.fromDate && !from) {
    return "From date or time is invalid.";
  }
  if (values.toDate && !to) {
    return "To date or time is invalid.";
  }
  if (from && to && from > to) {
    return "From date/time cannot be after To date/time.";
  }
  return null;
}

function getPresetRange(preset: Exclude<RangePreset, "custom">): DateTimeRangeValues {
  const now = new Date();
  switch (preset) {
    case "last1h": {
      const from = new Date(now.getTime() - 60 * 60 * 1000);
      return {
        fromDate: formatLocalDate(from),
        fromTime: formatLocalTime(from),
        toDate: formatLocalDate(now),
        toTime: formatLocalTime(now)
      };
    }
    case "last24h": {
      const from = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      return {
        fromDate: formatLocalDate(from),
        fromTime: formatLocalTime(from),
        toDate: formatLocalDate(now),
        toTime: formatLocalTime(now)
      };
    }
    case "today": {
      const today = formatLocalDate(now);
      return {
        fromDate: today,
        fromTime: "00:00",
        toDate: today,
        toTime: "23:59"
      };
    }
    case "older7d": {
      const cutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      return {
        fromDate: "",
        fromTime: "",
        toDate: formatLocalDate(cutoff),
        toTime: formatLocalTime(cutoff)
      };
    }
    case "older30d": {
      const cutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      return {
        fromDate: "",
        fromTime: "",
        toDate: formatLocalDate(cutoff),
        toTime: formatLocalTime(cutoff)
      };
    }
  }
}

function buildRangeDescription(values: DateTimeRangeValues): string {
  const fromLabel = values.fromDate
    ? `${values.fromDate}${values.fromTime ? ` ${values.fromTime}` : " 00:00"}`
    : null;
  const toLabel = values.toDate
    ? `${values.toDate}${values.toTime ? ` ${values.toTime}` : " 23:59"}`
    : null;
  if (fromLabel && toLabel) return `From ${fromLabel} to ${toLabel}`;
  if (fromLabel) return `From ${fromLabel} onward`;
  if (toLabel) return `On or before ${toLabel}`;
  return "No date range selected";
}

const PRESET_OPTIONS: Array<{ id: Exclude<RangePreset, "custom">; label: string }> = [
  { id: "last1h", label: "Last 1 hour" },
  { id: "last24h", label: "Last 24 hours" },
  { id: "today", label: "Today" },
  { id: "older7d", label: "Older than 7 days" },
  { id: "older30d", label: "Older than 30 days" }
];

function DeleteLogsModal({
  isOpen,
  initialRange,
  initialLevel,
  initialSearch,
  onClose,
  onDeleted
}: {
  isOpen: boolean;
  initialRange: DateTimeRangeValues;
  initialLevel: string;
  initialSearch: string;
  onClose: () => void;
  onDeleted: (deletedCount: number) => void;
}) {
  const [mode, setMode] = React.useState<DeleteMode>("range");
  const [range, setRange] = React.useState<DateTimeRangeValues>(initialRange);
  const [preset, setPreset] = React.useState<RangePreset>("custom");
  const [filterLevel, setFilterLevel] = React.useState(initialLevel);
  const [filterSearch, setFilterSearch] = React.useState(initialSearch);
  const [confirmAllChecked, setConfirmAllChecked] = React.useState(false);
  const [previewCount, setPreviewCount] = React.useState<number | null>(null);
  const [previewLoading, setPreviewLoading] = React.useState(false);
  const [previewError, setPreviewError] = React.useState("");
  const [deleting, setDeleting] = React.useState(false);
  const toast = useToast();

  React.useEffect(() => {
    if (!isOpen) return;
    setMode("range");
    setRange(initialRange);
    setPreset("custom");
    setFilterLevel(initialLevel);
    setFilterSearch(initialSearch);
    setConfirmAllChecked(false);
    setPreviewCount(null);
    setPreviewError("");
  }, [isOpen, initialRange, initialLevel, initialSearch]);

  React.useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !deleting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, deleting, onClose]);

  const validationError = React.useMemo(() => {
    if (mode === "all") return null;
    return validateRangeValues(range, true);
  }, [mode, range]);

  const requestPayload = React.useMemo(() => {
    const payload: Record<string, string> = { mode };
    if (filterLevel) payload.level = filterLevel;
    if (filterSearch.trim()) payload.search = filterSearch.trim();
    if (mode === "range") {
      if (range.fromDate) payload.fromDate = range.fromDate;
      if (range.fromTime && range.fromDate) payload.fromTime = range.fromTime;
      if (range.toDate) payload.toDate = range.toDate;
      if (range.toTime && range.toDate) payload.toTime = range.toTime;
    }
    return payload;
  }, [mode, filterLevel, filterSearch, range]);

  React.useEffect(() => {
    if (!isOpen) return;
    if (validationError) {
      setPreviewCount(null);
      setPreviewError("");
      setPreviewLoading(false);
      return;
    }

    let cancelled = false;
    setPreviewLoading(true);
    setPreviewError("");

    const timer = setTimeout(() => {
      const params = new URLSearchParams(requestPayload);
      api<{ count: number }>(`/api/logs/delete-preview?${params.toString()}`)
        .then((res) => {
          if (!cancelled) {
            setPreviewCount(res.count);
          }
        })
        .catch((err: Error) => {
          if (!cancelled) {
            setPreviewCount(null);
            setPreviewError(err.message);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setPreviewLoading(false);
          }
        });
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, validationError, requestPayload]);

  if (!isOpen) return null;

  const applyPreset = (nextPreset: Exclude<RangePreset, "custom">) => {
    setPreset(nextPreset);
    setRange(getPresetRange(nextPreset));
  };

  const updateRangeField = (field: keyof DateTimeRangeValues, value: string) => {
    setPreset("custom");
    setRange((prev) => {
      const next = { ...prev, [field]: value };
      if (field === "fromDate" && !value) next.fromTime = "";
      if (field === "toDate" && !value) next.toTime = "";
      return next;
    });
  };

  const handleConfirmDelete = async () => {
    if (validationError || previewLoading || previewCount === null || previewCount === 0) return;
    if (mode === "all" && !confirmAllChecked) return;

    setDeleting(true);
    try {
      const result = await api<{ deletedCount: number; mode: DeleteMode }>("/api/logs", {
        method: "DELETE",
        body: JSON.stringify(requestPayload)
      });
      if (result.deletedCount === 0) {
        toast.info("No matching logs were found to delete.");
      } else {
        toast.success(`Deleted ${result.deletedCount} log ${result.deletedCount === 1 ? "entry" : "entries"}.`);
      }
      onDeleted(result.deletedCount);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete logs");
    } finally {
      setDeleting(false);
    }
  };

  const hasNarrowFilters = filterLevel !== "" || filterSearch.trim() !== "";
  const canSubmit =
    !deleting &&
    !previewLoading &&
    !validationError &&
    !previewError &&
    previewCount !== null &&
    previewCount > 0 &&
    (mode !== "all" || confirmAllChecked);

  const deleteButtonLabel = (() => {
    if (deleting) return "Deleting...";
    if (previewCount !== null && previewCount > 0) {
      return mode === "all" && !hasNarrowFilters
        ? `Delete All (${previewCount})`
        : `Delete ${previewCount} ${previewCount === 1 ? "Log" : "Logs"}`;
    }
    return mode === "all" && !hasNarrowFilters ? "Delete All Logs" : "Delete Matching Logs";
  })();

  return (
    <div className="modal-overlay" onClick={() => !deleting && onClose()}>
      <div
        className="modal-content logs-delete-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-logs-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-header">
          <div className="modal-title-wrapper">
            <div className="modal-icon-destructive">
              <Trash2 size={20} />
            </div>
            <div>
              <h3 id="delete-logs-title" className="modal-title">Delete Logs</h3>
              <p className="logs-delete-subtitle">Permanently remove log records from the database</p>
            </div>
          </div>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            disabled={deleting}
            aria-label="Close delete logs dialog"
          >
            <X size={20} />
          </button>
        </div>

        <div className="modal-body logs-delete-body">
          <div className="logs-delete-modes" role="radiogroup" aria-label="Deletion mode">
            <button
              type="button"
              role="radio"
              aria-checked={mode === "range"}
              className={`logs-delete-mode-card ${mode === "range" ? "active" : ""}`}
              onClick={() => setMode("range")}
              disabled={deleting}
            >
              <CalendarClock size={18} />
              <div>
                <strong>Date &amp; Time Range</strong>
                <span>Delete logs within a specific window or before/after a timestamp</span>
              </div>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={mode === "all"}
              className={`logs-delete-mode-card danger ${mode === "all" ? "active" : ""}`}
              onClick={() => {
                setMode("all");
                setConfirmAllChecked(false);
              }}
              disabled={deleting}
            >
              <AlertTriangle size={18} />
              <div>
                <strong>Delete All Logs</strong>
                <span>Clear every log entry{hasNarrowFilters ? " matching the filters below" : ""}</span>
              </div>
            </button>
          </div>

          {mode === "range" ? (
            <div className="logs-delete-section">
              <div className="logs-delete-section-header">
                <span className="logs-delete-label">Quick presets</span>
              </div>
              <div className="logs-preset-chips">
                {PRESET_OPTIONS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`logs-preset-chip ${preset === item.id ? "active" : ""}`}
                    onClick={() => applyPreset(item.id)}
                    disabled={deleting}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="logs-range-grid">
                <div className="logs-range-group">
                  <div className="logs-range-group-header">
                    <span>From (Start)</span>
                    {(range.fromDate || range.fromTime) && (
                      <button
                        type="button"
                        className="logs-link-btn"
                        onClick={() => {
                          updateRangeField("fromDate", "");
                        }}
                        disabled={deleting}
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <div className="logs-range-inputs">
                    <label>
                      <span>Date</span>
                      <DateInput
                        value={range.fromDate}
                        onChange={(val) => updateRangeField("fromDate", val)}
                        disabled={deleting}
                        ariaLabel="Delete range start date"
                      />
                    </label>
                    <label>
                      <span>Time (optional)</span>
                      <TimeInput
                        value={range.fromTime}
                        onChange={(val) => updateRangeField("fromTime", val)}
                        disabled={deleting || !range.fromDate}
                        title={!range.fromDate ? "Select a start date first" : undefined}
                        ariaLabel="Delete range start time"
                      />
                    </label>
                  </div>
                </div>

                <div className="logs-range-group">
                  <div className="logs-range-group-header">
                    <span>To (End)</span>
                    {(range.toDate || range.toTime) && (
                      <button
                        type="button"
                        className="logs-link-btn"
                        onClick={() => {
                          updateRangeField("toDate", "");
                        }}
                        disabled={deleting}
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <div className="logs-range-inputs">
                    <label>
                      <span>Date</span>
                      <DateInput
                        value={range.toDate}
                        onChange={(val) => updateRangeField("toDate", val)}
                        disabled={deleting}
                        ariaLabel="Delete range end date"
                      />
                    </label>
                    <label>
                      <span>Time (optional)</span>
                      <TimeInput
                        value={range.toTime}
                        onChange={(val) => updateRangeField("toTime", val)}
                        disabled={deleting || !range.toDate}
                        title={!range.toDate ? "Select an end date first" : undefined}
                        ariaLabel="Delete range end time"
                      />
                    </label>
                  </div>
                </div>
              </div>

              <p className="logs-helper-text">
                Leave <strong>From</strong> empty to delete everything up to <strong>To</strong>, or leave <strong>To</strong> empty to delete from <strong>From</strong> onward. Omitted times default to <code>00:00</code> (start) and <code>23:59</code> (end).
              </p>
            </div>
          ) : (
            <div className="logs-delete-warning-box">
              <AlertTriangle size={18} />
              <div>
                <strong>
                  {hasNarrowFilters
                    ? "All logs matching the optional filters below will be permanently deleted."
                    : "Every log entry in the database will be permanently deleted."}
                </strong>
                <span>This action cannot be undone. Application data such as recruiters, campaigns, and email activity are not affected.</span>
              </div>
            </div>
          )}

          <div className="logs-delete-section">
            <div className="logs-delete-section-header">
              <span className="logs-delete-label">Optional filters</span>
              {hasNarrowFilters && (
                <button
                  type="button"
                  className="logs-link-btn"
                  onClick={() => {
                    setFilterLevel("");
                    setFilterSearch("");
                  }}
                  disabled={deleting}
                >
                  Clear optional filters
                </button>
              )}
            </div>
            <div className="logs-optional-filters">
              <label>
                <span>Level</span>
                <select
                  value={filterLevel}
                  onChange={(e) => setFilterLevel(e.target.value)}
                  disabled={deleting}
                >
                  <option value="">All Levels</option>
                  <option value="info">Info</option>
                  <option value="warn">Warn</option>
                  <option value="error">Error</option>
                </select>
              </label>
              <label>
                <span>Event or message contains</span>
                <input
                  placeholder="Optional search term..."
                  value={filterSearch}
                  onChange={(e) => setFilterSearch(e.target.value)}
                  disabled={deleting}
                />
              </label>
            </div>
          </div>

          <div
            className={`logs-delete-preview ${
              validationError || previewError
                ? "is-error"
                : previewCount && previewCount > 0
                  ? "is-danger"
                  : ""
            }`}
          >
            {validationError ? (
              <span>{validationError}</span>
            ) : previewError ? (
              <span>Could not calculate matching logs: {previewError}</span>
            ) : previewLoading ? (
              <span className="logs-preview-loading">
                <Spinner size={14} /> Calculating matching logs...
              </span>
            ) : previewCount === 0 ? (
              <span>No logs match this deletion criteria.</span>
            ) : previewCount !== null ? (
              <div className="logs-preview-summary">
                <strong>
                  {previewCount} log {previewCount === 1 ? "entry" : "entries"} will be permanently deleted.
                </strong>
                <span>
                  {mode === "range" ? buildRangeDescription(range) : "All time"}
                  {filterLevel ? ` · Level: ${filterLevel}` : ""}
                  {filterSearch.trim() ? ` · Search: "${filterSearch.trim()}"` : ""}
                </span>
              </div>
            ) : null}
          </div>

          {mode === "all" && (
            <label className="logs-confirm-checkbox">
              <input
                type="checkbox"
                checked={confirmAllChecked}
                onChange={(e) => setConfirmAllChecked(e.target.checked)}
                disabled={deleting}
              />
              <span>
                I understand this will permanently delete{" "}
                {previewCount !== null ? `${previewCount} ` : "all matching "}
                {previewCount === 1 ? "log entry" : "log entries"} and cannot be undone.
              </span>
            </label>
          )}
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={deleting}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={handleConfirmDelete}
            disabled={!canSubmit}
          >
            {deleting ? <Spinner size={14} /> : <Trash2 size={16} />}
            {deleteButtonLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function Logs() {
  const [page, setPage] = React.useState(1);
  const [limit, setLimit] = React.useState(25);
  const [search, setSearch] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [level, setLevel] = React.useState("");
  const [fromDate, setFromDate] = React.useState("");
  const [fromTime, setFromTime] = React.useState("");
  const [toDate, setToDate] = React.useState("");
  const [toTime, setToTime] = React.useState("");
  const [refresh, setRefresh] = React.useState(0);
  const [expandedRows, setExpandedRows] = React.useState<Record<number, boolean>>({});
  const [deleteModalOpen, setDeleteModalOpen] = React.useState(false);

  React.useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(handler);
  }, [search]);

  const filterRangeValues = React.useMemo<DateTimeRangeValues>(
    () => ({ fromDate, fromTime, toDate, toTime }),
    [fromDate, fromTime, toDate, toTime]
  );

  const rangeValidationError = React.useMemo(
    () => validateRangeValues(filterRangeValues, false),
    [filterRangeValues]
  );

  const queryParams = React.useMemo(() => {
    const params = new URLSearchParams();
    params.append("page", String(page));
    params.append("limit", String(limit));
    if (debouncedSearch) params.append("search", debouncedSearch);
    if (level) params.append("level", level);
    if (!rangeValidationError) {
      if (fromDate) params.append("fromDate", fromDate);
      if (fromTime && fromDate) params.append("fromTime", fromTime);
      if (toDate) params.append("toDate", toDate);
      if (toTime && toDate) params.append("toTime", toTime);
    }
    return params.toString();
  }, [page, limit, debouncedSearch, level, fromDate, fromTime, toDate, toTime, rangeValidationError]);

  const { data, error, loading } = useApi<LogsResponse>(`/api/logs?${queryParams}`, refresh);

  const toggleRow = (id: number, hasMetadata: boolean) => {
    if (!hasMetadata) return;
    setExpandedRows((prev) => ({
      ...prev,
      [id]: !prev[id]
    }));
  };

  const handleRefresh = () => {
    setRefresh((prev) => prev + 1);
  };

  const handleClearFilters = () => {
    setSearch("");
    setDebouncedSearch("");
    setLevel("");
    setFromDate("");
    setFromTime("");
    setToDate("");
    setToTime("");
    setPage(1);
  };

  const handleFromDateChange = (value: string) => {
    setFromDate(value);
    if (!value) setFromTime("");
    setPage(1);
  };

  const handleToDateChange = (value: string) => {
    setToDate(value);
    if (!value) setToTime("");
    setPage(1);
  };

  const handleDeleted = () => {
    setDeleteModalOpen(false);
    setExpandedRows({});
    setPage(1);
    setRefresh((prev) => prev + 1);
  };

  const hasFiltersActive =
    search !== "" || level !== "" || fromDate !== "" || fromTime !== "" || toDate !== "" || toTime !== "";
  const logsList = data?.rows ?? [];
  const total = data?.total ?? 0;
  const totalPages = data?.totalPages ?? 0;

  const getPageNumbers = () => {
    const pages: Array<number | string> = [];
    const maxVisible = 5;

    if (totalPages <= maxVisible) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);

      const start = Math.max(2, page - 1);
      const end = Math.min(totalPages - 1, page + 1);

      if (start > 2) {
        pages.push("...");
      }

      for (let i = start; i <= end; i++) {
        pages.push(i);
      }

      if (end < totalPages - 1) {
        pages.push("...");
      }

      pages.push(totalPages);
    }
    return pages;
  };

  return (
    <Page
      title="Logs"
      titleIcon={
        <button
          onClick={handleRefresh}
          className="help-icon-button"
          title="Refresh Logs"
          style={{ padding: "8px", margin: "0 0 0 12px" }}
        >
          <RefreshCw size={16} className={loading ? "refresh-spin" : ""} />
        </button>
      }
      actions={
        <button
          type="button"
          className="danger-button"
          onClick={() => setDeleteModalOpen(true)}
          disabled={!loading && !hasFiltersActive && total === 0}
          title={!hasFiltersActive && total === 0 ? "No logs available to delete" : "Delete logs by filter or delete all"}
        >
          <Trash2 size={16} />
          Delete Logs
        </button>
      }
    >
      <section className="panel" style={{ overflow: "visible" }}>
        <div className="toolbar" style={{ justifyContent: "space-between", marginBottom: "12px" }}>
          <div style={{ display: "flex", gap: "10px", flex: 1, minWidth: "280px", flexWrap: "wrap" }}>
            <div style={{ position: "relative", flex: 1, maxWidth: "340px" }}>
              <input
                placeholder="Search event or message..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ paddingLeft: "36px" }}
              />
              <span style={{ position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)", display: "flex", alignItems: "center" }}>
                <Search size={16} />
              </span>
            </div>
            <select
              value={level}
              onChange={(e) => { setLevel(e.target.value); setPage(1); }}
              style={{ maxWidth: "160px" }}
            >
              <option value="">All Levels</option>
              <option value="info">Info</option>
              <option value="warn">Warn</option>
              <option value="error">Error</option>
            </select>
          </div>
          <div>
            <select
              value={limit}
              onChange={(e) => { setLimit(Number(e.target.value)); setPage(1); }}
              style={{ width: "140px" }}
            >
              <option value="10">10 per page</option>
              <option value="25">25 per page</option>
              <option value="50">50 per page</option>
              <option value="100">100 per page</option>
            </select>
          </div>
        </div>

        <div className="activity-filter-bar" style={{ marginBottom: 0 }}>
          <label>
            <span>From date</span>
            <DateInput
              value={fromDate}
              onChange={handleFromDateChange}
              ariaLabel="From date"
            />
          </label>
          <label>
            <span>From time</span>
            <TimeInput
              value={fromTime}
              onChange={(val) => { setFromTime(val); setPage(1); }}
              disabled={!fromDate}
              title={!fromDate ? "Select a From date first" : undefined}
              ariaLabel="From time"
            />
          </label>
          <label>
            <span>To date</span>
            <DateInput
              value={toDate}
              onChange={handleToDateChange}
              ariaLabel="To date"
            />
          </label>
          <label>
            <span>To time</span>
            <TimeInput
              value={toTime}
              onChange={(val) => { setToTime(val); setPage(1); }}
              disabled={!toDate}
              title={!toDate ? "Select a To date first" : undefined}
              ariaLabel="To time"
            />
          </label>
          <div className="activity-filter-actions">
            {hasFiltersActive && (
              <button type="button" className="secondary" onClick={handleClearFilters}>
                Clear filters
              </button>
            )}
          </div>
        </div>

        {rangeValidationError && (
          <p className="error" style={{ margin: "12px 0 0", fontSize: "13px" }}>
            {rangeValidationError}
          </p>
        )}
      </section>

      {error && <p className="error" style={{ marginBottom: "18px" }}>{error}</p>}

      <section className="panel" style={{ position: "relative" }}>
        {loading && (
          <div style={{
            position: "absolute",
            top: 0, left: 0, right: 0, bottom: 0,
            background: "rgba(255, 255, 255, 0.15)",
            backdropFilter: "blur(1px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 5
          }}>
            <span style={{ fontSize: "14px", fontWeight: "600", color: "var(--primary)" }}>Loading logs...</span>
          </div>
        )}

        <table>
          <thead>
            <tr>
              <th style={{ width: "40px" }}></th>
              <th style={{ width: "100px" }}>Level</th>
              <th style={{ width: "200px" }}>Event</th>
              <th>Message</th>
              <th style={{ width: "220px" }}>Time</th>
            </tr>
          </thead>
          <tbody>
            {logsList.map((row) => {
              const hasMetadata = row.metadata && Object.keys(row.metadata).length > 0;
              const isExpanded = !!expandedRows[row.id];
              return (
                <React.Fragment key={row.id}>
                  <tr
                    className={hasMetadata ? "log-row-expandable" : ""}
                    onClick={() => toggleRow(row.id, hasMetadata)}
                  >
                    <td style={{ textAlign: "center" }}>
                      {hasMetadata && (
                        isExpanded ? <ChevronUp size={16} style={{ color: "var(--text-muted)" }} /> : <ChevronDown size={16} style={{ color: "var(--text-muted)" }} />
                      )}
                    </td>
                    <td>
                      <span className={`badge ${row.level}`}>
                        {row.level}
                      </span>
                    </td>
                    <td>
                      <span className="log-event-code">
                        {row.event}
                      </span>
                    </td>
                    <td style={{ fontWeight: hasMetadata ? "500" : "normal" }}>{row.message}</td>
                    <td style={{ color: "var(--text-muted)", fontSize: "13px" }}>
                      {new Date(row.createdAt).toLocaleString()}
                    </td>
                  </tr>
                  {hasMetadata && isExpanded && (
                    <tr className="metadata-row">
                      <td></td>
                      <td colSpan={4}>
                        <div className="metadata-container">
                          <div className="metadata-title">
                            <SlidersHorizontal size={12} /> Log Metadata Context Details
                          </div>
                          <pre className="metadata-pre">
                            {JSON.stringify(row.metadata, null, 2)}
                          </pre>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
            {logsList.length === 0 && !loading && (
              <tr>
                <td colSpan={5} style={{ textAlign: "center", color: "var(--text-muted)", padding: "28px" }}>
                  No logs found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      {totalPages > 1 && (
        <div className="pagination-container">
          <div className="pagination-info">
            Showing {((page - 1) * limit) + 1} to {Math.min(page * limit, total)} of {total} entries
          </div>
          <div className="pagination-buttons">
            <button
              className="pagination-btn inactive"
              disabled={page === 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </button>
            {getPageNumbers().map((p, idx) => {
              if (p === "...") {
                return (
                  <span key={`ellipsis-${idx}`} style={{ padding: "0 8px", color: "var(--text-muted)" }}>
                    ...
                  </span>
                );
              }
              const pageNum = p as number;
              return (
                <button
                  key={`page-${pageNum}`}
                  className={`pagination-btn ${page === pageNum ? "active" : "inactive"}`}
                  onClick={() => setPage(pageNum)}
                >
                  {pageNum}
                </button>
              );
            })}
            <button
              className="pagination-btn inactive"
              disabled={page === totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
            </button>
          </div>
        </div>
      )}

      <DeleteLogsModal
        isOpen={deleteModalOpen}
        initialRange={filterRangeValues}
        initialLevel={level}
        initialSearch={debouncedSearch}
        onClose={() => setDeleteModalOpen(false)}
        onDeleted={handleDeleted}
      />
    </Page>
  );
}
