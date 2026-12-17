import {
	Skia,
	type SkPaint,
	type SkPath,
	type SkPathBuilder,
} from "@shopify/react-native-skia";
import { hm, sum } from "@/data/figures";
import { ink, tint } from "@/theme/ink";
import { fmt } from "../motion";
import { fill } from "../paint";
import { shownIn, type Told } from "../shown";
import { type BuildContext, defineSlide, page } from "../slide";
import { verdictFor } from "../slides/verdict";
import { makeText, type Text, type TextStyle } from "../text";
import type { Theme } from "../theme";
import type { Year } from "../year";

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
const SCALE = { max: 1.2, step: 0.02, steps: 25, normal: 10 };
const TYPE = { title: 27, fig: 19, label: 14.5, small: 9.5 };
const ROW = 26;
const PAD = 9;
const GUT = 30;
const GAP = 28;
const ROOMY = 48;
const GROW = 0.25;
const MOST = 60;
const RULE = 6;
const BOX = { x: 24, top: 54, h: page.h - 54 - 59, w: page.w - 48 };

type Bit = { text: string; kind: "fig" | "unit" | "time" | "to" };

type Line = { label: string; date?: string; value: Bit[] };

type Chapter = { ink: string; lines: Line[] };

type Draft = {
	ink: string;
	lines: (Line | false | null | undefined)[];
} | null;

type Piece = { t: Text; w: number; h: number; pb: number };

type Placed = Piece & { x: number };

type Run = { parts: Placed[]; w: number };

type Spaced = { p: Piece; before?: number; after?: number };

type Row = {
	no: Piece | null;
	key: Run;
	value: Run;
	ink: string;
	wrap: boolean;
	lines: number;
};

type End = { kick: Piece; verdict: Piece; h: number };

type Fit = {
	s: number;
	title: Piece[];
	titleH: number;
	table: Row[][];
	end: End | null;
	lines: number;
	pads: number;
	parts: number;
	wraps: number[];
};

type Kit = {
	fonts: BuildContext["fonts"];
	theme: Theme;
	pieces: Map<string, Piece>;
};

type Scene = {
	texts: { t: Text; x: number; y: number }[];
	shapes: { path: SkPath; paint: SkPaint }[];
};

const pos = (v: number | null | undefined) => (v ?? 0) > 0;
const positive = (list: (number | null)[]) =>
	sum(list.map((v) => (v && v > 0 ? v : 0)));
const plural = (n: number, one: string, many: string) =>
	Math.round(n) === 1 ? one : many;
const fig = (text: string): Bit => ({ text, kind: "fig" });
const unit = (text: string): Bit => ({ text, kind: "unit" });

function duration(text: string) {
	const bits: Bit[] = [];
	let from = 0;

	for (const match of text.matchAll(/(\d)\s*([hm])\b/g)) {
		const at = match.index ?? 0;

		bits.push(fig(text.slice(from, at + 1)));
		bits.push({ text: match[2], kind: "time" });
		from = at + match[0].length;
	}

	if (from < text.length) {
		bits.push(fig(text.slice(from)));
	}

	return bits;
}

function span(from: string, to: string) {
	const a = (from ?? "").trim();
	const b = (to ?? "").trim();

	if (!a || !b) {
		return "";
	}

	const [da, ma] = a.split(/\s+/);
	const [db, mb] = b.split(/\s+/);

	return ma && ma === mb ? `${da}–${db} ${ma}` : `${a} – ${b}`;
}

function steps(d: Year): Draft {
	const s = d.steps;
	const total = pos(s.total) ? s.total : positive(s.daily ?? []);

	if (!total) {
		return null;
	}

	return {
		ink: ink.sepia,
		lines: [
			{ label: "Steps", value: [fig(fmt(total))] },
			pos(s.dailyAvg) && {
				label: "Daily average",
				value: [fig(fmt(s.dailyAvg))],
			},
			s.distanceKm >= 1 && {
				label: "Distance on foot",
				value: [fig(fmt(s.distanceKm)), unit("km")],
			},
			pos(s.best?.value) && {
				label: "Best day",
				date: s.best.date,
				value: [fig(fmt(s.best.value))],
			},
		],
	};
}

