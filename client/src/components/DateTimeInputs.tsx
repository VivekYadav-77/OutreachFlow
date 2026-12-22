import React from "react";
import { createPortal } from "react-dom";
import { Calendar, ChevronLeft, ChevronRight, Clock, X } from "lucide-react";

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December"
];
const QUICK_TIMES = ["00:00", "09:00", "12:00", "15:00", "18:00", "23:59"];

function pad2(value: number) {
  return String(value).padStart(2, "0");
}

function isValidYMD(year: number, monthIndex: number, day: number) {
  if (year < 1900 || year > 2100) return false;
  if (monthIndex < 0 || monthIndex > 11) return false;
  if (day < 1 || day > 31) return false;
  const date = new Date(year, monthIndex, day);
  return (
    date.getFullYear() === year &&
    date.getMonth() === monthIndex &&
    date.getDate() === day
  );
}

function isoToDisplayDate(iso: string): string {
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return "";
  return `${match[3]}-${match[2]}-${match[1]}`;
}

function parseDisplayOrIsoDate(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // YYYY-MM-DD
  let match = trimmed.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (isValidYMD(year, month - 1, day)) {
      return `${year}-${pad2(month)}-${pad2(day)}`;
    }
    return null;
  }

  // DD-MM-YYYY or DD/MM/YYYY
  match = trimmed.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (match) {
    const day = Number(match[1]);
    const month = Number(match[2]);
    const year = Number(match[3]);
    if (isValidYMD(year, month - 1, day)) {
      return `${year}-${pad2(month)}-${pad2(day)}`;
    }
    return null;
  }

  // Compact DDMMYYYY
  match = trimmed.match(/^(\d{2})(\d{2})(\d{4})$/);
  if (match) {
    const day = Number(match[1]);
    const month = Number(match[2]);
    const year = Number(match[3]);
    if (isValidYMD(year, month - 1, day)) {
      return `${year}-${pad2(month)}-${pad2(day)}`;
    }
    return null;
  }

  return null;
}

function formatDateTyping(raw: string, previous: string): string {
  // Allow users to delete separators naturally or type ISO YYYY-MM-DD directly
  if (raw.length < previous.length) return raw;
  if (/^\d{4}[-/.]/.test(raw)) return raw.slice(0, 10);

  const cleaned = raw.replace(/[^\d]/g, "").slice(0, 8);
  if (cleaned.length <= 2) return raw.endsWith("-") || raw.endsWith("/") ? `${cleaned}-` : cleaned;
  if (cleaned.length <= 4) {
    const base = `${cleaned.slice(0, 2)}-${cleaned.slice(2)}`;
    return raw.endsWith("-") || raw.endsWith("/") ? `${base}-` : base;
  }
  return `${cleaned.slice(0, 2)}-${cleaned.slice(2, 4)}-${cleaned.slice(4)}`;
}

function parseFlexibleTime(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // HH:mm or H:m
  let match = trimmed.match(/^(\d{1,2}):(\d{1,2})$/);
  if (match) {
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      return `${pad2(hour)}:${pad2(minute)}`;
    }
    return null;
  }

  // Compact HHmm (4 digits) or Hmm (3 digits)
  match = trimmed.match(/^(\d{3,4})$/);
  if (match) {
    const digits = match[1];
    const hour = Number(digits.slice(0, digits.length - 2));
    const minute = Number(digits.slice(-2));
    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      return `${pad2(hour)}:${pad2(minute)}`;
    }
    return null;
  }

  return null;
}

