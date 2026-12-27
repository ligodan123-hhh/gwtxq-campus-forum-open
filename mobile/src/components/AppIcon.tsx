/**
 * Unified icon system for the native app.
 *
 * The web client uses Lucide icons. To keep the
 * Android app visually and semantically on the same icon set, every glyph in
 * the app now renders through `lucide-react-native` instead of the previous
 * `@expo/vector-icons` (Ionicons) mix.
 *
 * Call sites keep passing the familiar Ionicons-style kebab string names
 * (e.g. "heart", "heart-outline", "checkmark-circle"). This module is the
 * single translation layer: kebab name -> lucide component. The internal
 * `filled` flag reproduces Ionicons' filled-vs-outline pairs by setting the
 * SVG fill to the stroke colour.
 *
 * If a name is not mapped, it falls back to a help glyph so the UI never
 * crashes on an unmapped name; unknown names should be added to ICON_MAP
 * rather than worked around at call sites.
 */
import type { StyleProp, ViewStyle } from "react-native";

import {
  Archive,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  AtSign,
  Ban,
  Bell,
  BellOff,
  Bike,
  Bookmark,
  Box,
  Bug,
  Camera,
  ChartColumn,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Circle,
  CircleAlert,
  CircleCheckBig,
  CircleDot,
  CircleEllipsis,
  CircleQuestionMark,
  CircleUserRound,
  CircleX,
  Clock,
  CloudOff,
  Copy,
  CornerDownLeft,
  Download,
  Ellipsis,
  ExternalLink,
  Eye,
  EyeOff,
  File,
  FileText,
  Files,
  Flag,
  Funnel,
  Gift,
  Hand,
  HandHelping,
  Heart,
  House,
  Image,
  Inbox,
  Info,
  KeyRound,
  Leaf,
  Lightbulb,
  LoaderCircle,
  Lock,
  LockKeyhole,
  LogOut,
  MapPin,
  Megaphone,
  MessageSquare,
  MessageSquareMore,
  MessagesSquare,
  Mic,
  Minus,
  Moon,
  Newspaper,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Ribbon,
  RotateCw,
  School,
  Search,
  Send,
  Settings,
  Share2,
  ShieldCheck,
  Shirt,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  SquareCheck,
  Star,
  Sun,
  Tag,
  Trash,
  TriangleAlert,
  Undo2,
  UserRound,
  UserRoundPlus,
  UsersRound,
  Video,
  WandSparkles,
  WifiOff,
  Wrench,
  X,
  Zap,
} from "lucide-react-native";
import type { LucideIcon } from "lucide-react-native";

type IconEntry = { icon: LucideIcon; filled?: boolean };

/**
 * Single source of truth for every icon name the app uses. Keys are the
 * historical Ionicons-style strings already sprinkled through call sites, so
 * migrating call sites to this component needed no string rewrites.
 */
