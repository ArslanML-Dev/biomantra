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
export const TreeIcon = () => <Svg><path d="M12 21v-9M12 16l-3-2.500M12 14.500l3-2.500" /><path d="M8 17.500A4.500 4.500 0 0 1 5.500 9.600 6.500 6.500 0 0 1 18.200 9 4.400 4.400 0 0 1 16.500 17.500" /></Svg>;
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
export const MicIcon = () => <Svg size={22}><rect x="9" y="3.5" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" /></Svg>;
export const SearchIcon = () => <Svg><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></Svg>;
export const RouteIcon = () => <Svg><circle cx="6" cy="18.5" r="2.2" /><circle cx="18" cy="5.5" r="2.2" /><path d="M8.2 18.5H15a3.2 3.2 0 0 0 0-6.4H9a3.2 3.2 0 0 1 0-6.6h6.8" /></Svg>;
export const LungsIcon = () => <Svg><path d="M12 4v8.5M12 10.5l-3.2 2M12 10.5l3.2 2" /><path d="M9 7.5c-2.6.3-5 5-5 9.6 0 1.8.9 2.7 2.3 2.4l1.6-.4c1-.3 1.6-1 1.6-2zM15 7.5c2.6.3 5 5 5 9.6 0 1.8-.9 2.7-2.3 2.4l-1.6-.4c-1-.3-1.6-1-1.6-2z" /></Svg>;
export const SmokeIcon = () => <Svg><path d="M4 20h16M6.5 20l1.8-5h7.4l1.8 5" /><path d="M10 12c-1.8-1.6 1-2.8 0-4.6S10.6 4.6 11 3.5M14.5 12c-1.4-1.4.9-2.4 0-4" /></Svg>;
export const StormIcon = () => <Svg><path d="M7 15.500a4 4 0 0 1-.4-8A5.500 5.500 0 0 1 17 8.600a3.500 3.500 0 0 1 .5 6.900" /><path d="M12.500 11l-2.500 4.500h4L11.500 20" /></Svg>;
export const RoofIcon = () => <Svg><path d="M3 12.500 12 5l9 7.500M6 10.500V20h12v-9.500" /><path d="M12 11.500c1.500 1.800 2.200 2.800 2.200 3.900a2.200 2.200 0 0 1-4.400 0c0-1.100.7-2.100 2.200-3.900z" /></Svg>;
export const PlaceIcon = () => <Svg><path d="M12 21c4.4-4.6 6.6-8 6.6-11a6.6 6.6 0 1 0-13.2 0c0 3 2.2 6.4 6.6 11z" /><path d="M12 7.2v5.2M9.4 9.8h5.2" /></Svg>;
export const LocateIcon = () => <Svg><circle cx="12" cy="12" r="6.500" /><circle cx="12" cy="12" r="2" fill="currentColor" /><path d="M12 2.500v3M12 18.500v3M2.500 12h3M18.500 12h3" /></Svg>;
export const BackIcon = () => <Svg><path d="M20 12H4.500M11 5.500 4.500 12l6.500 6.500" /></Svg>;
export const BookIcon = () => <Svg><path d="M12 6.500C10 5 7 4.500 3.500 4.700V18.500C7 18.300 10 18.800 12 20.300c2-1.500 5-2 8.500-1.800V4.700C17 4.500 14 5 12 6.500zM12 6.500v13.800" /></Svg>;
export const EyeIcon = () => <Svg><path d="M2.500 12C6 6 18 6 21.500 12 18 18 6 18 2.500 12z" /><circle cx="12" cy="12" r="2.800" /></Svg>;
export const RetakeIcon = () => <Svg><path d="M18.800 14.500a7.200 7.200 0 1 1-1.200-7.400" /><path d="M18.800 3.500v4.300h-4.300" /></Svg>;
export const NoPlaceIcon = () => <Svg><path d="M12 21c4.400-4.600 6.600-8 6.600-11a6.600 6.600 0 1 0-13.200 0c0 3 2.200 6.400 6.600 11z" /><path d="M9.700 7.700l4.600 4.600M14.300 7.700l-4.600 4.600" /></Svg>;
export const MaskIcon = () => <Svg><path d="M5 9.500c3-.5 5-1.500 7-2.700 2 1.200 4 2.200 7 2.700v4c0 3.200-3 5.500-7 5.700-4-.2-7-2.500-7-5.700zM5 10.500C3 10.300 2 11 2.300 12.500S4 15 5.400 15M19 10.500c2-.2 3 .5 2.700 2S20 15 18.600 15M8.500 12.500c2.300-.6 4.700-.6 7 0M8.500 15.300c2.300-.6 4.700-.6 7 0" /></Svg>;
export const HomeIcon = () => <Svg><path d="M4 11.500 12 4.500l8 7V20h-5.500v-5.500h-5V20H4z" /></Svg>;
export const PeopleIcon = () => <Svg><circle cx="9" cy="8.500" r="3.200" /><path d="M3 19.500c.6-3.600 3-5.200 6-5.200s5.400 1.600 6 5.200M15.500 5.600a3.200 3.200 0 0 1 0 5.800M17 14.600c2.200.5 3.600 2 4 4.900" /></Svg>;
export const IndiaIcon = () => <Svg><path d="M4 7l5-2.5 6 2.5 5-2.5V17l-5 2.5L9 17l-5 2.5z" /><path d="M9 4.5V17M15 7v12.5" /></Svg>;
export const PlayIcon = () => <Svg size={22}><path d="M8 5.5v13l10.5-6.5z" fill="currentColor" /></Svg>;
export const PauseIcon = () => <Svg size={22}><path d="M8.5 6v12M15.5 6v12" strokeWidth={3.4} /></Svg>;
export const ShareIcon = () => <Svg size={20}><path d="M12 15V4M8 7.5L12 3.5l4 4M5 12.5V20h14v-7.5" /></Svg>;
export const PhoneIcon = () => <Svg><path d="M5 4h4l1.6 4.4-2.2 1.7a12 12 0 0 0 5.5 5.5l1.7-2.2L20 15v4a1.6 1.6 0 0 1-1.7 1.6C10.600 20.200 3.800 13.400 3.400 5.700A1.600 1.600 0 0 1 5 4z" /></Svg>;
