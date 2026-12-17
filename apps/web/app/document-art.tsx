export function DocumentArt() {
  return (
    <svg
      className="document-art"
      width="210"
      height="144"
      viewBox="0 0 210 144"
      aria-hidden="true"
      fill="none"
    >
      <defs>
        <linearGradient
          id="cover"
          x1="50"
          y1="62"
          x2="80"
          y2="125"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#6BA6FF" />
          <stop offset="1" stopColor="#2664E8" />
        </linearGradient>
        <linearGradient
          id="lens"
          x1="130"
          y1="64"
          x2="165"
          y2="112"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#fff" />
          <stop offset="1" stopColor="#C2E0FF" />
        </linearGradient>
      </defs>
      <g stroke="var(--line)" strokeWidth="2" strokeLinecap="round">
        <path d="M24 52h10m-5-5v10m139-36h8m-4-4v8M31 101h5m-2.5-2.5v5" />
        <path d="m44 19 5 6m-14 4 8 3m141 24 5-4" />
      </g>
      <path
        d="M43 56a8 8 0 0 1 8-8h33l12 9h53a7 7 0 0 1 7 7v50H49Z"
        fill="#2869EA"
        stroke="#215EDE"
        strokeWidth="2"
      />
      <g transform="rotate(-12 100 69)">
        <rect
          x="60"
          y="24"
          width="76"
          height="94"
          rx="6"
          fill="#D8E9FF"
          stroke="#91B9FC"
          strokeWidth="2"
        />
      </g>
      <g transform="rotate(7 109 66)">
        <path
          d="M77 16a6 6 0 0 1 6-6h47l20 20v80a6 6 0 0 1-6 6H83a6 6 0 0 1-6-6Z"
          fill="var(--paper)"
          stroke="#8AB5FD"
          strokeWidth="2"
        />
        <path
          d="M130 11v14a5 5 0 0 0 5 5h14"
          fill="#DEEBFF"
          stroke="#8AB5FD"
          strokeWidth="2"
        />
        <path
          d="M89 28h15m-15 12h44M89 52h12m22 0h14m-48 12h44"
          stroke="#A2BDE7"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <path stroke="var(--ink)" strokeWidth="7" d="M89 28h20m-4 24h16" />
      </g>
      <path
        d="M43 73a7 7 0 0 1 7-8h32l10 9h58a7 7 0 0 1 7 8l-6 35a9 9 0 0 1-9 8H59a9 9 0 0 1-9-8Z"
        fill="url(#cover)"
        stroke="#2665E8"
        strokeWidth="2"
      />
      <path
        d="M62 82h15"
        stroke="white"
        opacity=".85"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <g transform="rotate(-7 145 94)">
        <path
          d="m160 109 18 21"
          stroke="#163B83"
          strokeWidth="11"
          strokeLinecap="round"
        />
        <circle
          cx="144"
          cy="91"
          r="27"
          fill="url(#lens)"
          stroke="#163B83"
          strokeWidth="6"
        />
        <path
          d="M131 78a18 18 0 0 1 14-5"
          stroke="#fff"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <path
          d="M130 91h28"
          stroke="#205BEA"
          strokeWidth="8"
          strokeLinecap="round"
        />
        <path
          d="M136 102h16"
          stroke="#8EB5F8"
          strokeWidth="4"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}
