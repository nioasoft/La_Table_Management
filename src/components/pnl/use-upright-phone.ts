import { useSyncExternalStore } from "react";

/** A phone held upright. The touch part leaves out a narrow window on a computer, which nobody can turn. */
const UPRIGHT_PHONE = "(orientation: portrait) and (max-width: 640px) and (pointer: coarse)";

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(UPRIGHT_PHONE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** Follows the phone as it is turned. */
export const useUprightPhone = (): boolean =>
  useSyncExternalStore(subscribe, () => window.matchMedia(UPRIGHT_PHONE).matches, () => false);
