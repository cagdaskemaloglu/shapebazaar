import type { ReactNode } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { Minus, Plus } from "lucide-react-native";

/** Web'deki Geist Mono etiketlerinin karşılığı (mobilde ek font yüklemeden sistem mono yazı tipi). */
export const MONO = Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" });

/** Tutar biçimi: ₺1.234,5 / ₺131,12 (web `formatPrice` ile aynı görünüm, kuruş varsa 2 hane). */
export function formatTL(value: number, locale: string): string {
  const n = Math.round(value * 100) / 100;
  const s = n.toLocaleString(locale === "en" ? "en-GB" : "tr-TR", {
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `₺${s}`;
}

/** Bölüm başlığı: küçük, büyük harfli, mono (web ile aynı görsel dil). */
export function Eyebrow({ children, accent = false, className = "" }: { children: ReactNode; accent?: boolean; className?: string }) {
  return (
    <Text
      style={{ fontFamily: MONO, letterSpacing: 1.6 }}
      className={`text-[10px] uppercase ${accent ? "text-brand-orange" : "text-slate-400"} ${className}`}
    >
      {children}
    </Text>
  );
}

/** Seçenek düğmesi: seçiliyken turuncu çerçeve + açık turuncu zemin (dolu turuncu değil). */
export function OptionPill({ active, onPress, children, mono = false }: { active: boolean; onPress: () => void; children: ReactNode; mono?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      className={`h-9 px-3.5 rounded-xl items-center justify-center border ${
        active ? "border-brand-orange bg-orange-50" : "border-slate-200 bg-white"
      }`}
    >
      {typeof children === "string" || typeof children === "number" ? (
        <Text style={mono ? { fontFamily: MONO } : undefined} className={`text-xs ${active ? "text-brand-dark font-semibold" : "text-slate-600 font-medium"}`}>
          {children}
        </Text>
      ) : children}
    </Pressable>
  );
}

/** − adet + seçici. Sınırlar çağıran tarafta (`normalizeQuantity`). */
export function QuantityStepper({
  value, onChange, min = 1, max, size = "md", labels,
}: {
  value: number; onChange: (q: number) => void; min?: number; max: number; size?: "sm" | "md";
  labels: { decrease: string; increase: string };
}) {
  const h = size === "sm" ? "h-8" : "h-10";
  const w = size === "sm" ? "w-8" : "w-10";
  const icon = size === "sm" ? 14 : 16;
  return (
    <View className={`flex-row items-center ${h} rounded-xl border border-slate-200 bg-white`}>
      <Pressable
        accessibilityLabel={labels.decrease}
        disabled={value <= min}
        onPress={() => onChange(value - 1)}
        className={`${w} h-full items-center justify-center ${value <= min ? "opacity-30" : ""}`}
        hitSlop={4}
      >
        <Minus size={icon} color="#1E293B" />
      </Pressable>
      <Text style={{ fontFamily: MONO }} className={`${size === "sm" ? "min-w-[28px] text-xs" : "min-w-[44px] text-sm"} text-center font-semibold text-brand-dark`}>
        {value}
      </Text>
      <Pressable
        accessibilityLabel={labels.increase}
        disabled={value >= max}
        onPress={() => onChange(value + 1)}
        className={`${w} h-full items-center justify-center ${value >= max ? "opacity-30" : ""}`}
        hitSlop={4}
      >
        <Plus size={icon} color="#1E293B" />
      </Pressable>
    </View>
  );
}
