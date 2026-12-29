// Sends one live photo with the place it was taken. Used by the report page and by the picture view.
import { Geolocation } from "@capacitor/geolocation";
import { api, type ActionResult, type ActionType, type ReportKind } from "./api";

export type Step = "locate" | "upload" | "verify";
export type Sending = { type: ActionType; kind?: ReportKind | null; photo: Blob; key: string; before?: Blob | null; reportId?: number; place?: string };

/** Read GPS, then POST the photo (and the before photo for a cleanup) to /actions. `onStep` hears how far it is. */
export async function sendPhoto(s: Sending, onStep: (step: Step) => void): Promise<ActionResult> {
  onStep("locate");
  const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 20000 });
  const form = new FormData();
  form.append("action_type", s.type);
  form.append("lat", String(pos.coords.latitude));
  form.append("lon", String(pos.coords.longitude));
  form.append("client_time", new Date().toISOString());
  form.append("send_key", s.key); // the same photo sent again counts once
  form.append("photo", s.photo, "photo.jpg");
  if (s.before) form.append("before_photo", s.before, "before.jpg");
  if (s.reportId) form.append("report_id", String(s.reportId));
  if (s.kind) form.append("report_kind", s.kind);
  if (s.type === "dumping_report" && s.place?.trim()) form.append("place", s.place.trim());
  onStep("upload");
  const verifying = setTimeout(() => onStep("verify"), 900); // upload of a ~1 MB photo, then the server checks
  return api.submitAction(form).finally(() => clearTimeout(verifying));
}
