import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Avatar } from "./Avatar";
import { Sheet } from "./feedback";
import { PrimaryButton } from "./Screen";

export const AVATAR_CATEGORIES = {
  animals: [
    "🦊", "🐼", "🐨", "🦁", "🐯", "🐸",
    "🐙", "🦄", "🐢", "🦉", "🐧", "🐬",
    "🐰", "🐻", "🦋", "🐝", "🦜", "🐳",
    "🐶", "🐱", "🐒", "🐘", "🦒", "🦩",
  ],
  food: [
    "🍕", "🍔", "🌮", "🍣", "🍩", "🍦",
    "🥑", "🍓", "🍉", "☕", "🧋", "🧁",
    "🍪", "🍫", "🍜", "🥞", "🍇", "🍿",
  ],
  sports: [
    "⚽", "🏀", "🎾", "🏏", "🚴", "🛹",
    "🎸", "🎮", "🎨", "🎧", "✈️", "⛺",
    "🏄", "🏊", "🎯", "🥊", "🧗", "⛷️",
  ],
  space: [
    "🚀", "🪐", "🌟", "🌙", "🛸", "👾",
    "🔥", "💎", "⚡", "🌈", "👑", "🔮",
    "🪄", "🎭", "🧩", "🎪", "🍀", "🌻",
  ],
} as const;

export type AvatarCategory = keyof typeof AVATAR_CATEGORIES;

export const AVATAR_COLORS = [
  "#4c1d95", // Deep Purple / Violet
  "#065f46", // Forest Teal
  "#881337", // Burgundy Rose
  "#1e3a8a", // Deep Navy Blue
  "#78350f", // Warm Amber
  "#334155", // Slate Grey
  "#9a3412", // Rust Orange
  "#0f766e", // Ocean Teal
];

export function AvatarPicker({
  open,
  currentAvatar,
  userName,
  onClose,
  onSave,
  isPending,
}: {
  open: boolean;
  currentAvatar?: string | null;
  userName: string;
  onClose: () => void;
  onSave: (avatar: string) => void;
  isPending?: boolean;
}) {
  const { t } = useTranslation();

  // Parse initial selection or pick sensible defaults
  const [initialEmoji, initialColor] =
    currentAvatar && currentAvatar.includes(":")
      ? currentAvatar.split(":")
      : ["🦊", AVATAR_COLORS[0]!];

  const [selectedEmoji, setSelectedEmoji] = useState(initialEmoji || "🦊");
  const [selectedColor, setSelectedColor] = useState(initialColor || AVATAR_COLORS[0]!);
  const [category, setCategory] = useState<AvatarCategory>("animals");

  const previewAvatar = `${selectedEmoji}:${selectedColor}`;

  const handleSave = () => {
    onSave(previewAvatar);
  };

  return (
    <Sheet open={open} onClose={onClose} label={t("avatar.chooseTitle")}>
      <div className="space-y-5">
        {/* Header with Live Preview */}
        <div className="flex items-center gap-4 border-b border-line pb-4">
          <Avatar id="preview" name={userName} avatar={previewAvatar} size="xl" className="shadow-md" />
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-extrabold tracking-tight text-ink">{t("avatar.chooseTitle")}</h2>
            <p className="text-xs text-muted">{t("avatar.chooseSubtitle")}</p>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
          {(Object.keys(AVATAR_CATEGORIES) as AvatarCategory[]).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition active:scale-95 ${
                category === cat
                  ? "bg-brand-800 text-white shadow-sm dark:bg-[#4a44c6]"
                  : "bg-surface text-muted hover:bg-canvas/80 hover:text-ink border border-line"
              }`}
            >
              {t(`avatar.${cat}`)}
            </button>
          ))}
        </div>

        {/* Emoji Grid */}
        <div className="grid grid-cols-6 gap-2 rounded-2xl border border-line bg-canvas/40 p-3 max-h-52 overflow-y-auto">
          {AVATAR_CATEGORIES[category].map((emoji) => {
            const isSelected = selectedEmoji === emoji;
            return (
              <button
                key={emoji}
                type="button"
                onClick={() => setSelectedEmoji(emoji)}
                className={`flex aspect-square items-center justify-center rounded-xl text-2xl transition hover:scale-110 active:scale-95 ${
                  isSelected
                    ? "bg-brand-100 ring-2 ring-brand-600 dark:bg-brand-900/40 dark:ring-brand-400"
                    : "hover:bg-surface/80"
                }`}
              >
                {emoji}
              </button>
            );
          })}
        </div>

        {/* Background Color Swatches */}
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold tracking-wider text-muted uppercase">{t("avatar.background")}</p>
          <div className="grid grid-cols-8 place-items-center gap-1.5 py-2.5 px-1 sm:gap-2.5">
            {AVATAR_COLORS.map((color) => {
              const isSelected = selectedColor === color;
              return (
                <button
                  key={color}
                  type="button"
                  onClick={() => setSelectedColor(color)}
                  style={{ backgroundColor: color }}
                  className={`size-7 sm:size-8 shrink-0 rounded-full transition-all hover:scale-110 active:scale-95 ${
                    isSelected
                      ? "scale-105 ring-2 ring-brand-700 ring-offset-2 ring-offset-canvas shadow-sm dark:ring-brand-400"
                      : "hover:opacity-90"
                  }`}
                  aria-label={color}
                />
              );
            })}
          </div>
        </div>

        {/* Action Button */}
        <div className="pt-2">
          <PrimaryButton onClick={handleSave} disabled={isPending}>
            {t("avatar.save")}
          </PrimaryButton>
        </div>
      </div>
    </Sheet>
  );
}
