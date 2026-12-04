import { formatMonth, formatMonthShort } from "../lib/labels";
import { NOW, type Position } from "../lib/history";
import { t } from "../i18n";

type Props = {
  positions: Position[];
  value: Position;
  onChange: (p: Position) => void;
  playing: boolean;
  onTogglePlay: () => void;
  years: number[];
  year: number;
  onYear: (y: number) => void;
};

const label = (p: Position) => (p === NOW ? t.timeline.nowLong : formatMonth(p));

/** Timeline: one position per completed month of the season, then "now". No free dates. */
export default function TimeSlider({ positions, value, onChange, playing, onTogglePlay, years, year, onYear }: Props) {
  const index = Math.max(0, positions.indexOf(value));
  return (
    <div className="mt-2 border-t border-stone-200 pt-2">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-stone-700">{t.timeline.label}</span>
        {years.length > 1 && (
          <label className="text-xs">
            <span className="sr-only">{t.timeline.season}</span>
            <select
              className="rounded border border-stone-300 bg-white px-1 py-0.5"
              value={year}
              onChange={(e) => onYear(Number(e.target.value))}
            >
              {years.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-honey-600 text-white disabled:opacity-40"
          onClick={onTogglePlay}
          disabled={positions.length < 2}
          aria-label={playing ? t.timeline.pause : t.timeline.play}
          title={playing ? t.timeline.pause : t.timeline.play}
        >
          <span aria-hidden className="text-xs">{playing ? "❚❚" : "▶"}</span>
        </button>
        <div className="min-w-0 flex-1">
          <input
            type="range"
            className="w-full accent-honey-600"
            min={0}
            max={positions.length - 1}
            step={1}
            value={index}
            onChange={(e) => onChange(positions[Number(e.target.value)])}
            aria-label={t.timeline.label}
            aria-valuetext={label(positions[index])}
          />
          <div aria-hidden className="flex justify-between px-0.5 text-[10px] leading-none text-stone-500">
            {positions.map((p) => (
              <span key={p} className={p === value ? "font-semibold text-stone-900" : ""}>
                {p === NOW ? t.timeline.now : formatMonthShort(p).replace(".", "")}
              </span>
            ))}
          </div>
        </div>
      </div>
      <p className="mt-1 text-sm font-medium" aria-live="polite">{label(positions[index])}</p>
    </div>
  );
}
