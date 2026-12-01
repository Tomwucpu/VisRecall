import type { MockArtKind, OcrBox } from "./mockData";

type ThumbArtProps = {
  art: MockArtKind;
  ocrBoxes?: readonly OcrBox[];
  showHighlights?: boolean;
};

/** 12 张演示素材的纯 SVG/CSS 矢量缩略图（随明暗主题令牌自动适配） */
export function ThumbArt({ art, ocrBoxes = [], showHighlights = false }: ThumbArtProps) {
  return (
    <div className={`mock-art mock-art-${art}`}>
      <svg viewBox="0 0 240 150" preserveAspectRatio="xMidYMid slice" focusable="false">
        {renderArt(art)}
      </svg>
      {showHighlights &&
        ocrBoxes.map((box, i) => (
          <span
            key={i}
            className="mock-ocr-box"
            style={{
              left: `${box.x}%`,
              top: `${box.y}%`,
              width: `${box.w}%`,
              height: `${box.h}%`,
            }}
          />
        ))}
    </div>
  );
}

function renderArt(art: MockArtKind) {
  switch (art) {
    case "orange-chart":
      return (
        <>
          <rect width="240" height="150" fill="var(--frame)" />
          <rect x="20" y="18" width="96" height="9" rx="3" fill="var(--ink)" fillOpacity="0.16" />
          <line x1="24" y1="122" x2="218" y2="122" stroke="var(--line-2)" strokeWidth="1" />
          <line x1="24" y1="92" x2="218" y2="92" stroke="var(--line)" strokeDasharray="3 3" />
          <line x1="24" y1="62" x2="218" y2="62" stroke="var(--line)" strokeDasharray="3 3" />
          <path
            d="M 28 112 L 66 102 L 104 94 L 142 74 L 178 52 L 212 44 L 212 122 L 28 122 Z"
            fill="var(--hue-ochre)"
            fillOpacity="0.18"
          />
          <path
            d="M 28 112 L 66 102 L 104 94 L 142 74 L 178 52 L 212 44"
            fill="none"
            stroke="var(--hue-ochre)"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="178" cy="52" r="4.5" fill="var(--hue-ochre)" />
          <rect x="150" y="34" width="54" height="18" rx="4" fill="var(--hue-ochre)" fillOpacity="0.2" />
          <text x="177" y="46" textAnchor="middle" fontSize="9.5" fontFamily="var(--mono)" fill="var(--hue-ochre)">
            +12.6%
          </text>
        </>
      );
    case "wechat-reimburse":
      return (
        <>
          <rect width="240" height="150" fill="var(--surface-2)" />
          <rect x="0" y="0" width="240" height="22" fill="var(--frame)" />
          <circle cx="24" cy="48" r="10" fill="var(--hue-jade)" fillOpacity="0.4" />
          <rect x="42" y="36" width="144" height="28" rx="6" fill="var(--surface)" stroke="var(--line)" />
          <rect x="52" y="45" width="102" height="5" rx="2" fill="var(--ink)" fillOpacity="0.35" />
          <rect x="52" y="54" width="76" height="4" rx="2" fill="var(--ink)" fillOpacity="0.18" />
          <rect x="64" y="76" width="132" height="28" rx="6" fill="var(--hue-jade)" fillOpacity="0.26" />
          <rect x="74" y="85" width="96" height="5" rx="2" fill="var(--ink)" fillOpacity="0.4" />
          <rect x="74" y="94" width="62" height="4" rx="2" fill="var(--ink)" fillOpacity="0.2" />
          <circle cx="212" cy="90" r="10" fill="var(--hue-slate)" fillOpacity="0.4" />
          <rect x="42" y="114" width="110" height="20" rx="5" fill="var(--surface)" stroke="var(--line)" />
          <text x="52" y="127" fontSize="8.5" fontFamily="var(--mono)" fill="var(--hue-jade)">
            PDF · invoice.pdf
          </text>
        </>
      );
    case "login-ui":
      return (
        <>
          <rect width="240" height="150" fill="var(--surface-2)" />
          <rect x="52" y="16" width="136" height="118" rx="9" fill="var(--frame)" stroke="var(--line-2)" />
          <rect x="108" y="28" width="24" height="10" rx="3" fill="var(--seal)" fillOpacity="0.75" />
          <rect x="82" y="44" width="76" height="6" rx="2" fill="var(--ink)" fillOpacity="0.35" />
          <rect x="68" y="60" width="104" height="16" rx="4" fill="var(--surface)" stroke="var(--line-2)" />
          <rect x="68" y="82" width="104" height="16" rx="4" fill="var(--surface)" stroke="var(--line-2)" />
          <rect x="68" y="104" width="104" height="18" rx="5" fill="var(--hue-slate)" />
        </>
      );
    case "whiteboard-formula":
      return (
        <>
          <rect width="240" height="150" fill="var(--frame)" />
          <rect x="10" y="10" width="220" height="130" rx="4" fill="none" stroke="var(--line-2)" strokeWidth="1.5" />
          <text x="26" y="54" fontSize="12" fontFamily="var(--display)" fill="var(--ink)" fillOpacity="0.82">
            Attention(Q, K, V) =
          </text>
          <text x="38" y="76" fontSize="11.5" fontFamily="var(--mono)" fill="var(--ink)" fillOpacity="0.76">
            softmax(QKᵀ / √dₖ) · V
          </text>
          <path d="M 30 92 Q 110 88 198 94" stroke="var(--seal)" strokeOpacity="0.45" strokeWidth="1.2" fill="none" />
          <text x="48" y="112" fontSize="10" fontFamily="var(--mono)" fill="var(--ink-2)">
            Var(q · k) = ∑ Var(qᵢkᵢ) = dₖ
          </text>
        </>
      );
    case "ablation-bars":
      return (
        <>
          <rect width="240" height="150" fill="var(--frame)" />
          <rect x="24" y="18" width="90" height="8" rx="3" fill="var(--ink)" fillOpacity="0.2" />
          <line x1="28" y1="124" x2="212" y2="124" stroke="var(--line-2)" />
          <rect x="46" y="78" width="32" height="46" rx="3" fill="var(--hue-ash)" fillOpacity="0.45" />
          <rect x="102" y="64" width="32" height="60" rx="3" fill="var(--hue-slate)" fillOpacity="0.55" />
          <rect x="158" y="38" width="32" height="86" rx="3" fill="var(--hue-ochre)" fillOpacity="0.85" />
          <text x="174" y="32" textAnchor="middle" fontSize="9.5" fontFamily="var(--mono)" fill="var(--hue-ochre)">
            0.84
          </text>
        </>
      );
    case "wechat-invoice":
      return (
        <>
          <rect width="240" height="150" fill="var(--surface-2)" />
          <rect x="26" y="20" width="188" height="110" rx="6" fill="var(--frame)" stroke="var(--line-2)" />
          <text x="42" y="44" fontSize="10" fontFamily="var(--mono)" fill="var(--ink-2)">
            G7308 · 08:15
          </text>
          <line x1="40" y1="54" x2="200" y2="54" stroke="var(--line)" strokeDasharray="4 3" />
          <rect x="42" y="66" width="84" height="7" rx="2" fill="var(--ink)" fillOpacity="0.3" />
          <rect x="42" y="80" width="60" height="5" rx="2" fill="var(--ink)" fillOpacity="0.16" />
          <text x="196" y="114" textAnchor="end" fontSize="13" fontFamily="var(--mono)" fill="var(--seal)">
            ¥73.00
          </text>
        </>
      );
    case "ink-tokens":
      return (
        <>
          <rect width="240" height="150" fill="var(--frame)" />
          <rect x="22" y="24" width="44" height="56" rx="6" fill="#eceae4" stroke="var(--line-2)" />
          <rect x="74" y="24" width="44" height="56" rx="6" fill="#151514" />
          <rect x="126" y="24" width="44" height="56" rx="6" fill="#a84236" />
          <rect x="178" y="24" width="40" height="56" rx="6" fill="#665470" />
          <rect x="22" y="96" width="132" height="7" rx="2" fill="var(--ink)" fillOpacity="0.28" />
          <rect x="22" y="110" width="94" height="5" rx="2" fill="var(--ink)" fillOpacity="0.16" />
        </>
      );
    case "rust-code":
      return (
        <>
          <rect width="240" height="150" fill="var(--surface-2)" />
          <text x="18" y="34" fontSize="9.5" fontFamily="var(--mono)" fill="var(--hue-indigo)">
            pub fn rrf_score(
          </text>
          <text x="28" y="52" fontSize="9.5" fontFamily="var(--mono)" fill="var(--ink-2)">
            rank: usize, w: f32
          </text>
          <text x="18" y="70" fontSize="9.5" fontFamily="var(--mono)" fill="var(--hue-indigo)">
            ) -&gt; f32 &#123;
          </text>
          <text x="28" y="90" fontSize="9.5" fontFamily="var(--mono)" fill="var(--seal)">
            w / (60.0 + rank as f32)
          </text>
          <text x="18" y="108" fontSize="9.5" fontFamily="var(--mono)" fill="var(--hue-indigo)">
            &#125;
          </text>
        </>
      );
    case "meeting-notes":
      return (
        <>
          <rect width="240" height="150" fill="var(--frame)" />
          <rect x="24" y="24" width="88" height="8" rx="2" fill="var(--ink)" fillOpacity="0.35" />
          <circle cx="28" cy="52" r="2.5" fill="var(--seal)" />
          <rect x="38" y="49" width="154" height="5" rx="2" fill="var(--ink)" fillOpacity="0.24" />
          <circle cx="28" cy="72" r="2.5" fill="var(--seal)" />
          <rect x="38" y="69" width="132" height="5" rx="2" fill="var(--ink)" fillOpacity="0.24" />
          <circle cx="28" cy="92" r="2.5" fill="var(--seal)" />
          <rect x="38" y="89" width="144" height="5" rx="2" fill="var(--ink)" fillOpacity="0.24" />
          <rect x="38" y="109" width="96" height="5" rx="2" fill="var(--ink)" fillOpacity="0.14" />
        </>
      );
    case "blue-memory":
      return (
        <>
          <rect width="240" height="150" fill="var(--frame)" />
          <line x1="24" y1="120" x2="216" y2="120" stroke="var(--line-2)" />
          <path
            d="M 28 42 L 76 44 L 116 48 L 132 104 L 174 108 L 212 108 L 212 120 L 28 120 Z"
            fill="var(--hue-slate)"
            fillOpacity="0.18"
          />
          <path
            d="M 28 42 L 76 44 L 116 48 L 132 104 L 174 108 L 212 108"
            fill="none"
            stroke="var(--hue-slate)"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <text x="168" y="96" fontSize="9.5" fontFamily="var(--mono)" fill="var(--hue-slate)">
            26.4 MB
          </text>
        </>
      );
    case "login-dark":
      return (
        <>
          <rect width="240" height="150" fill="#141414" />
          <rect x="52" y="18" width="136" height="114" rx="9" fill="#1e1e1e" stroke="rgba(255,255,255,0.14)" />
          <rect x="108" y="30" width="24" height="9" rx="3" fill="#c96154" />
          <rect x="68" y="54" width="104" height="16" rx="4" fill="#2b2b2b" />
          <rect x="68" y="76" width="104" height="16" rx="4" fill="#2b2b2b" />
          <rect x="68" y="100" width="104" height="18" rx="5" fill="#f2f2ee" />
        </>
      );
    case "paper-arch":
      return (
        <>
          <rect width="240" height="150" fill="var(--frame)" />
          <rect x="18" y="48" width="46" height="24" rx="4" fill="var(--surface-2)" stroke="var(--line-2)" />
          <rect x="18" y="84" width="46" height="24" rx="4" fill="var(--surface-2)" stroke="var(--line-2)" />
          <rect x="96" y="64" width="52" height="28" rx="5" fill="var(--hue-jade)" fillOpacity="0.22" stroke="var(--hue-jade)" />
          <rect x="176" y="64" width="46" height="28" rx="5" fill="var(--seal)" fillOpacity="0.16" stroke="var(--seal)" />
          <path d="M 64 60 L 96 74 M 64 96 L 96 82 M 148 78 L 176 78" stroke="var(--ink-3)" strokeWidth="1.4" />
        </>
      );
  }
}
