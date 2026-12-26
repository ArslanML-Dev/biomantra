// Thin line icons (inline SVG, 24x24 grid, stroke = currentColor).
import type { ReactNode } from "react";

/** Wrap path elements in a consistent stroked SVG. */
function Svg({ children, size = 24 }: { children: ReactNode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
  );
}

export const TodayIcon = () => <Svg><circle cx="12" cy="12" r="3" /><circle cx="12" cy="12" r="9" strokeDasharray="2.2 3.4" /></Svg>;
export const AirIcon = () => <Svg><path d="M3 8h11a3 3 0 1 0-3-3" /><path d="M3 12h16a3 3 0 1 1-3 3" /><path d="M3 16h7" /></Svg>;
export const ReportsIcon = () => <Svg><path d="M4 6h10M4 12h10M4 18h6M17 16l2 2 3-4" /></Svg>;
export const PointsIcon = () => <Svg><path d="M5 20v-7M12 20V5M19 20v-10" /></Svg>;
export const PersonIcon = () => <Svg><circle cx="12" cy="8" r="3.8" /><path d="M4.5 20c1-4 4-5.6 7.5-5.6s6.5 1.6 7.5 5.6" /></Svg>;
export const ModeIcon = () => <Svg><circle cx="12" cy="12" r="8" /><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" /></Svg>;
export const AskIcon = () => <Svg><path d="M4 5h16v11H11l-4.5 4v-4H4z" /><path d="M8.5 10.5h7" /></Svg>;
export const CameraIcon = () => <Svg><path d="M4 7.5h3.2L9 5h6l1.8 2.5H20v11.5H4z" /><circle cx="12" cy="13" r="3.6" /></Svg>;
export const ArrowIcon = () => <Svg size={20}><path d="M5 12h14M13 6l6 6-6 6" /></Svg>;
export const SendIcon = () => <Svg size={20}><path d="M4 12 20 4l-6 16-2.5-6.5z" /><path d="M11.5 13.5 20 4" /></Svg>;
export const CloseIcon = () => <Svg><path d="M6 6l12 12M18 6 6 18" /></Svg>;
export const CheckIcon = () => <Svg><path d="M5 12.5l4.5 4.5L19 7.5" /></Svg>;
export const PlanIcon = () => <Svg><path d="M4 6h16M4 12h16M4 18h16" opacity=".45" /><path d="M6 6h5M12 12h6M8 18h4" strokeWidth={4.4} /></Svg>;
export const SoundIcon = () => <Svg size={20}><path d="M4 10v4h3.5L12 18V6l-4.5 4z" /><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" /></Svg>;
