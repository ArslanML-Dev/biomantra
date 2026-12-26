// Two photos of the same spot on top of each other; drag the line to wipe from before to after.
import { useState } from "react";
import { uploadUrl, type Lang } from "../api";

export default function BeforeAfter({ before, after, lang }: { before: string; after: string; lang: Lang }) {
  const [at, setAt] = useState(50);
  const hi = lang === "hi";
  return (
    <div className="wipe" style={{ "--at": `${at}%` } as React.CSSProperties}>
      <img src={uploadUrl(after)} alt={hi ? "सफ़ाई के बाद" : "After the clean-up"} />
      <img src={uploadUrl(before)} alt={hi ? "सफ़ाई से पहले" : "Before the clean-up"} className="over" />
      <span aria-hidden="true">{hi ? "पहले" : "Before"}</span><span aria-hidden="true">{hi ? "बाद में" : "After"}</span>
      <i aria-hidden="true" />
      <input type="range" min={0} max={100} value={at} onChange={(e) => setAt(Number(e.target.value))}
        aria-label={hi ? "पहले और बाद की तुलना" : "Compare before and after"} aria-valuetext={hi ? `${at}% पहले की फ़ोटो` : `${at}% of the before photo`} />
    </div>
  );
}
