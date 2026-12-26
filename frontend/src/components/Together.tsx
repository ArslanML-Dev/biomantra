// What people can do about a report together: say they see it too, follow it, and join a clean-up day.
import { dateTime } from "../air";
import type { Hotspot, Lang } from "../api";
import { useMarks } from "../marks";
import { calendarLink } from "../plan";
import Heart from "./Heart";
import { placeName } from "./ReportSteps";

/** "4 people reported this", counting the person who sent the photo. */
export const seenText = (h: Hotspot, hi: boolean): string =>
  h.seen ? (hi ? `${h.seen + 1} लोगों ने बताया` : `${h.seen + 1} people reported this`) : hi ? "1 व्यक्ति ने बताया" : "1 person reported this";

export default function Together({ spot, lang }: { spot: Hotspot; lang: Lang }) {
  const { mine, toggle, join } = useMarks();
  const hi = lang === "hi";
  const own = mine.marks[spot.id] ?? [], sent = mine.sent.includes(spot.id);
  const waste = (spot.kind ?? "waste") === "waste";
  const drive = spot.drive, coming = !!drive && mine.drives.includes(drive.id);
  return (
    <>
      {drive && (
        <div className="drive">
          <h3>{hi ? "सफ़ाई का दिन" : "Clean-up day"}: {dateTime(drive.starts_at, lang)}</h3>
          <p>{drive.note && `${drive.note}. `}{drive.going ? (hi ? `${drive.going} लोग आ रहे हैं।` : drive.going === 1 ? "1 person is coming." : `${drive.going} people are coming.`) : hi ? "पहले आप आएँ।" : "Be the first to join."}</p>
          <div className="row">
            <button className={coming ? "btn quiet" : "btn"} aria-pressed={coming} onClick={() => void join(spot)}>{coming ? (hi ? "मैं आ रहा/रही हूँ ✓" : "You're coming ✓") : hi ? "मैं आऊँगा/आऊँगी" : "I'll come"}</button>
            <a className="plain" target="_blank" rel="noreferrer" href={calendarLink(hi ? `सफ़ाई: ${placeName(spot, lang)}` : `Clean-up: ${placeName(spot, lang)}`, new Date(drive.starts_at), 120, drive.note ?? "", `${spot.lat},${spot.lon}`)}>{hi ? "कैलेंडर में रखें" : "Add to calendar"}</a>
          </div>
        </div>
      )}
      <p className="count" key={`${spot.seen}-${spot.dirty_again}`}>{spot.open ? seenText(spot, hi)
        : spot.dirty_again && !waste ? (hi ? `${spot.dirty_again} लोगों ने कहा कि समस्या फिर है` : `${spot.dirty_again} ${spot.dirty_again === 1 ? "person says" : "people say"} it is back`)
        : spot.dirty_again ? (hi ? `${spot.dirty_again} लोगों ने कहा कि यहाँ फिर कचरा है` : `${spot.dirty_again} ${spot.dirty_again === 1 ? "person says" : "people say"} it is dirty again`) : seenText(spot, hi)}</p>
      <div className="row tight">
        {spot.open && !sent && <button className="toggle" aria-pressed={own.includes("seen")} onClick={() => void toggle(spot, "seen")}>{hi ? "मुझे भी दिखा" : "I see it too"}</button>}
        {!spot.open && <button className="toggle" aria-pressed={own.includes("dirty")} onClick={() => void toggle(spot, "dirty")}>{waste ? (hi ? "यहाँ फिर कचरा है" : "It's dirty again") : hi ? "समस्या फिर है" : "It's back"}</button>}
        {!sent && <button className="toggle follow" aria-pressed={own.includes("follow")} onClick={() => void toggle(spot, "follow")}><Heart full={own.includes("follow")} />{own.includes("follow") ? (hi ? "ख़बर मिलेगी" : "Following") : hi ? "ख़बर रखें" : "Follow"}</button>}
      </div>
    </>
  );
}
