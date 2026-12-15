/* Line icons in the spirit of SF Symbols: 24-unit grid, one 1.8 stroke, round caps. */

const line = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

export function TodayIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line}>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3.5" />
      <path d="M3.5 9.8h17M8 3v3.6M16 3v3.6" />
      <circle cx="8.5" cy="14.5" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function AgendaIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line}>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3.5" />
      <path d="M3.5 9.8h17M8 3v3.6M16 3v3.6M7.5 13.5h9M7.5 16.8h5.5" />
    </svg>
  );
}

export function WeekIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line}>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3.5" />
      <path d="M3.5 9.8h17M8 3v3.6M16 3v3.6M7 15h10" />
    </svg>
  );
}

export function ListIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line}>
      <path d="M9 6.5h11M9 12h11M9 17.5h11" />
      <circle cx="4.75" cy="6.5" r="1.25" fill="currentColor" stroke="none" />
      <circle cx="4.75" cy="12" r="1.25" fill="currentColor" stroke="none" />
      <circle cx="4.75" cy="17.5" r="1.25" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function CaptureIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 8v8M8 12h8" />
    </svg>
  );
}

export function SettingsIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line}>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2.2" />
      <circle cx="9" cy="17" r="2.2" />
    </svg>
  );
}

export function BellIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line}>
      <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z" />
      <path d="M10 20.5a2.2 2.2 0 0 0 4 0" />
    </svg>
  );
}

export function ClockIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  );
}

export function GlobeIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.4 2.4 3.6 5.2 3.6 8.5s-1.2 6.1-3.6 8.5c-2.4-2.4-3.6-5.2-3.6-8.5s1.2-6.1 3.6-8.5z" />
    </svg>
  );
}

/** Empty completion circle for task rows (iOS Reminders style). */
export function Circle() {
  return (
    <svg className="dd-check" viewBox="0 0 24 24" width="24" height="24" aria-hidden fill="none" stroke="currentColor" strokeWidth={1.5}>
      <circle cx="12" cy="12" r="10.25" />
    </svg>
  );
}

export function TasksIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M8.3 12.3l2.5 2.4 4.9-5.2" />
    </svg>
  );
}

export function IdeaIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line}>
      <path d="M9.2 17.2h5.6M10 20.2h4" />
      <path d="M12 3.6a5.9 5.9 0 0 0-3.6 10.6c.6.5.9 1.1.9 1.8v.9h5.4V16c0-.7.3-1.3.9-1.8A5.9 5.9 0 0 0 12 3.6z" />
    </svg>
  );
}

export function BagIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line}>
      <path d="M5.2 8h13.6l-1 11.2a1.6 1.6 0 0 1-1.6 1.4H7.8a1.6 1.6 0 0 1-1.6-1.4z" />
      <path d="M9 10.5V7a3 3 0 0 1 6 0v3.5" />
    </svg>
  );
}

export function GiftIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line}>
      <rect x="3.8" y="8" width="16.4" height="4.2" rx="1.2" />
      <path d="M5.4 12.2v6.6a1.7 1.7 0 0 0 1.7 1.7h9.8a1.7 1.7 0 0 0 1.7-1.7v-6.6M12 8v12.5" />
      <path d="M12 8c-1-2.6-2.4-4-3.9-4a1.9 1.9 0 0 0 0 4M12 8c1-2.6 2.4-4 3.9-4a1.9 1.9 0 0 1 0 4" />
    </svg>
  );
}

export function BookIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line}>
      <path d="M12 6.4C10.3 5 8 4.4 4.6 4.5v13.9c3.4-.1 5.7.5 7.4 1.9 1.7-1.4 4-2 7.4-1.9V4.5C16 4.4 13.7 5 12 6.4z" />
      <path d="M12 6.4v13.9" />
    </svg>
  );
}

export function NoteIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line}>
      <path d="M6.6 3.8h7.6l4.2 4.2v10.4a1.8 1.8 0 0 1-1.8 1.8H6.6a1.8 1.8 0 0 1-1.8-1.8V5.6a1.8 1.8 0 0 1 1.8-1.8z" />
      <path d="M14 3.8V8h4.4M8.4 12.2h7.2M8.4 15.8h5" />
    </svg>
  );
}

export function LibraryIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line}>
      <path d="M5 4.5h3v15H5zM10 4.5h3v15h-3z" />
      <path d="M15.2 5.6l2.9-.8 3.1 14-2.9.8z" />
    </svg>
  );
}

export function FolderIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line}>
      <path d="M3.8 7.2a1.8 1.8 0 0 1 1.8-1.8h4.1l2 2.2h6.7a1.8 1.8 0 0 1 1.8 1.8v8.4a1.8 1.8 0 0 1-1.8 1.8H5.6a1.8 1.8 0 0 1-1.8-1.8z" />
      <path d="M3.8 10.2h16.4" />
    </svg>
  );
}

export function PersonIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line}>
      <circle cx="12" cy="8.2" r="3.7" />
      <path d="M4.8 20.2c.6-3.7 3.5-6 7.2-6s6.6 2.3 7.2 6" />
    </svg>
  );
}

export function TrayIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line}>
      <path d="M3.8 13.5l2.3-7.2A1.8 1.8 0 0 1 7.8 5h8.4a1.8 1.8 0 0 1 1.7 1.3l2.3 7.2v4.7a1.8 1.8 0 0 1-1.8 1.8H5.6a1.8 1.8 0 0 1-1.8-1.8z" />
      <path d="M3.8 13.5h4.5l1.2 2.2h5l1.2-2.2h4.5" />
    </svg>
  );
}

