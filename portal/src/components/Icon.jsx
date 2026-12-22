/* 一套 16 格线条图标：线宽 1.5，圆头圆角。新图标也按这个画。 */
const PATHS = {
  compass: (
    <>
      <circle cx="8" cy="8" r="5.7" />
      <path d="m10.4 5.6-1.5 3.3-3.3 1.5 1.5-3.3z" />
    </>
  ),
  chat: <path d="M2.5 4.6c0-.9.7-1.6 1.6-1.6h7.8c.9 0 1.6.7 1.6 1.6v4.8c0 .9-.7 1.6-1.6 1.6H7.2L4.4 13.2V11h-.3c-.9 0-1.6-.7-1.6-1.6z" />,
  chart: <path d="M2.5 13.5h11M4.5 10.8V8M8 10.8V3.2M11.5 10.8V5.8" />,
  users: (
    <>
      <circle cx="6.2" cy="5.4" r="2.4" />
      <path d="M2 13.2c.4-2.3 2-3.5 4.2-3.5s3.8 1.2 4.2 3.5M10.6 3.3a2.3 2.3 0 0 1 0 4.2M12.2 10c1 .5 1.6 1.6 1.8 3.2" />
    </>
  ),
  apps: (
    <>
      <rect x="2.3" y="2.3" width="4.7" height="4.7" rx="1.3" />
      <rect x="9" y="2.3" width="4.7" height="4.7" rx="1.3" />
      <rect x="2.3" y="9" width="4.7" height="4.7" rx="1.3" />
      <rect x="9" y="9" width="4.7" height="4.7" rx="1.3" />
    </>
  ),
  lock: (
    <>
      <rect x="3" y="7" width="10" height="6.7" rx="1.7" />
      <path d="M5.3 7V5.1a2.7 2.7 0 0 1 5.4 0V7" />
    </>
  ),
  list: <path d="M3 4.2h10M3 8h10M3 11.8h6" />,
  search: (
    <>
      <circle cx="7" cy="7" r="4.3" />
      <path d="m10.3 10.3 3.2 3.2" />
    </>
  ),
  plus: <path d="M8 3.2v9.6M3.2 8h9.6" />,
  close: <path d="m4 4 8 8M12 4l-8 8" />,
  check: <path d="m3.2 8.4 3.1 3.1 6.5-7" />,
  down: <path d="m4 6 4 4 4-4" />,
  left: <path d="M10 3.5 5.5 8l4.5 4.5" />,
  right: <path d="M6 3.5 10.5 8 6 12.5" />,
  more: <path d="M3.5 8h.01M8 8h.01M12.5 8h.01" strokeWidth="2.2" />,
  edit: <path d="M3 13h2.4L13 5.4 10.6 3 3 10.6zM9 4.6 11.4 7" />,
  key: (
    <>
      <circle cx="5.4" cy="10.6" r="2.7" />
      <path d="m7.4 8.6 5.4-5.4M10.4 5.6l2 2" />
    </>
  ),
  shield: <path d="M8 2.2 13 4v4c0 3-2 4.9-5 5.8C5 12.9 3 11 3 8V4z" />,
  exit: <path d="M6.5 3H3v10h3.5M7 8h6.5M11 5.5 13.5 8 11 10.5" />,
  block: (
    <>
      <circle cx="8" cy="8" r="5.6" />
      <path d="m4.2 4.2 7.6 7.6" />
    </>
  ),
  trash: <path d="M3 4.7h10M6.2 4.7V3h3.6v1.7M4.3 4.7l.6 8.6h6.2l.6-8.6" />,
};

export default function Icon({ name, size = 16 }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 16 16"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}
