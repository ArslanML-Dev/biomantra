// The pictures of the picture view: real photos of the thing itself (credits in photos.ts), and a few plain signs for answers.
import { CheckIcon, EyeIcon, NoPlaceIcon, RetakeIcon } from "../icons";

const SIGNS = { yes: CheckIcon, eyes: EyeIcon, retake: RetakeIcon, far: NoPlaceIcon };
const PHOTO_NAMES = ["report", "good", "change", "sky", "ours", "help", "smoke", "waste", "water", "drain", "tree", "sapling", "cleanup", "segregated_bin",
  "sun", "cloud", "fog", "wet", "rain", "storm", "heat", "wind", "cold", "breath", "flood", "fire", "mango", "kite", "fish", "butterfly", "pot", "marigold", "straw", "roof", "shade"] as const;

export type PictureName = (typeof PHOTO_NAMES)[number] | keyof typeof SIGNS;
export default function Picture({ name }: { name: PictureName }) {
  if (name in SIGNS) { const Sign = SIGNS[name as keyof typeof SIGNS]; return <Sign />; }
  return <img className="pic" src={`/photos/easy/${name}.webp`} width="640" height="480" alt="" decoding="async" />;
}