export function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line} strokeWidth={2}>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="M15 15l5 5" />
    </svg>
  );
}

export function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line} strokeWidth={2}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function SendIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line} strokeWidth={2.2}>
      <path d="M12 19V5M6 11l6-6 6 6" />
    </svg>
  );
}

export function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line} strokeWidth={2.2}>
      <path d="M6 12.5l4 3.8 8-8.6" />
    </svg>
  );
}

export function ArchiveIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line}>
      <rect x="3.5" y="4.5" width="17" height="4.5" rx="1.2" />
      <path d="M5 9v9.2A1.8 1.8 0 0 0 6.8 20h10.4a1.8 1.8 0 0 0 1.8-1.8V9M10 13h4" />
    </svg>
  );
}

export function ChevronLeftIcon() {
  return (
    <svg viewBox="0 0 12 20" aria-hidden {...line} strokeWidth={2.4}>
      <path d="M9.5 2L2 10l7.5 8" />
    </svg>
  );
}

export function ChevronRightIcon() {
  return (
    <svg viewBox="0 0 12 20" aria-hidden {...line} strokeWidth={2.4}>
      <path d="M2.5 2L10 10l-7.5 8" />
    </svg>
  );
}

export function CameraIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line}>
      <path d="M4.5 7.5h3l1.6-2.3h5.8l1.6 2.3h3a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18V9a1.5 1.5 0 0 1 1.5-1.5z" />
      <circle cx="12" cy="13" r="3.6" />
    </svg>
  );
}

export function PhotoIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="3" />
      <circle cx="9" cy="10" r="1.6" />
      <path d="M4 17l4.6-4.3 3.4 3 2.8-2.4L20 17.6" />
    </svg>
  );
}

export function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line} strokeWidth={2}>
      <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
    </svg>
  );
}

export function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line}>
      <path d="M4.5 6.5h15M9.5 6.5V4.8a.8.8 0 0 1 .8-.8h3.4a.8.8 0 0 1 .8.8v1.7M6.5 6.5l.9 12.2a1.5 1.5 0 0 0 1.5 1.3h6.2a1.5 1.5 0 0 0 1.5-1.3l.9-12.2M10 10.5v6M14 10.5v6" />
    </svg>
  );
}

/** Completion circle for task rows (iOS Reminders style); filled with a check once done. */
export function CheckCircle({ checked }: { checked: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden fill="none">
      <circle
        cx="12"
        cy="12"
        r="10.25"
        stroke="currentColor"
        strokeWidth={1.5}
        fill={checked ? 'currentColor' : 'none'}
      />
      {checked && (
        <path d="M7.4 12.4l3.1 3 6.1-6.6" stroke="var(--on-accent)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  );
}

/** Auto: the text is routed for Marc (the AI decides where it goes). */
export function AutoIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line}>
      <path d="M4 12h5.5c1.6 0 2.6-.6 3.5-1.9l1.4-2.2c.8-1.3 1.9-1.9 3.4-1.9H20M4 12h5.5c1.6 0 2.6.6 3.5 1.9l1.4 2.2c.8 1.3 1.9 1.9 3.4 1.9H20" />
      <path d="M17.5 3.6L20 6l-2.5 2.4M17.5 15.6L20 18l-2.5 2.4" />
    </svg>
  );
}

/** Trabajo (work area). */
export function BriefcaseIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line}>
      <rect x="3.5" y="7" width="17" height="12.5" rx="2.6" />
      <path d="M9 7V5.6A1.6 1.6 0 0 1 10.6 4h2.8A1.6 1.6 0 0 1 15 5.6V7M3.5 12.5h17" />
    </svg>
  );
}

/** Mover (file the item elsewhere): a folder with an arrow, like Mail's "Move". */
export function MoveIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line}>
      <path d="M3.5 7.2A1.7 1.7 0 0 1 5.2 5.5h3.9l2 2.2h7.7a1.7 1.7 0 0 1 1.7 1.7v8.4a1.7 1.7 0 0 1-1.7 1.7H5.2a1.7 1.7 0 0 1-1.7-1.7z" />
      <path d="M9.5 13.6h5.5M12.8 11.3l2.3 2.3-2.3 2.3" />
    </svg>
  );
}

/** Decisiones: a balance. */
export function ScaleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line}>
      <path d="M12 4v16M7.5 20h9M5 7h14" />
      <path d="M7 7l-3 6.2a3 3 0 0 0 6 0zM17 7l-3 6.2a3 3 0 0 0 6 0z" />
    </svg>
  );
}

/** Documentos: a page with a folded corner. */
export function DocIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line}>
      <path d="M6.5 3.8h7.6l4.4 4.4v11a1.6 1.6 0 0 1-1.6 1.6H6.5a1.6 1.6 0 0 1-1.6-1.6V5.4a1.6 1.6 0 0 1 1.6-1.6z" />
      <path d="M14 3.9v4.4h4.4M8.5 12.5h7M8.5 16h5" />
    </svg>
  );
}

/** Lugares: a map pin. */
export function PinIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line}>
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
      <circle cx="12" cy="10" r="2.4" />
    </svg>
  );
}

export function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...line}>
      <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" />
      <path d="M10 8.6v6.8l5.6-3.4z" />
    </svg>
  );
}

