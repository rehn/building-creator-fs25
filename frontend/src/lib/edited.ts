import { t, getLang } from "@/i18n/index.mjs";

const rtfFor = () => new Intl.RelativeTimeFormat(getLang(), { numeric: "auto" });

/** How long ago something was changed, in the language of the page. */
export function edited(iso: string) {
  const s = (new Date(iso).getTime() - Date.now()) / 1000;
  const steps: [number, Intl.RelativeTimeFormatUnit][] = [[60, "second"], [60, "minute"], [24, "hour"], [7, "day"], [4.35, "week"], [12, "month"], [Infinity, "year"]];
  let v = s;
  for (const [size, unit] of steps) {
    if (Math.abs(v) < size) return t("Edited {when}", { when: rtfFor().format(Math.round(v), unit) });
    v /= size;
  }
  return "";
}