function heart(d: Year): Draft {
	const h = d.heart;
	const months = (h.restingMonthly ?? [])
		.filter((v): v is number => pos(v))
		.map((v) => Math.round(v));
	const start = pos(h.restingStart) ? Math.round(h.restingStart) : months[0];
	const end = pos(h.restingEnd)
		? Math.round(h.restingEnd)
		: months[months.length - 1];
	const rest: Bit[] | null =
		start && end && start !== end
			? [fig(String(start)), { text: "to", kind: "to" }, fig(String(end))]
			: end || start
				? [fig(String(end || start))]
				: null;

	return {
		ink: ink.oxblood,
		lines: [
			rest && {
				label: "Resting heart rate",
				value: [...rest, unit("bpm")],
			},
			pos(h.peak?.value) && {
				label: "Peak heart rate",
				date: h.peak.date,
				value: [fig(fmt(h.peak.value)), unit("bpm")],
			},
		],
	};
}

function sleep(d: Year): Draft {
	const s = d.sleep;
	const hours = Math.round(
		pos(s.hours) ? s.hours : positive(s.nightly ?? []),
	);

	if (!hours) {
		return null;
	}

	const night =
		s.avgNight || (pos(s.avgNightHours) ? hm(s.avgNightHours) : "");

	return {
		ink: ink.indigo,
		lines: [
			{
				label: "Sleep",
				value: [fig(fmt(hours)), unit(plural(hours, "hour", "hours"))],
			},
			night ? { label: "Average night", value: duration(night) } : null,
			s.bedtime
				? { label: "Usual bedtime", value: [fig(s.bedtime)] }
				: null,
		],
	};
}

function water(d: Year): Draft {
	const w = d.water;

	if (!pos(w.litres)) {
		return null;
	}

	return {
		ink: ink.teal,
		lines: [
			{
				label: "Water",
				value: [
					fig(fmt(w.litres)),
					unit(plural(w.litres, "litre", "litres")),
				],
			},
		],
	};
}

function habit(d: Year): Draft {
	const s = d.steps;
	const st = d.streak;
	const walked = pos(s.total) || (s.daily ?? []).some((v) => v > 0);
	const streak = walked && st.days >= 2 && st.goalDays !== 0;

	return {
		ink: ink.black,
		lines: [
			pos(s.activeDays) && {
				label: "Active days",
				value: [fig(fmt(s.activeDays))],
			},
			streak
				? {
						label: "Longest streak",
						date: span(st.from, st.to),
						value: [fig(fmt(st.days)), unit("days")],
					}
				: walked &&
					pos(st.goalDays) && {
						label: `Days of ${fmt(st.goal || 8000)}+ steps`,
						value: [fig(fmt(st.goalDays))],
					},
		],
	};
}

function workouts(d: Year): Draft {
	const w = d.workouts;

	if (!pos(w.sessions)) {
		return null;
	}

	const top = (w.top?.[0]?.name ?? "").trim();

	return {
		ink: ink.forest,
		lines: [
			{ label: "Workouts", value: [fig(fmt(w.sessions))] },
			pos(w.minutes) && {
				label: "Minutes",
				value: [fig(fmt(w.minutes))],
			},
			top ? { label: "Top activity", value: [fig(top)] } : null,
		],
	};
}

function energy(d: Year): Draft {
	if (!pos(d.energy.totalKcal)) {
		return null;
	}

	return {
		ink: ink.rust,
		lines: [
			{
				label: "Calories burned",
				value: [fig(fmt(d.energy.totalKcal))],
			},
		],
	};
}

export function chapters(d: Year): Chapter[] {
	const shown = shownIn(d);
	const list: [(d: Year) => Draft, Told | null][] = [
		[steps, "steps"],
		[heart, "heart"],
		[sleep, "sleep"],
		[water, "water"],
		[habit, null],
		[workouts, "workouts"],
		[energy, null],
	];

	return list
		.filter(([, id]) => !id || shown(id))
		.map(([chapter]) => chapter(d))
		.filter((c) => c !== null)
		.map((c) => ({
			ink: c.ink,
			lines: c.lines.filter((l): l is Line => !!l),
		}))
		.filter((c) => c.lines.length > 0);
}

