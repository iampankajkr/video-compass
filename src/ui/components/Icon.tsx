const PATHS = {
  library: 'M5 4h4v16H5zM11 4h4v16h-4zM17.2 5l3.3-.8 2 14.6-3.3.8z',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
  back: 'M14.5 5.5 8 12l6.5 6.5',
  copy: 'M9 9h10v11H9zM5 15V4h10',
  download: 'M12 4v11M7.5 11 12 15.5 16.5 11M5 20h14',
  redo: 'M19 12a7 7 0 1 1-2-4.9M19 4v4.5h-4.5',
  send: 'M12 19V5M6 11l6-6 6 6',
  trash: 'M5 7h14M9.5 7V4.5h5V7M7 7l1 13h8l1-13',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20 20',
  close: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  expand: 'M13 4h7v7M20 4l-8 8M10 5H4v15h15v-6',
  check: 'M5 12.5 10 17.5 19 7',
} as const;

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
