import Link from "next/link";

export function Brand({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="brand" aria-label="初衡 CHUHENG 首页">
      <svg className="brand-mark" viewBox="0 0 40 40" aria-hidden="true">
        <circle cx="20" cy="20" r="19" fill="#173F35" />
        <path
          d="M10.8 22.6c1.4-6.6 6.7-10.9 17-11.9-.5 8.8-4.7 15.1-12.9 16.5-2.1.3-3.8-.8-4.1-4.6Z"
          fill="#F7F3EC"
        />
        <path
          d="M13.5 26.6c3.5-4.6 8.1-7.9 13.5-9.8"
          fill="none"
          stroke="#173F35"
          strokeLinecap="round"
          strokeWidth="1.4"
        />
        <circle cx="28.2" cy="13.4" r="2.1" fill="#E9A178" />
      </svg>
      <span className="brand-words">
        <span className="brand-cn">初衡</span>
        <span className="brand-en">CHUHENG</span>
      </span>
    </Link>
  );
}
