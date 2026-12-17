// Small shared UI components.
import type { Person } from "../sim/types";
import { C } from "./theme";

export function Portrait({ p, size = 44, ring }: { p: Person; size?: number; ring?: string }) {
  const L = p.look;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" style={{ flex: "none", borderRadius: size / 2, background: "#F3E6D6", boxShadow: ring ? `0 0 0 2px ${ring}` : undefined }}>
      <defs>
        <clipPath id={`pc-${p.id}-${size}`}>
          <circle cx="32" cy="32" r="32" />
        </clipPath>
      </defs>
      <g clipPath={`url(#pc-${p.id}-${size})`}>
        <rect width="64" height="64" fill={ring ? "#F7EADB" : "#F3E6D6"} />
        {L.hairStyle === 1 ? <path d="M14 30 Q12 54 20 60 L44 60 Q52 54 50 30 Z" fill={L.hair} /> : null}
        <path d="M10 64 Q12 46 32 45 Q52 46 54 64 Z" fill={L.shirt} />
        <path d="M26 46 L32 52 L38 46" fill="none" stroke="rgba(255,255,255,.35)" strokeWidth="2" />
        <rect x="27" y="37" width="10" height="10" rx="4" fill={L.skin} />
        <ellipse cx="32" cy="29" rx="13" ry="14.5" fill={L.skin} />
        <path d={L.hairStyle === 3 ? "M18 27 Q19 13 32 13 Q45 13 46 27 Q40 21 32 22 Q24 21 18 27 Z" : "M18.5 28 Q18 12 32 12 Q46 12 45.5 28 Q44 20 36 19 Q30 23 21 22 Q19 25 18.5 28 Z"} fill={L.hair} />
        {L.hairStyle === 2 ? <circle cx="32" cy="10" r="6" fill={L.hair} /> : null}
        <circle cx="27" cy="30" r="1.7" fill="#3B302A" />
        <circle cx="37" cy="30" r="1.7" fill="#3B302A" />
        <path d="M28.5 36 Q32 38.5 35.5 36" fill="none" stroke="#9A5B4A" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="23.5" cy="34" r="2.4" fill="rgba(215,124,100,.25)" />
        <circle cx="40.5" cy="34" r="2.4" fill="rgba(215,124,100,.25)" />
      </g>
    </svg>
  );
}

export function Meter({ value, color, width }: { value: number; color: string; width?: number }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className="meter" style={{ width }}>
      <i style={{ width: `${v}%`, background: v < 25 ? C.negative : color }} />
    </div>
  );
}

export function Ring({ value, color, icon, label }: { value: number; color: string; icon: string; label: string }) {
  const v = Math.max(0, Math.min(100, value));
  const r = 13;
  const c = 2 * Math.PI * r;
  const col = v < 20 ? C.negative : v < 40 ? C.opportunity : color;
  return (
    <div className="need" title={`${label}: ${Math.round(v)}%`} aria-label={`${label} ${Math.round(v)} percent`}>
      <svg viewBox="0 0 30 30" width="30" height="30">
        <circle cx="15" cy="15" r={r} fill="#FFFAF3" stroke={C.border} strokeWidth="3" />
        <circle cx="15" cy="15" r={r} fill="none" stroke={col} strokeWidth="3" strokeDasharray={`${(c * v) / 100} ${c}`} strokeLinecap="round" transform="rotate(-90 15 15)" />
      </svg>
      <span style={{ position: "relative", fontSize: 13 }}>{icon}</span>
    </div>
  );
}

// A tap on the world that opens a sheet is followed, on touch screens, by
// the browser's own click about 300 ms later, at the same spot. By then the
// sheet is there, and the click pressed whatever button had appeared under
// the finger. Sheets opened from the world ignore presses for a moment.
let guardUntil = 0;
export function guardSheet(ms = 380): void {
  guardUntil = Date.now() + ms;
}
function swallowGhost(e: { stopPropagation: () => void; preventDefault: () => void }): void {
  if (Date.now() < guardUntil) {
    e.stopPropagation();
    e.preventDefault();
  }
}

export function Sheet({ title, sub, onClose, children, accent }: { title: string; sub?: string; onClose: () => void; children: React.ReactNode; accent?: string }) {
  return (
    <div className="sheet-wrap" onClickCapture={swallowGhost} onPointerDown={(e) => e.target === e.currentTarget && Date.now() > guardUntil && onClose()}>
      <div className="sheet" role="dialog" aria-label={title} style={accent ? { borderTop: `4px solid ${accent}` } : undefined}>
        <div className="sheet-h">
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2>{title}</h2>
            {sub ? <div className="sub">{sub}</div> : null}
          </div>
          <button className="close" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="sheet-b">{children}</div>
      </div>
    </div>
  );
}

export function Stepper({ value, onChange, max }: { value: number; onChange: (v: number) => void; max: number }) {
  return (
    <div className="stepper">
      <button onClick={() => onChange(Math.max(0, value - 1))} aria-label="Fewer">−</button>
      <span>{value}</span>
      <button onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label="More">+</button>
    </div>
  );
}
