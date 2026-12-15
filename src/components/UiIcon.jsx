// Small, dependable vector icons for shared navigation and management controls.
export default function UiIcon({ name, className = "" }) {
  const paths = {
    back: <><path d="m12 5-7 7 7 7" /><path d="M5 12h14" /></>,
    chevron: <path d="m9 6 6 6-6 6" />,
    refresh: <><path d="M20 11a8 8 0 0 0-14-5L3 9m0-5v5h5" /><path d="M4 13a8 8 0 0 0 14 5l3-3m0 5v-5h-5" /></>,
    monitor: <><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M12 17v4M8 21h8" /></>,
    mobile: <><rect x="7" y="2" width="10" height="20" rx="2" /><path d="M11 18h2" /></>,
    device: <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M8 9h8M8 13h5" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    trophy: <><path d="M8 3h8v6a4 4 0 0 1-8 0V3ZM8 5H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4M12 13v5m-4 3v-3h8v3Z" /></>,
    users: <><circle cx="9" cy="7" r="3" /><path d="M3 20v-3a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v3M17 4a3 3 0 0 1 0 6m1 3a5 5 0 0 1 3 4v3" /></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4m10-4v4M3 10h18m-9 3v5m-2.5-2.5h5" /></>,
    scoreboard: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M12 4v16M6 8h3v8H6Zm9 0h3v8h-3Z" /></>,
    shield: <><path d="m12 3 8 3v6c0 4-4 7-8 9-4-2-8-5-8-9V6Z" /><path d="m8 12 3 3 5-6" /></>,
    chart: <><path d="M4 4v16h16M8 16v-4m5 4V7m5 9V4" /></>,
    history: <><path d="M3 12a9 9 0 1 1 3 7M3 5v7h7m2-5v5l4 2" /></>,
    archive: <><rect x="3" y="3" width="18" height="5" rx="1" /><path d="M5 8v13h14V8m-9 4h4" /></>,
    book: <><path d="M12 5v15M12 5C9 3 5 3 2 4v15c3-1 7-1 10 1 3-2 7-2 10-1V4c-3-1-7-1-10 1Z" /><path d="M5 8h4m6 0h4M5 12h4m6 0h4" /></>,
    user: <><circle cx="12" cy="7" r="4" /><path d="M4 21v-2a8 8 0 0 1 16 0v2" /></>,
    logout: <><path d="M10 4H5v16h5m3-12 4 4-4 4m-3-4h11" /></>,
  };
  return <svg className={`ui-icon ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{paths[name] || paths.device}</svg>;
}
