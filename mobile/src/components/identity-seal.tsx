import {
  Badge, BookMarked, BriefcaseBusiness, GraduationCap, Landmark, Store, UsersRound,
} from "lucide-react-native";
import { View } from "react-native";

import type { IdentityMark } from "@/api/types";

const identityStyle = {
  student: { color: "#1f63ad", Glyph: GraduationCap },
  alumni: { color: "#177e6e", Glyph: BookMarked },
  staff: { color: "#b8861f", Glyph: BriefcaseBusiness },
  organization: { color: "#c75847", Glyph: UsersRound },
  institution: { color: "#4f46e5", Glyph: Landmark },
  campus_service: { color: "#7c3aed", Glyph: Store },
} as const;

/** The same badge silhouette, type glyph and identity colors as the website. */
export function IdentitySeal({ identity, size = 18 }: { identity?: IdentityMark | null; size?: number }) {
  if (identity?.status !== "verified") return null;
  const { color, Glyph } = identityStyle[identity.type];
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}
      accessibilityLabel={identity.label}>
      <Badge size={size} color="#ffffff" fill={color} strokeWidth={1.7}
        style={{ position: "absolute" }} />
      <Glyph size={size * 0.45} color="#ffffff" strokeWidth={2.8} />
    </View>
  );
}