function formatTimeTyping(raw: string, previous: string): string {
  if (raw.length < previous.length) return raw;
  if (raw.includes(":")) {
    const parts = raw.replace(/[^\d:]/g, "").split(":");
    return `${(parts[0] ?? "").slice(0, 2)}:${(parts[1] ?? "").slice(0, 2)}`;
  }
  const digits = raw.replace(/[^\d]/g, "").slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}:${digits.slice(2)}`;
}

type PopoverPosition = {
  top: number;
  left: number;
  width: number;
};

function usePopoverPosition(
  open: boolean,
  anchorRef: React.RefObject<HTMLElement | null>,
  popoverWidth: number,
  popoverHeight: number
) {
  const [position, setPosition] = React.useState<PopoverPosition | null>(null);

  const update = React.useCallback(() => {
    const el = anchorRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const margin = 8;
    const spaceBelow = window.innerHeight - rect.bottom - margin;
    const spaceAbove = rect.top - margin;

    let top = rect.bottom + 6;
    if (spaceBelow < popoverHeight && spaceAbove > spaceBelow) {
      top = Math.max(margin, rect.top - popoverHeight - 6);
    }

    let left = rect.left;
    if (left + popoverWidth > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - popoverWidth - margin);
    }
    left = Math.max(margin, left);

    setPosition({ top, left, width: popoverWidth });
  }, [anchorRef, popoverWidth, popoverHeight]);

  React.useLayoutEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open, update]);

  return position;
}

function useDismissPopover(
  open: boolean,
  onClose: () => void,
  anchorRef: React.RefObject<HTMLElement | null>,
  popoverRef: React.RefObject<HTMLElement | null>
) {
  React.useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (anchorRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      onClose();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [open, onClose, anchorRef, popoverRef]);
}

function getCalendarDays(year: number, monthIndex: number) {
  const firstDayOfWeek = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const daysInPrevMonth = new Date(year, monthIndex, 0).getDate();

  const cells: Array<{ year: number; monthIndex: number; day: number; outside: boolean }> = [];

  for (let i = firstDayOfWeek - 1; i >= 0; i--) {
    const prevMonth = monthIndex === 0 ? 11 : monthIndex - 1;
    const prevYear = monthIndex === 0 ? year - 1 : year;
    cells.push({ year: prevYear, monthIndex: prevMonth, day: daysInPrevMonth - i, outside: true });
  }

  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({ year, monthIndex, day, outside: false });
  }

  const remaining = 42 - cells.length;
  for (let day = 1; day <= remaining; day++) {
    const nextMonth = monthIndex === 11 ? 0 : monthIndex + 1;
    const nextYear = monthIndex === 11 ? year + 1 : year;
    cells.push({ year: nextYear, monthIndex: nextMonth, day, outside: true });
  }

  return cells;
}

const YEAR_OPTIONS = (() => {
  const currentYear = new Date().getFullYear();
  const years: number[] = [];
  for (let y = currentYear - 10; y <= currentYear + 5; y++) years.push(y);
  return years;
})();

export function DateInput({
  value,
  onChange,
  disabled = false,
  placeholder = "dd-mm-yyyy",
  ariaLabel = "Date",
  id
}: {
  value: string;
  onChange: (nextIsoDate: string) => void;
  disabled?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  id?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState(() => isoToDisplayDate(value));
  const [isFocused, setIsFocused] = React.useState(false);

  const initialDate = React.useMemo(() => {
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (match) return { year: Number(match[1]), monthIndex: Number(match[2]) - 1 };
    const now = new Date();
    return { year: now.getFullYear(), monthIndex: now.getMonth() };
  }, [value]);

  const [viewYear, setViewYear] = React.useState(initialDate.year);
  const [viewMonth, setViewMonth] = React.useState(initialDate.monthIndex);

  const wrapperRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const popoverRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!isFocused) {
      setDraft(isoToDisplayDate(value));
    }
  }, [value, isFocused]);

  React.useEffect(() => {
    if (open) {
      setViewYear(initialDate.year);
      setViewMonth(initialDate.monthIndex);
    }
  }, [open, initialDate.year, initialDate.monthIndex]);

  React.useEffect(() => {
    if (disabled && open) setOpen(false);
  }, [disabled, open]);

  const closePopover = React.useCallback(() => setOpen(false), []);
  useDismissPopover(open, closePopover, wrapperRef, popoverRef);
  const position = usePopoverPosition(open, wrapperRef, 286, 332);

  const todayIso = React.useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  }, []);

  const cells = React.useMemo(() => getCalendarDays(viewYear, viewMonth), [viewYear, viewMonth]);

  const yearSelectOptions = React.useMemo(() => {
    if (YEAR_OPTIONS.includes(viewYear)) return YEAR_OPTIONS;
    return [...YEAR_OPTIONS, viewYear].sort((a, b) => a - b);
  }, [viewYear]);

  const handleTextChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const next = formatDateTyping(event.target.value, draft);
    setDraft(next);
    if (next.trim() === "") {
      if (value !== "") onChange("");
      return;
    }
    const parsed = parseDisplayOrIsoDate(next);
    if (parsed) {
      onChange(parsed);
      const [y, m] = parsed.split("-").map(Number);
      setViewYear(y);
      setViewMonth(m - 1);
    }
  };

  const commitDraft = () => {
    const trimmed = draft.trim();
    if (!trimmed) {
      if (value !== "") onChange("");
      setDraft("");
      return;
    }
    const parsed = parseDisplayOrIsoDate(trimmed);
    if (parsed) {
      onChange(parsed);
      setDraft(isoToDisplayDate(parsed));
    } else {
      setDraft(isoToDisplayDate(value));
    }
  };

  const handleSelectDay = (year: number, monthIndex: number, day: number) => {
    const iso = `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
    onChange(iso);
    setDraft(isoToDisplayDate(iso));
    setOpen(false);
    inputRef.current?.focus();
  };

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleClear = (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    onChange("");
    setDraft("");
    inputRef.current?.focus();
  };

  return (
    <div
      ref={wrapperRef}
      className={`dt-input-wrapper ${open ? "is-open" : ""} ${disabled ? "is-disabled" : ""}`}
    >
      <input
        ref={inputRef}
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        className="dt-text-input"
        value={draft}
        placeholder={placeholder}
        aria-label={ariaLabel}
        disabled={disabled}
        onFocus={() => {
          setIsFocused(true);
        }}
        onClick={() => {
          if (!disabled) setOpen(true);
        }}
        onChange={handleTextChange}
        onBlur={() => {
          setIsFocused(false);
          commitDraft();
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commitDraft();
            setOpen(false);
          } else if (event.key === "Tab") {
            setOpen(false);
          } else if (event.key === "ArrowDown" && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
      />
      <div className="dt-input-actions">
        {value && !disabled && (
          <button
            type="button"
            className="dt-icon-btn dt-clear-btn"
            aria-label="Clear date"
            title="Clear date"
            tabIndex={-1}
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleClear}
          >
            <X size={13} />
          </button>
        )}
        <button
          type="button"
          className="dt-icon-btn dt-trigger-btn"
          aria-label="Open calendar"
          aria-expanded={open}
          title="Open calendar"
          disabled={disabled}
          tabIndex={-1}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (disabled) return;
            setOpen((prev) => !prev);
            inputRef.current?.focus();
          }}
        >
          <Calendar size={15} />
        </button>
      </div>

      {open &&
        position &&
        createPortal(
          <div
            ref={popoverRef}
            className="dt-popover dt-calendar-popover"
            role="dialog"
            aria-label="Choose date"
            style={{ top: position.top, left: position.left, width: position.width }}
            onMouseDown={(e) => {
              // Keep focus on the text input except when interacting with month/year selects
              const target = e.target as HTMLElement;
              if (target.tagName !== "SELECT" && target.tagName !== "OPTION") {
                e.preventDefault();
              }
            }}
          >
            <div className="dt-cal-header">
              <button
                type="button"
                className="dt-nav-btn"
                aria-label="Previous month"
                onClick={goPrevMonth}
              >
                <ChevronLeft size={16} />
              </button>
              <div className="dt-cal-selects">
                <select
                  aria-label="Month"
                  value={viewMonth}
                  onChange={(e) => setViewMonth(Number(e.target.value))}
                >
                  {MONTHS.map((name, idx) => (
                    <option key={name} value={idx}>
                      {name.slice(0, 3)}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Year"
                  value={viewYear}
                  onChange={(e) => setViewYear(Number(e.target.value))}
                >
                  {yearSelectOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                className="dt-nav-btn"
                aria-label="Next month"
                onClick={goNextMonth}
              >
                <ChevronRight size={16} />
              </button>
            </div>

            <div className="dt-cal-weekdays">
              {WEEKDAYS.map((day) => (
                <span key={day}>{day}</span>
              ))}
            </div>

            <div className="dt-cal-grid">
              {cells.map((cell) => {
                const iso = `${cell.year}-${pad2(cell.monthIndex + 1)}-${pad2(cell.day)}`;
                const isSelected = iso === value;
                const isToday = iso === todayIso;
                return (
                  <button
                    key={iso}
                    type="button"
                    className={`dt-cal-day ${cell.outside ? "is-outside" : ""} ${isToday ? "is-today" : ""} ${isSelected ? "is-selected" : ""}`}
                    onClick={() => handleSelectDay(cell.year, cell.monthIndex, cell.day)}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>

            <div className="dt-popover-footer">
              <button
                type="button"
                className="dt-footer-btn"
                onClick={() => {
                  const now = new Date();
                  handleSelectDay(now.getFullYear(), now.getMonth(), now.getDate());
                }}
              >
                Today
              </button>
              <button
                type="button"
                className="dt-footer-btn is-muted"
                onClick={() => {
                  onChange("");
                  setDraft("");
                  setOpen(false);
                }}
              >
                Clear
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

const HOURS = Array.from({ length: 24 }, (_, i) => pad2(i));
const MINUTES = Array.from({ length: 60 }, (_, i) => pad2(i));

export function TimeInput({
  value,
  onChange,
  disabled = false,
  placeholder = "HH:mm",
  ariaLabel = "Time",
  title,
  id
}: {
  value: string;
  onChange: (nextTime: string) => void;
  disabled?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  title?: string;
  id?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState(value);
  const [isFocused, setIsFocused] = React.useState(false);

  const wrapperRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const popoverRef = React.useRef<HTMLDivElement>(null);
  const hoursListRef = React.useRef<HTMLDivElement>(null);
  const minutesListRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!isFocused) {
      setDraft(value);
    }
  }, [value, isFocused]);

  React.useEffect(() => {
    if (disabled && open) setOpen(false);
  }, [disabled, open]);

  const closePopover = React.useCallback(() => setOpen(false), []);
  useDismissPopover(open, closePopover, wrapperRef, popoverRef);
  const position = usePopoverPosition(open, wrapperRef, 236, 300);

  const [selectedHour, selectedMinute] = React.useMemo(() => {
    const match = value.match(/^(\d{2}):(\d{2})$/);
    if (match) return [match[1], match[2]];
    return ["", ""];
  }, [value]);

  React.useEffect(() => {
    if (!open || !position) return;
    const scrollToSelected = (container: HTMLDivElement | null, activeVal: string) => {
      if (!container || !activeVal) return;
      const btn = container.querySelector<HTMLButtonElement>(`[data-value="${activeVal}"]`);
      if (btn) {
        container.scrollTop = btn.offsetTop - container.clientHeight / 2 + btn.clientHeight / 2;
      }
    };
    scrollToSelected(hoursListRef.current, selectedHour);
    scrollToSelected(minutesListRef.current, selectedMinute);
  }, [open, position, selectedHour, selectedMinute]);

  const handleTextChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const next = formatTimeTyping(event.target.value, draft);
    setDraft(next);
    if (next.trim() === "") {
      if (value !== "") onChange("");
      return;
    }
    const parsed = parseFlexibleTime(next);
    if (parsed && next.length >= 4) {
      onChange(parsed);
    }
  };

  const commitDraft = () => {
    const trimmed = draft.trim();
    if (!trimmed) {
      if (value !== "") onChange("");
      setDraft("");
      return;
    }
    const parsed = parseFlexibleTime(trimmed);
    if (parsed) {
      onChange(parsed);
      setDraft(parsed);
    } else {
      setDraft(value);
    }
  };

  const pickHour = (hour: string) => {
    const nextMinute = selectedMinute || "00";
    const next = `${hour}:${nextMinute}`;
    onChange(next);
    setDraft(next);
  };

  const pickMinute = (minute: string) => {
    const nextHour = selectedHour || pad2(new Date().getHours());
    const next = `${nextHour}:${minute}`;
    onChange(next);
    setDraft(next);
  };

  const handleClear = (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    onChange("");
    setDraft("");
    inputRef.current?.focus();
  };

  return (
    <div
      ref={wrapperRef}
      title={title}
      className={`dt-input-wrapper ${open ? "is-open" : ""} ${disabled ? "is-disabled" : ""}`}
    >
      <input
        ref={inputRef}
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        className="dt-text-input"
        value={draft}
        placeholder={placeholder}
        aria-label={ariaLabel}
        disabled={disabled}
        onFocus={() => {
          setIsFocused(true);
        }}
        onClick={() => {
          if (!disabled) setOpen(true);
        }}
        onChange={handleTextChange}
        onBlur={() => {
          setIsFocused(false);
          commitDraft();
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commitDraft();
            setOpen(false);
          } else if (event.key === "Tab") {
            setOpen(false);
          } else if (event.key === "ArrowDown" && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
      />
      <div className="dt-input-actions">
        {value && !disabled && (
          <button
            type="button"
            className="dt-icon-btn dt-clear-btn"
            aria-label="Clear time"
            title="Clear time"
            tabIndex={-1}
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleClear}
          >
            <X size={13} />
          </button>
        )}
        <button
          type="button"
          className="dt-icon-btn dt-trigger-btn"
          aria-label="Open time picker"
          aria-expanded={open}
          title={title ?? "Open time picker"}
          disabled={disabled}
          tabIndex={-1}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (disabled) return;
            setOpen((prev) => !prev);
            inputRef.current?.focus();
          }}
        >
          <Clock size={15} />
        </button>
      </div>

      {open &&
        position &&
        createPortal(
          <div
            ref={popoverRef}
            className="dt-popover dt-time-popover"
            role="dialog"
            aria-label="Choose time"
            style={{ top: position.top, left: position.left, width: position.width }}
            onMouseDown={(e) => e.preventDefault()}
          >
            <div className="dt-time-quick">
              {QUICK_TIMES.map((time) => (
                <button
                  key={time}
                  type="button"
                  className={`dt-time-chip ${value === time ? "is-selected" : ""}`}
                  onClick={() => {
                    onChange(time);
                    setDraft(time);
                    setOpen(false);
                  }}
                >
                  {time}
                </button>
              ))}
            </div>

            <div className="dt-time-columns">
              <div className="dt-time-col">
                <span className="dt-time-col-label">Hour</span>
                <div ref={hoursListRef} className="dt-time-scroll">
                  {HOURS.map((hour) => (
                    <button
                      key={hour}
                      data-value={hour}
                      type="button"
                      className={`dt-time-option ${selectedHour === hour ? "is-selected" : ""}`}
                      onClick={() => pickHour(hour)}
                    >
                      {hour}
                    </button>
                  ))}
                </div>
              </div>
              <div className="dt-time-col">
                <span className="dt-time-col-label">Min</span>
                <div ref={minutesListRef} className="dt-time-scroll">
                  {MINUTES.map((minute) => (
                    <button
                      key={minute}
                      data-value={minute}
                      type="button"
                      className={`dt-time-option ${selectedMinute === minute ? "is-selected" : ""}`}
                      onClick={() => pickMinute(minute)}
                    >
                      {minute}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="dt-popover-footer">
              <button
                type="button"
                className="dt-footer-btn"
                onClick={() => {
                  const now = new Date();
                  const next = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
                  onChange(next);
                  setDraft(next);
                  setOpen(false);
                }}
              >
                Now
              </button>
              <button
                type="button"
                className="dt-footer-btn is-muted"
                onClick={() => {
                  onChange("");
                  setDraft("");
                  setOpen(false);
                }}
              >
                Clear
              </button>
              <button
                type="button"
                className="dt-footer-btn is-primary"
                onClick={() => setOpen(false)}
              >
                Done
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