function measure(kit: Kit, text: string, style: TextStyle): Piece {
	const key = `${text}\n${JSON.stringify(style)}`;
	const known = kit.pieces.get(key);

	if (known) {
		return known;
	}

	const t = makeText(kit.fonts, text, style);
	const piece = {
		t,
		w: t.w,
		h: t.h,
		pb: t.p.getLineMetrics()[0]?.baseline ?? t.h * 0.8,
	};

	kit.pieces.set(key, piece);

	return piece;
}

function spaceOf(kit: Kit, style: TextStyle) {
	return measure(kit, "x x", style).w - 2 * measure(kit, "x", style).w;
}

function runOf(list: Spaced[]): Run {
	const parts: Placed[] = [];
	let x = 0;

	for (const { p, before = 0, after = 0 } of list) {
		x += before;
		parts.push({ ...p, x });
		x += p.w + after;
	}

	return { parts, w: x };
}

function small(color: string, s: number, upper = true): TextStyle {
	return {
		face: "mono",
		size: TYPE.small * s,
		spacing: upper ? 0.1 : 0,
		upper,
		height: 1,
		color,
	};
}

function figure(color: string, s: number): TextStyle {
	return {
		face: "display",
		size: TYPE.fig * s,
		weight: 500,
		tabular: true,
		spacing: -0.005,
		height: ROW / TYPE.fig,
		color,
	};
}

function label(s: number): TextStyle {
	return {
		face: "text",
		size: TYPE.label * s,
		height: 1,
		color: tint(ink.black, 0.88),
	};
}

function figuresOf(kit: Kit, bits: Bit[], color: string, s: number) {
	const u = TYPE.small * s;
	const faint = tint(color, 0.78);

	return runOf(
		bits.map((bit, i) => {
			if (bit.kind === "unit") {
				return {
					p: measure(kit, bit.text, small(faint, s)),
					before: 0.4 * u,
				};
			}

			if (bit.kind === "time") {
				return {
					p: measure(kit, bit.text, small(faint, s, false)),
					before: 0.08 * u,
					after: i === bits.length - 1 ? 0 : 0.3 * u,
				};
			}

			if (bit.kind === "to") {
				const z = TYPE.label * s;

				return {
					p: measure(kit, bit.text, {
						...label(s),
						italic: true,
						color: tint(color, 0.75),
					}),
					before: 0.3 * z,
					after: 0.3 * z,
				};
			}

			return { p: measure(kit, bit.text, figure(color, s)) };
		}),
	);
}

function rowOf(kit: Kit, line: Line, n: number, color: string, s: number) {
	const gap = 7 * s;
	const style = label(s);
	const name = { p: measure(kit, line.label, style) };
	const key = runOf(
		line.date
			? [
					name,
					{
						p: measure(kit, line.date, small(kit.theme.muted, s)),
						before: spaceOf(kit, style) + 0.2 * TYPE.small * s,
					},
				]
			: [name],
	);
	const no =
		n >= 0
			? measure(kit, ROMAN[n] ?? String(n + 1), {
					...style,
					face: "display",
					italic: true,
					color: kit.theme.muted,
				})
			: null;
	const lead = GUT * s + key.w + 2 * gap + 14 * s;
	const room = BOX.w - lead;
	let value = figuresOf(kit, line.value, color, s);
	let lines = 1;
	const wrap = value.w > room;

	if (wrap && value.w > BOX.w - GUT * s && line.value.length === 1) {
		const p = measure(kit, line.value[0].text, {
			...figure(color, s),
			width: BOX.w - GUT * s,
			align: "right",
		});

		value = runOf([{ p: { ...p, w: BOX.w - GUT * s } }]);
		lines += p.t.p.getLineMetrics().length;
	} else if (wrap) {
		lines += 1;
	}

	return { no, key, value, ink: color, wrap, lines };
}

function balanced(kit: Kit, type: string, style: TextStyle) {
	if (measure(kit, type, style).w <= BOX.w) {
		return type;
	}

	const words = type.split(" ");
	let cut = 1;
	let best = Number.POSITIVE_INFINITY;

	for (let k = 1; k < words.length; k++) {
		const w = Math.max(
			measure(kit, words.slice(0, k).join(" "), style).w,
			measure(kit, words.slice(k).join(" "), style).w,
		);

		if (w < best) {
			best = w;
			cut = k;
		}
	}

	return `${words.slice(0, cut).join(" ")}\n${words.slice(cut).join(" ")}`;
}

