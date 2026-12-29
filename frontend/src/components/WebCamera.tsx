// The live camera: the phone's own in the app, a preview with a shutter on the website. Never the gallery.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Capacitor } from "@capacitor/core";
import { Camera, CameraResultType, CameraSource } from "@capacitor/camera";
import { CameraIcon, CloseIcon } from "../icons";

export const native = Capacitor.isNativePlatform();

/** App only: open the native camera (camera only, no gallery) and return the photo as a Blob. */
export async function nativePhoto(): Promise<Blob> {
  const photo = await Camera.getPhoto({ source: CameraSource.Camera, resultType: CameraResultType.Uri, quality: 80 });
  return (await fetch(photo.webPath!)).blob();
}

/** Website only: live camera preview with a capture button (no file or gallery picker). */
export default function WebCamera({ hi, onCapture, onCancel, pictures }: { hi: boolean; onCapture: (b: Blob) => void; onCancel: () => void; pictures?: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let stream: MediaStream | undefined;
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(hi ? "कैमरा केवल सुरक्षित (https) पेज पर चलता है।" : "The camera only works on a secure (https) page, e.g. biomantra.vercel.app.");
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      .then((s) => {
        stream = s;
        if (video.current) { video.current.srcObject = s; video.current.play().catch(() => undefined); }
      })
      .catch(() => setError(hi ? "कैमरा की अनुमति दें और फिर से कोशिश करें।" : "Please allow camera access in your browser and try again."));
    return () => stream?.getTracks().forEach((track) => track.stop());
  }, [hi]);

  /** Grab the current video frame as a JPEG. */
  const capture = () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext("2d")!.drawImage(v, 0, 0);
    canvas.toBlob((b) => b && onCapture(b), "image/jpeg", 0.88);
  };

  // Rendered on <body>: a parent with backdrop-filter would otherwise trap this full-screen layer.
  return createPortal(
    <div className={pictures ? "camera pictures" : "camera"}>
      {error ? <p className="problem" role="alert">{error}</p> : <video ref={video} playsInline muted />}
      <div className="row">
        <button className="btn quiet" aria-label={hi ? "रद्द करें" : "Cancel"} onClick={onCancel}>{pictures ? <CloseIcon /> : hi ? "रद्द करें" : "Cancel"}</button>
        {!error && <button className="btn" aria-label={hi ? "फ़ोटो लें" : "Take photo"} onClick={capture}><CameraIcon />{!pictures && (hi ? " फ़ोटो लें" : " Take photo")}</button>}
      </div>
    </div>,
    document.body,
  );
}