const ICON_MAP: Record<string, IconEntry> = {
  /* navigation / arrows */
  "arrow-back": { icon: ArrowLeft },
  "arrow-up": { icon: ArrowUp },
  "arrow-undo-outline": { icon: Undo2 },
  "chevron-back": { icon: ChevronLeft },
  "chevron-forward": { icon: ChevronRight },
  "chevron-down": { icon: ChevronDown },
  "chevron-up": { icon: ChevronUp },

  /* actions */
  add: { icon: Plus, filled: true },
  "add-outline": { icon: Plus },
  "remove-outline": { icon: Minus },
  checkmark: { icon: Check },
  "checkmark-circle": { icon: CircleCheckBig, filled: true },
  "checkmark-circle-outline": { icon: CircleCheckBig },
  "checkmark-done": { icon: CheckCheck },
  close: { icon: X },
  "close-circle": { icon: CircleX, filled: true },
  "close-circle-outline": { icon: CircleX },
  "copy-outline": { icon: Copy },
  "create-outline": { icon: Pencil },
  "download-outline": { icon: Download },
  "open-outline": { icon: ExternalLink },
  refresh: { icon: LoaderCircle },
  send: { icon: Send },
  sync: { icon: RotateCw },
  "trash-outline": { icon: Trash },
  "share-social-outline": { icon: Share2 },
  link: { icon: CornerDownLeft },

  /* tabs / home */
  home: { icon: House, filled: true },
  "home-outline": { icon: House },
  search: { icon: Search, filled: true },
  "search-outline": { icon: Search },
  person: { icon: UserRound, filled: true },
  "person-outline": { icon: UserRound },
  "person-add": { icon: UserRoundPlus },
  people: { icon: UsersRound, filled: true },
  "people-outline": { icon: UsersRound },
  "people-circle-outline": { icon: CircleUserRound },
  notifications: { icon: Bell, filled: true },
  "notifications-outline": { icon: Bell },
  "notifications-off": { icon: BellOff },
  "settings-outline": { icon: Settings },

  /* interactions */
  heart: { icon: Heart, filled: true },
  "heart-outline": { icon: Heart },
  bookmark: { icon: Bookmark, filled: true },
  "bookmark-outline": { icon: Bookmark },
  "flag-outline": { icon: Flag },
  "ban-outline": { icon: Ban },
  star: { icon: Star, filled: true },
  "star-outline": { icon: Star },
  pin: { icon: Pin, filled: true },
  "pin-outline": { icon: Pin },
  "chatbubble-outline": { icon: MessageSquare },
  chatbubbles: { icon: MessagesSquare, filled: true },
  "chatbubbles-outline": { icon: MessagesSquare },
  "chatbubble-ellipses": { icon: MessageSquareMore },
  "chatbubble-ellipses-outline": { icon: MessageSquareMore },
  "ellipsis-horizontal": { icon: Ellipsis },
  "ellipsis-horizontal-circle-outline": { icon: CircleEllipsis },
  ellipse: { icon: Circle, filled: true },
  "ellipse-outline": { icon: Circle },

  /* status / feedback */
  "alert-circle-outline": { icon: CircleAlert },
  "warning-outline": { icon: TriangleAlert },
  "information-circle-outline": { icon: Info },
  "help-circle-outline": { icon: CircleQuestionMark },
  "newspaper-outline": { icon: Newspaper },
  "bar-chart-outline": { icon: ChartColumn },
  "checkbox-outline": { icon: SquareCheck },
  "archive-outline": { icon: Archive },
  "key-outline": { icon: KeyRound },
  "cloud-offline-outline": { icon: CloudOff },
  "happy-outline": { icon: WandSparkles },

  /* content kind / composer */
  "sunny-outline": { icon: Sun },
  "pricetag-outline": { icon: Tag },
  "bicycle-outline": { icon: Bike },
  "bulb-outline": { icon: Lightbulb },
  "moon-outline": { icon: Moon },
  "construct-outline": { icon: Wrench },
  "cube-outline": { icon: Box },
  "leaf-outline": { icon: Leaf },
  school: { icon: School, filled: true },
  "school-outline": { icon: School },
  ribbon: { icon: Ribbon, filled: true },
  "ribbon-outline": { icon: Ribbon },
  sparkles: { icon: Sparkles, filled: true },
  "sparkles-outline": { icon: Sparkles },
  megaphone: { icon: Megaphone, filled: true },
  "megaphone-outline": { icon: Megaphone },
  "document-text-outline": { icon: FileText },
  "document-outline": { icon: File },
  "file-tray-stacked-outline": { icon: Files },
  "funnel-outline": { icon: Funnel },
  "flash-outline": { icon: Zap },

  /* identity / me */
  "shield-checkmark": { icon: ShieldCheck, filled: true },
  "shield-checkmark-outline": { icon: ShieldCheck },
  "lock-closed": { icon: Lock },
  "lock-closed-outline": { icon: Lock },
  "lock-keyhole": { icon: LockKeyhole },
  "log-out-outline": { icon: LogOut },
  "at-circle-outline": { icon: AtSign },
  "phone-portrait-outline": { icon: Smartphone },
  "shirt-outline": { icon: Shirt },
  "camera-outline": { icon: Camera },
  "mic-outline": { icon: Mic },
  "videocam-outline": { icon: Video },
  "image-outline": { icon: Image },
  "eye-off-outline": { icon: EyeOff },
  "location-outline": { icon: MapPin },
  "time-outline": { icon: Clock },
  "hand-left-outline": { icon: HandHelping },
  "hand-right-outline": { icon: Hand },
  "gift-outline": { icon: Gift },
  "bug-outline": { icon: Bug },
  "color-wand-outline": { icon: WandSparkles },
  "options-outline": { icon: SlidersHorizontal },

  /* radio / selection */
  "radio-button-on": { icon: CircleDot, filled: true },
  "radio-button-off": { icon: Circle },

  /* offline / misc */
  "wifi-off": { icon: WifiOff },
  inbox: { icon: Inbox },
};

export type AppIconName = string;

export function AppIcon({
  name,
  size = 24,
  color,
  strokeWidth = 2,
  style,
}: {
  name: string;
  size?: number;
  color?: string;
  strokeWidth?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const entry = ICON_MAP[name] ?? ICON_MAP["help-circle-outline"];
  const Glyph = entry.icon;
  return (
    <Glyph
      size={size}
      color={color}
      strokeWidth={strokeWidth}
      fill={entry.filled ? color ?? "currentColor" : "none"}
      style={style}
    />
  );
}
