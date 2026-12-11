import { cn } from "@/lib/utils";

// Generated illustrations for DEMO products only. They are deliberately abstract
// so they can never be mistaken for a photo of a real product.

const TINTS: Record<string, { body: string; accent: string; bg: string }> = {
  blush: { body: "#F4DDE3", accent: "#C87E91", bg: "#FBEFF2" },
  rose: { body: "#E9BFCB", accent: "#9E4F64", bg: "#F8E6EB" },
  sand: { body: "#EADFD7", accent: "#8C7466", bg: "#F6EFEA" },
  cream: { body: "#FFF4EA", accent: "#C8A68E", bg: "#FBF4EE" },
};

function Shape({ shape, body, accent }: { shape: string; body: string; accent: string }) {
  const stroke = { stroke: "#342B2B", strokeOpacity: 0.18, strokeWidth: 2 };
  switch (shape) {
    case "dropper":
      return (
        <g>
          <rect x="160" y="88" width="80" height="62" rx="10" fill={accent} />
          <rect x="182" y="40" width="36" height="56" rx="18" fill="#342B2B" opacity="0.85" />
          <rect x="140" y="146" width="120" height="224" rx="34" fill={body} {...stroke} />
          <rect x="164" y="232" width="72" height="76" rx="8" fill="#FFFFFF" opacity="0.75" />
        </g>
      );
    case "pump":
      return (
        <g>
          <path d="M176 70 h70 v16 h-30 v26 h-40 z" fill="#342B2B" opacity="0.85" />
          <rect x="182" y="110" width="36" height="34" rx="6" fill={accent} />
          <rect x="138" y="142" width="124" height="236" rx="28" fill={body} {...stroke} />
          <rect x="162" y="230" width="76" height="88" rx="8" fill="#FFFFFF" opacity="0.75" />
        </g>
      );
    case "jar":
      return (
        <g>
          <rect x="112" y="186" width="176" height="44" rx="14" fill={accent} />
          <rect x="104" y="224" width="192" height="140" rx="40" fill={body} {...stroke} />
          <rect x="150" y="268" width="100" height="54" rx="8" fill="#FFFFFF" opacity="0.75" />
        </g>
      );
    case "tube":
      return (
        <g>
          <path d="M146 92 h108 l-14 236 h-80 z" fill={body} {...stroke} />
          <rect x="138" y="80" width="124" height="18" rx="6" fill={body} {...stroke} />
          <rect x="164" y="326" width="72" height="52" rx="10" fill={accent} />
          <rect x="172" y="168" width="56" height="90" rx="8" fill="#FFFFFF" opacity="0.75" />
        </g>
      );
    case "set":
      return (
        <g>
          <rect x="88" y="150" width="224" height="210" rx="18" fill={body} {...stroke} />
          <rect x="88" y="150" width="224" height="46" rx="18" fill={accent} opacity="0.9" />
          <rect x="190" y="150" width="20" height="210" fill={accent} opacity="0.55" />
          <path d="M200 150 c-40 -50 -70 -20 -46 0 M200 150 c40 -50 70 -20 46 0" fill="none" stroke={accent} strokeWidth="8" strokeLinecap="round" />
        </g>
      );
    default: // bottle
      return (
        <g>
          <rect x="176" y="62" width="48" height="58" rx="8" fill={accent} />
          <rect x="142" y="116" width="116" height="262" rx="22" fill={body} {...stroke} />
          <rect x="164" y="214" width="72" height="96" rx="8" fill="#FFFFFF" opacity="0.75" />
        </g>
      );
  }
}

export function DemoVisual({ spec, uid, className }: { spec: string; uid: string; className?: string }) {
  const [, shape = "bottle", tintName = "blush"] = spec.split(":");
  const tint = TINTS[tintName] ?? TINTS.blush!;
  const gradientId = `g-${uid}`.replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <svg viewBox="0 0 400 500" className={cn("h-full w-full", className)} aria-hidden="true" preserveAspectRatio="xMidYMid slice">
      <defs>
        <radialGradient id={gradientId} cx="50%" cy="38%" r="70%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor={tint.bg} />
        </radialGradient>
      </defs>
      <rect width="400" height="500" fill={`url(#${gradientId})`} />
      <ellipse cx="200" cy="392" rx="130" ry="14" fill="#342B2B" opacity="0.06" />
      <Shape shape={shape} body={tint.body} accent={tint.accent} />
      <text x="200" y="440" textAnchor="middle" fontSize="13" letterSpacing="6" fill="#342B2B" opacity="0.35">
        SWEET WEB BEAUTY
      </text>
    </svg>
  );
}
