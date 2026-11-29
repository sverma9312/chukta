import {
  AirplaneTiltIcon,
  BedIcon,
  FilmSlateIcon,
  ForkKnifeIcon,
  GasPumpIcon,
  HeartIcon,
  HouseIcon,
  LightningIcon,
  ReceiptIcon,
  ShoppingBagIcon,
  ShoppingCartIcon,
  UsersThreeIcon,
  type Icon,
} from "@phosphor-icons/react";
import { cn } from "../lib/format";
import type { Category, GroupType } from "../../shared/types";

export const GROUP_ICONS: Record<GroupType, Icon> = {
  trip: AirplaneTiltIcon,
  home: HouseIcon,
  couple: HeartIcon,
  other: UsersThreeIcon,
};

const GROUP_TONES: Record<GroupType, string> = {
  trip: "bg-brand-100 text-brand-700",
  home: "bg-saffron-100 text-saffron-700",
  couple: "bg-owe-50 text-owe-600",
  other: "bg-owed-50 text-owed-700",
};

export const CATEGORY_ICONS: Record<Category, Icon> = {
  general: ReceiptIcon,
  food: ForkKnifeIcon,
  groceries: ShoppingCartIcon,
  travel: AirplaneTiltIcon,
  stay: BedIcon,
  rent: HouseIcon,
  utilities: LightningIcon,
  shopping: ShoppingBagIcon,
  entertainment: FilmSlateIcon,
  fuel: GasPumpIcon,
};

export function GroupIcon({ type, size = "md" }: { type: GroupType; size?: "md" | "lg" }) {
  const Glyph = GROUP_ICONS[type];
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex shrink-0 items-center justify-center",
        GROUP_TONES[type],
        size === "lg" ? "size-14 rounded-2xl" : "size-11 rounded-xl",
      )}
    >
      <Glyph size={size === "lg" ? 28 : 22} weight="duotone" />
    </span>
  );
}

export function CategoryIcon({ category }: { category: Category }) {
  const Glyph = CATEGORY_ICONS[category];
  return (
    <span
      aria-hidden="true"
      className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl border border-line bg-canvas text-brand-700"
    >
      <Glyph size={20} weight="duotone" />
    </span>
  );
}
