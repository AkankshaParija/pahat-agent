import type { Profile } from "../types";
import ramesh from "./ramesh.json";
import sunita from "./sunita.json";

export const PROFILES: Record<string, Profile> = {
  ramesh: ramesh as Profile,
  sunita: sunita as Profile,
};

export function getProfile(id: string): Profile {
  const p = PROFILES[id.toLowerCase()];
  if (!p) throw new Error(`Unknown farmer profile: ${id}. Known: ${Object.keys(PROFILES).join(", ")}`);
  return p;
}