function titleOf(kit: Kit, year: number, s: number) {
	const plain: TextStyle = {
		face: "display",
		size: TYPE.title * s,
		spacing: -0.01,
		height: 1.1,
		color: kit.theme.fg,
	};
	const soft: TextStyle = {
		...plain,
		weight: 300,
		italic: true,
		color: kit.theme.muted,
	};

	return [
		measure(kit, "Your", soft),
		measure(kit, String(year), { ...plain, weight: 600 }),
		measure(kit, "in numbers", soft),
	];
}

function endOf(kit: Kit, type: string, s: number): End | null {
	if (!type) {
		return null;
	}

	const kick = measure(kit, "All told, you were", {
		...small(kit.theme.muted, s),
		spacing: 0.2,
		align: "center",
		width: BOX.w,
	});
	const style: TextStyle = {
		face: "display",
		size: TYPE.title * s,
		weight: 500,
		italic: true,
		spacing: -0.015,
		height: 1.1,
		color: ink.oxblood,
	};
	const verdict = measure(kit, balanced(kit, type, style), {
		...style,
		align: "center",
		width: BOX.w,
	});

	return { kick, verdict, h: kick.h + 8 * s + verdict.h };
}

function fitAt(
	kit: Kit,
	list: Chapter[],
	type: string,
	year: number,
	s: number,
): Fit {
	const title = titleOf(kit, year, s);
	const table = list.map((c, n) =>
		c.lines.map((line, j) => rowOf(kit, line, j === 0 ? n : -1, c.ink, s)),
	);
	const rows = table.flat();
	const end = endOf(kit, type, s);

	return {
		s,
		title,
		titleH: Math.max(...title.map((p) => p.h)),
		table,
		end,
		lines: sum(rows.map((r) => r.lines)),
		pads: 2 * table.length,
		parts: end ? 3 : 2,
		wraps: rows.flatMap((r, i) => (r.wrap ? [i] : [])),
	};
}

function tableOf(f: Fit, grow: number) {
	const rhythm = (f.lines * ROW + f.pads * PAD) * f.s;

	return rhythm * (1 + grow) + 2 * RULE + f.table.length - 1;
}

function restOf(f: Fit, grow: number) {
	return f.titleH + tableOf(f, grow) + (f.end?.h ?? 0);
}

function gapOf(f: Fit, grow: number) {
	return (BOX.h - restOf(f, grow)) / (f.parts + 1);
}

function fitted(kit: Kit, list: Chapter[], type: string, year: number) {
	const tried = new Map<number, Fit>();
	const at = (k: number) => {
		const known = tried.get(k);

		if (known) {
			return known;
		}

		const f = fitAt(
			kit,
			list,
			type,
			year,
			Math.round((SCALE.max - SCALE.step * k) * 100) / 100,
		);

		tried.set(k, f);

		return f;
	};
	const anyway = new Set(at(SCALE.normal).wraps);
	const ok = (f: Fit) =>
		gapOf(f, 0) >= GAP && f.wraps.every((i) => anyway.has(i));
	let lo = 0;
	let hi = SCALE.steps;

	while (lo < hi) {
		const mid = Math.floor((lo + hi) / 2);

		if (ok(at(mid))) {
			hi = mid;
		} else {
			lo = mid + 1;
		}
	}

	return at(lo);
}

function dotsAt(b: SkPathBuilder, x: number, w: number, y: number) {
	const n = Math.floor(w / 5);

	if (n < 1) {
		return;
	}

	const step = n > 1 ? (w - 5) / (n - 1) : 0;

	for (let i = 0; i < n; i++) {
		b.addCircle(x + 2.5 + i * step, y, 1);
	}
}

