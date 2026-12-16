// "How Bio Mantra works": a 3-scene animated explainer (air → act → map heals) that loops on the homepage.
import { useEffect, useState } from "react";
import type { Lang } from "../api";

const STEP_MS = 4500;
const STEPS: { title: [string, string]; caption: [string, string] }[] = [
  { title: ["Read the air", "हवा पढ़ें"],
    caption: ["A LightGBM model forecasts tomorrow's PM2.5 for campus and says why in one line: wind, humidity, smog season.",
      "LightGBM मॉडल कल का PM2.5 बताता है और एक लाइन में कारण भी: हवा, नमी, स्मॉग का मौसम।"] },
  { title: ["Act, on camera", "कैमरे पर कदम"],
    caption: ["Plant a sapling, segregate waste or clean a spot. A live photo + GPS passes a fraud gate, then YOLO checks it.",
      "पौधा लगाएँ, कचरा अलग करें या जगह साफ़ करें। लाइव फ़ोटो + GPS की जाँच, फिर YOLO पुष्टि करता है।"] },
  { title: ["Watch it heal", "बदलाव देखें"],
    caption: ["Verified dumping reports become red pins. A verified clean-up turns them green, and your campus climbs the board.",
      "सत्यापित कचरा रिपोर्ट लाल पिन बनती है। सत्यापित सफ़ाई उसे हरा करती है और आपका कैंपस आगे बढ़ता है।"] },
];

function AirScene() {
  return (
    <g>
      <circle cx="292" cy="44" r="22" fill="#f2c14e" opacity=".85" />
      {[30, 70, 110].map((y, i) => <path key={y} className="wind" d={`M-20 ${y} C80 ${y - 14} 160 ${y + 14} 380 ${y - 6}`} stroke="#fff" strokeWidth="2.5" fill="none" style={{ animationDelay: `${i * 0.6}s` }} />)}
      <path d="M0 190 L0 132 L28 132 L28 108 L52 108 L52 140 L78 140 L78 96 L104 96 L104 128 L132 128 L132 116 L160 116 L160 150 L360 150 L360 190Z" fill="#9fb7a8" opacity=".7" />
      <path d="M0 190 C70 150 140 172 210 156 C280 140 320 160 360 150 L360 190Z" fill="#3b7843" />
      <g className="float">
        <rect x="196" y="74" width="130" height="58" rx="16" fill="#1f3a2a" />
        <text x="212" y="108" fontFamily="var(--serif)" fontSize="26" fontWeight="600" fill="#f6f1e3">104</text>
        <text x="262" y="100" fontSize="10" fill="#bcd96f" fontWeight="700">PM2.5</text>
        <text x="262" y="114" fontSize="10" fill="#f6f1e3">Poor · tmrw</text>
      </g>
      {Array.from({ length: 14 }, (_, i) => <circle key={i} cx={(i * 47) % 340 + 10} cy={(i * 31) % 90 + 20} r={i % 3 + 1.5} fill="#7a6a55" opacity=".25" />)}
    </g>
  );
}

function ActScene() {
  return (
    <g>
      <path d="M0 190 C90 160 200 176 360 158 L360 190Z" fill="#3b7843" />
      <rect x="128" y="18" width="104" height="160" rx="18" fill="#1f3a2a" />
      <rect x="136" y="30" width="88" height="128" rx="10" fill="#eef0e2" />
      <path d="M136 140 C160 132 200 134 224 140 L224 158 L136 158Z" fill="#8a6a45" />
      <g className="rise">
        <path d="M180 140 L180 96" stroke="#3b7843" strokeWidth="3.5" strokeLinecap="round" />
        <path className="sway" d="M180 106 C162 104 154 92 156 80 C170 82 180 92 180 106Z" fill="#7fb04f" />
        <path className="sway" d="M180 98 C196 94 204 82 202 70 C188 72 180 84 180 98Z" fill="#bcd96f" style={{ animationDelay: ".4s" }} />
      </g>
      <rect className="flash" x="136" y="30" width="88" height="128" rx="10" fill="#fff" />
      <g className="float"><rect x="244" y="44" width="70" height="30" rx="15" fill="#bcd96f" /><text x="258" y="64" fontWeight="800" fontSize="14" fill="#1f3a2a">+4 pts</text></g>
      <g className="float" style={{ animationDelay: "1s" }}><rect x="40" y="70" width="78" height="26" rx="13" fill="#fbf8f0" /><text x="50" y="88" fontSize="11" fontWeight="700" fill="#3b7843">✓ GPS · time</text></g>
    </g>
  );
}

function MapScene() {
  return (
    <g>
      <rect width="360" height="190" fill="#e9eedf" />
      <path d="M-10 150 C60 120 120 140 180 100 C240 60 300 80 370 40" stroke="#fbf8f0" strokeWidth="14" fill="none" />
      <path d="M40 -10 C60 60 40 120 90 200" stroke="#fbf8f0" strokeWidth="10" fill="none" />
      <path d="M210 0 C230 50 280 70 290 200" stroke="#d7e7e1" strokeWidth="18" fill="none" opacity=".9" />
      {[[70, 40], [130, 150], [320, 130]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="18" fill="#7fb04f" opacity=".35" />)}
      <g className="float">
        <path className="pinswap" d="M172 52 C156 52 146 64 146 77 C146 96 172 118 172 118 C172 118 198 96 198 77 C198 64 188 52 172 52Z" />
        <circle cx="172" cy="77" r="8" fill="#fbf8f0" />
      </g>
      <ellipse cx="172" cy="124" rx="14" ry="4" fill="#1f3a2a" opacity=".15" />
      <g className="float" style={{ animationDelay: ".6s" }}><rect x="222" y="24" width="112" height="30" rx="15" fill="#1f3a2a" /><text x="236" y="44" fontSize="12" fontWeight="700" fill="#bcd96f">Hotspot cleaned</text></g>
    </g>
  );
}

const SCENES = [AirScene, ActScene, MapScene];

export default function Explainer({ lang }: { lang: Lang }) {
  const [step, setStep] = useState(0);
  const [paused, setPaused] = useState(false);
  const i = lang === "hi" ? 1 : 0;
  useEffect(() => {
    if (paused) return;
    const id = setTimeout(() => setStep((s) => (s + 1) % STEPS.length), STEP_MS);
    return () => clearTimeout(id);
  }, [step, paused]);

  return (
    <section className="card explainer" aria-label={lang === "hi" ? "बायो मंत्र कैसे काम करता है" : "How Bio Mantra works"}
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <div className="eyebrow">{lang === "hi" ? "यह कैसे काम करता है · 15 सेकंड" : "How it works · 15 seconds"}</div>
      <div className="stage">
        <svg viewBox="0 0 360 190" preserveAspectRatio="xMidYMid slice" role="img" aria-label={STEPS[step].title[i]}>
          {SCENES.map((Scene, k) => <g key={k} className={k === step ? "scene on" : "scene"}>{k === step && <Scene />}</g>)}
        </svg>
      </div>
      <div className="steps" role="tablist">
        {STEPS.map((s, k) => (
          <button key={k} role="tab" aria-selected={k === step} className={k === step ? "on" : k < step ? "done" : ""}
            style={{ "--t": `${STEP_MS}ms` } as React.CSSProperties} onClick={() => setStep(k)}>
            <i><b key={`${step}-${paused}`} style={paused && k === step ? { animationPlayState: "paused" } : undefined} /></i>{k + 1}. {s.title[i]}
          </button>
        ))}
      </div>
      <p className="caption" aria-live="polite">{STEPS[step].caption[i]}</p>
    </section>
  );
}