function place(kit: Kit, f: Fit, grow: number): Scene {
	const { s } = f;
	const texts: Scene["texts"] = [];
	const shapes: Scene["shapes"] = [];
	const put = (r: Run, x: number, base: number) => {
		for (const part of r.parts) {
			texts.push({ t: part.t, x: x + part.x, y: base - part.pb });
		}
	};
	const row = ROW * s * (1 + grow);
	const pad = PAD * s * (1 + grow);
	const gap = 7 * s;
	const gut = GUT * s;
	const drop = (row + 0.7 * TYPE.fig * s) / 2;
	const space = Math.max(0, Math.min(gapOf(f, grow), MOST * s));
	let y = BOX.top + (BOX.h - restOf(f, grow) - (f.parts - 1) * space) / 2;
	const titleW =
		sum(f.title.map((p) => p.w)) +
		2 * spaceOf(kit, { face: "display", size: TYPE.title * s, color: "" });
	let x = BOX.x + (BOX.w - titleW) / 2;
	const titleBase = y + Math.max(...f.title.map((p) => p.pb));

	for (const piece of f.title) {
		texts.push({ t: piece.t, x, y: titleBase - piece.pb });
		x += piece.w + (titleW - sum(f.title.map((p) => p.w))) / 2;
	}

	y += f.titleH + space;

	const rules = Skia.PathBuilder.Make();
	const hairs = Skia.PathBuilder.Make();
	const bottom = y + tableOf(f, grow);

	rules.addRect({ x: BOX.x, y, width: BOX.w, height: 2 });
	rules.addRect({ x: BOX.x, y: y + 5, width: BOX.w, height: 1 });
	rules.addRect({ x: BOX.x, y: bottom - 6, width: BOX.w, height: 1 });
	rules.addRect({ x: BOX.x, y: bottom - 2, width: BOX.w, height: 2 });

	let at = y + RULE;

	f.table.forEach((rows, c) => {
		if (c > 0) {
			hairs.addRect({ x: BOX.x, y: at, width: BOX.w, height: 1 });
			at += 1;
		}

		at += pad;

		const dots = Skia.PathBuilder.Make();
		const color = rows[0]?.ink ?? ink.black;

		for (const r of rows) {
			const base = at + drop;
			const from = BOX.x + gut + r.key.w + gap;
			const valueX = BOX.x + BOX.w - r.value.w;
			const to = r.wrap ? BOX.x + BOX.w : valueX - gap;

			if (r.no) {
				texts.push({
					t: r.no.t,
					x: BOX.x,
					y: base - r.no.pb,
				});
			}

			put(r.key, BOX.x + gut, base);
			put(r.value, valueX, r.wrap ? base + row : base);

			dotsAt(dots, from, to - from, base - 1);
			at += r.lines * row;
		}

		at += pad;
		shapes.push({ path: dots.detach(), paint: fill(tint(color, 0.5)) });
	});

	shapes.push({ path: hairs.detach(), paint: fill(kit.theme.line) });
	shapes.push({ path: rules.detach(), paint: fill(kit.theme.fg) });

	if (f.end) {
		const top = bottom + space;
		const { kick, verdict } = f.end;

		texts.push({ t: kick.t, x: BOX.x, y: top });
		texts.push({ t: verdict.t, x: BOX.x, y: top + kick.h + 8 * s });
	}

	return { texts, shapes };
}

function build({ data, fonts, theme }: BuildContext): Scene {
	const kit: Kit = { fonts, theme, pieces: new Map() };
	const list = chapters(data);
	const f = fitted(kit, list, verdictFor(data).type, data.year);
	const spare = gapOf(f, 0) - ROOMY;
	const rhythm = (f.lines * ROW + f.pads * PAD) * f.s;
	const grow =
		spare > 0 ? Math.min(GROW, (spare * (f.parts + 1)) / rhythm) : 0;
	const scene = place(kit, f, grow);
	const kept = new Set(scene.texts.map((text) => text.t.p));

	for (const piece of kit.pieces.values()) {
		if (!kept.has(piece.t.p)) {
			piece.t.p.dispose();
		}
	}

	return scene;
}

export const stats = defineSlide<Scene>({
	id: "stats",
	name: "In numbers",
	ink: ink.black,
	theme: "paper",
	dur: 1,
	skip(data) {
		return chapters(data).length ? false : "No figures recorded this year.";
	},
	build,
	draw(canvas, _t, s) {
		"worklet";

		for (const shape of s.shapes) {
			canvas.drawPath(shape.path, shape.paint);
		}

		for (const text of s.texts) {
			text.t.p.paint(canvas, text.x, text.y);
		}
	},
});
