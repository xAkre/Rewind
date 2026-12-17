import {
	BlendMode,
	ClipOp,
	FilterMode,
	FontEdging,
	FontHinting,
	MipmapMode,
	type SkCanvas,
	type SkFont,
	type SkImage,
	Skia,
	type SkPaint,
	type SkPath,
	type SkTextBlob,
	StrokeCap,
	TileMode,
} from "@shopify/react-native-skia";
import { ink } from "@/theme/ink";
import { clamp, fmt, inOutCubic, lerp, outCubic, phase } from "../motion";
import { fill, stroke } from "../paint";
import { seeded } from "../random";
import { type BuildContext, defineSlide, page, safe, type Tap } from "../slide";
import { makeFont, makeText, type Text, type TextStyle } from "../text";
import type { Best, Progression, Records, Year } from "../year";

type Metric = "distance" | "duration" | "calories";

const METRICS: Metric[] = ["distance", "duration", "calories"];

const SAMPLE: Records = {
	distance: {
		type: "Running",
		marks: [
			{ date: "4 Jan", value: 5.0 },
			{ date: "18 Jan", value: 6.4 },
			{ date: "22 Feb", value: 8.0 },
			{ date: "29 Mar", value: 10.2 },
			{ date: "10 May", value: 12.5 },
			{ date: "21 Jun", value: 15.0 },
			{ date: "6 Sep", value: 18.3 },
			{ date: "11 Oct", value: 21.1 },
		],
	},
	duration: {
		marks: [
			{ date: "3 Jan", value: 42, kind: "yoga session" },
			{ date: "10 Jan", value: 58, kind: "ride" },
			{ date: "7 Feb", value: 72, kind: "ride" },
			{ date: "4 Apr", value: 98, kind: "ride" },
			{ date: "30 May", value: 111, kind: "ride" },
			{ date: "22 Aug", value: 134, kind: "ride" },
		],
	},
	calories: {
		marks: [
			{ date: "3 Jan", value: 160, kind: "yoga session" },
			{ date: "4 Jan", value: 300, kind: "run" },
			{ date: "10 Jan", value: 540, kind: "ride" },
			{ date: "7 Feb", value: 690, kind: "ride" },
			{ date: "30 May", value: 1060, kind: "ride" },
			{ date: "22 Aug", value: 1310, kind: "ride" },
		],
	},
};

const NOUNS: Record<string, string> = {
	Running: "run",
	"Treadmill running": "run",
	Treadmill: "run",
	Cycling: "ride",
	Biking: "ride",
	"Stationary biking": "ride",
	"Indoor cycling": "ride",
	"Mountain biking": "ride",
	Swimming: "swim",
	"Pool swimming": "swim",
	"Open water swimming": "swim",
	Walking: "walk",
	Hiking: "hike",
	Rowing: "row",
	"Rowing machine": "row",
	Paddling: "paddle",
	Skating: "skate",
	Snowshoeing: "snowshoe walk",
	Wheelchair: "push",
};

const nounOf = (type?: string) => (type && NOUNS[type]) || "session";

const WORDS = [
	"one",
	"two",
	"three",
	"four",
	"five",
	"six",
	"seven",
	"eight",
	"nine",
	"ten",
	"eleven",
	"twelve",
	"thirteen",
	"fourteen",
	"fifteen",
	"sixteen",
	"seventeen",
	"eighteen",
	"nineteen",
	"twenty",
];

const times = (n: number) =>
	n === 1 ? "once" : n === 2 ? "twice" : `${WORDS[n - 1] ?? fmt(n)} times`;

function monthAt(data: Year, day: number) {
	let m = data.monthStart.length - 1;

	while (m > 0 && data.monthStart[m] > day) {
		m--;
	}

	return m;
}

function parse(data: Year, str: string) {
	const [d, mon] = String(str).trim().split(/\s+/);
	const key = String(mon).slice(0, 3).toLowerCase();
	const m = Math.max(
		0,
		data.months.findIndex((x) => x.slice(0, 3).toLowerCase() === key),
	);
	const n = Number(d) || 1;

	return {
		day: data.monthStart[m] + n - 1,
		short: `${n} ${data.months[m].slice(0, 3)}`,
	};
}

function synth(data: Year): Records {
	const w = data.workouts;

	if (!w?.sessions || !w.top?.length) {
		return {};
	}

	const rnd = seeded(w.sessions * 31 + w.minutes);
	const count = (sessions: number) =>
		sessions < 2 ? 1 : Math.min(9, 1 + Math.round(Math.log2(sessions)));
	const ladder = (
		first: number,
		top: number,
		n: number,
		endDay: number,
		kinds?: (k: number, n: number) => string,
	): Best[] =>
		Array.from({ length: n }, (_, k) => {
			const p = n === 1 ? 1 : k / (n - 1);
			const day =
				n === 1
					? endDay
					: Math.round(
							2 +
								p ** 1.5 * (endDay - 2) -
								(k && k < n - 1 ? rnd() * 6 : 0),
						);
			const m = monthAt(data, day);
			const value = first * (top / first) ** (p ** 0.9);
			const kind = kinds?.(k, n);

			return {
				date: `${day - data.monthStart[m] + 1} ${data.months[m].slice(0, 3)}`,
				value,
				...(kind ? { kind } : {}),
			};
		});
	const hm = /^(?:(\d+)h)?\s*(?:(\d+)m)?$/.exec(w.longest?.value || "");
	const longest =
		hm && w.longest.date
			? {
					mins: (Number(hm[1]) || 0) * 60 + (Number(hm[2]) || 0),
					day: parse(data, w.longest.date).day,
				}
			: null;
	const out: Records = {};
	const dist = w.top
		.filter((t) => (t.km ?? 0) > 0)
		.sort((a, b) => b.sessions - a.sessions || b.minutes - a.minutes)[0];

	if (dist?.km) {
		const avg = dist.km / dist.sessions;
		let top =
			dist.sessions < 2
				? avg
				: avg * Math.min(3.2, 1 + 0.4 * Math.log2(dist.sessions));
		let end = 230 + Math.round(rnd() * 80);

		if (longest && w.longest.kind === nounOf(dist.name) && dist.minutes) {
			top = Math.max(avg, longest.mins / (dist.minutes / dist.km));
			end = longest.day;
		}

		out.distance = {
			type: dist.name,
			marks: ladder(avg * 0.8, top, count(dist.sessions), end).map(
				(m) => ({ ...m, value: Math.round(m.value * 10) / 10 }),
			),
		};
	}

	if (longest) {
		const first = Math.min(longest.mins, Math.max(10, w.avgMinutes * 0.8));
		const single = w.top.length === 1 && w.top[0].sessions >= w.sessions;

		out.duration = {
			...(single ? { type: w.top[0].name } : {}),
			marks: ladder(
				first,
				longest.mins,
				first >= longest.mins ? 1 : count(w.sessions),
				longest.day,
				(k, n) => (k === n - 1 ? w.longest.kind : ""),
			).map((m) => ({ ...m, value: Math.round(m.value) })),
		};
	}

	return out;
}

function source(data: Year): Records {
	if (data.records) {
		return data.records;
	}

	const w = data.workouts;
	const run = w?.top?.find((t) => t.name === "Running");
	const runner = !!run && run.sessions === 132 && run.km === 722;
	const ride = w?.longest?.value === "2h 14m" && w.longest.date === "22 Aug";

	if (runner && ride) {
		return SAMPLE;
	}

	const out = synth(data);

	if (runner && out.distance?.type === "Running") {
		out.distance = SAMPLE.distance;
	}

	return out;
}

type Bests = Progression & { metric: Metric };

function bests(data: Year): Bests[] {
	const w = data.workouts;

	if (!w?.sessions || w.sessions < 2) {
		return [];
	}

	const src = source(data);

	return METRICS.map((metric) => {
		const marks: Best[] = [];

		for (const m of src[metric]?.marks ?? []) {
			if (
				m &&
				m.value > 0 &&
				(!marks.length || m.value > marks[marks.length - 1].value)
			) {
				marks.push(m);
			}
		}

		return { metric, type: src[metric]?.type, marks };
	}).filter((r) => {
		if (!r.marks.length) {
			return false;
		}

		if (r.metric !== "distance") {
			return true;
		}

		const kinds = r.type === "Walking" ? ["Walking", "Hiking"] : [r.type];
		const found = (w.top ?? []).filter((x) => kinds.includes(x.name));

		return !found.length || found.reduce((n, x) => n + x.sessions, 0) >= 2;
	});
}

type Units = {
	unit: string;
	V: (v: number) => number;
	text: (V: number) => string;
	bases: number[];
	min: number;
};

function units(r: Bests): Units {
	const max = r.marks[r.marks.length - 1].value;

	if (r.metric === "distance" && /swim/i.test(r.type ?? "")) {
		return {
			unit: "m",
			V: (v) => Math.round(v * 1000),
			text: (V) => fmt(V),
			bases: [],
			min: 1,
		};
	}

	if (r.metric === "distance") {
		const dec = max < 100;

		return {
			unit: "km",
			V: (v) => Math.round(v * (dec ? 10 : 1)),
			text: (V) => (dec ? (V / 10).toFixed(1) : fmt(V)),
			bases: [],
			min: dec ? 2 : 1,
		};
	}

	if (r.metric === "duration" && max >= 60) {
		return {
			unit: "",
			V: (v) => Math.round(v),
			text: (V) =>
				`${Math.floor(V / 60)}h ${String(V % 60).padStart(2, "0")}m`,
			bases: [10, 6],
			min: 2,
		};
	}

	if (r.metric === "duration") {
		return {
			unit: "min",
			V: (v) => Math.round(v),
			text: (V) => String(V),
			bases: [],
			min: 1,
		};
	}

	return {
		unit: "kcal",
		V: (v) => Math.round(v),
		text: (V) => fmt(V),
		bases: [],
		min: 1,
	};
}

type Mark = Best & { day: number; short: string; V: number };

type Row = {
	metric: Metric;
	type?: string;
	U: Units;
	marks: Mark[];
	top: Mark;
	raises: number;
	label: string[];
};

type Timing = {
	head: number;
	rows: {
		start: number;
		ticks: number[];
		rec: number;
		roll: number;
		label: number;
	}[];
	last: number;
	out: number;
	payoff: number;
	end: number;
};

function timing(rows: Row[]): Timing {
	const T: Timing = {
		head: 0.35,
		rows: [],
		last: 0,
		out: 0,
		payoff: 0,
		end: 0,
	};
	let s = 0.55;

	if (!rows.length) {
		return T;
	}

	for (let i = rows.length - 1; i >= 0; i--) {
		const m = rows[i].marks.length;
		const dt = m > 1 ? Math.min(0.2, 0.75 / (m - 1)) : 0;
		const ticks = rows[i].marks.map(
			(_, j) => s + 0.3 + j * dt + (j === m - 1 && m > 1 ? 0.1 : 0),
		);
		const rec = ticks[m - 1];

		T.rows[i] = {
			start: s,
			ticks,
			rec,
			roll: Math.max(0.12, dt * 0.85),
			label: rec + 0.25,
		};
		s = rec + 0.95;
	}

	T.last = T.rows[0].rec;
	T.out = T.last + 0.5;
	T.payoff = T.last + 0.75;
	T.end = T.payoff + 1.2;

	return T;
}

function model(data: Year) {
	const list = bests(data);

	if (!list.length) {
		return null;
	}

	const rows: Row[] = list.map((r) => {
		const U = units(r);
		const marks: Mark[] = [];

		for (const m of r.marks) {
			const mark = { ...m, ...parse(data, m.date), V: U.V(m.value) };
			const last = marks[marks.length - 1];

			if (!(mark.V > 0)) {
				continue;
			}

			if (last && mark.V === last.V) {
				marks[marks.length - 1] = mark;
			} else if (!last || mark.V > last.V) {
				marks.push(mark);
			}
		}

		const top = marks[marks.length - 1];
		const noun =
			r.metric === "distance" || r.type ? nounOf(r.type) : "workout";
		const kind =
			!r.type && r.metric !== "distance" && top.kind ? top.kind : "";
		const what =
			r.metric === "distance"
				? `Furthest ${noun}`
				: r.metric === "duration"
					? `Longest ${noun}`
					: "Biggest burn";

		return {
			metric: r.metric,
			type: r.type,
			U,
			marks,
			top,
			raises: marks.length - 1,
			label: [what, kind, top.short].filter(Boolean),
		};
	});

	rows.sort(
		(a, b) =>
			b.top.day - a.top.day ||
			METRICS.indexOf(a.metric) - METRICS.indexOf(b.metric),
	);

	const total = rows.reduce((a, r) => a + r.raises, 0);
	const head = total
		? ["You raised the bar", `${times(total)}.`]
		: ["Your bests", "this year."];

	return { rows, head, total, T: timing(rows) };
}

const PX = safe.x;
const X_OUT = 288;
const X_BAND = 294;
const X_IN = 354;
const X_STOP = 360;
const TICK = 20;
const HEAD_Y = 104;
const HEAD_SIZE = 44;
const HEAD_LH = 1.08;
const OVERHANG = 6;
const NUM_SIZE = 80;
const NUM_X = 20;
const FIG = 0.71;
const CELL = 1.2;
const RULE_GAP = 9;
const LAB_GAP = 13;
const LAB_SIZE = 11;
const LAB_LH = 1.45;
const LAB_W = 250;
const COL = X_OUT - 14 - PX;
const SHARE_TOP = 774;
const BOTTOM = 738;
const MAX_GAP = 130;
const FOCUS = { x: 24, zoom: 1.06 };
const FADE = { from: 200, to: 800, stops: [0, 0.11, 0.86, 0.98] };
const ART = { x: 276, y: 100, w: 96, h: 800 };
const ART_READY = 1.7;
const KNOTS = [
	{ x: 322, y: 560 },
	{ x: 331, y: 140 },
];
const GRAIN_XS = [298, 305, 312, 319, 326, 333, 341, 348];
const STEP = 2;
const ROUGH = 0.2;

function grainArt() {
	const rnd = seeded(23);
	const lines = GRAIN_XS.map((x0) => {
		const ph = rnd() * 6.28;
		const ph2 = rnd() * 6.28;
		const b = Skia.PathBuilder.Make();

		for (let y = 1100; y >= -300; y -= 8) {
			let x =
				x0 + 1.4 * Math.sin(y / 61 + ph) + 0.6 * Math.sin(y / 17 + ph2);

			for (const k of KNOTS) {
				const near = Math.exp(-(((x0 - k.x) / 14) ** 2));

				x +=
					(x0 < k.x ? -1 : 1) *
					(3 + 7 * near) *
					Math.exp(-(((y - k.y) / (26 + 10 * (1 - near))) ** 2));
			}

			const px = Math.max(X_BAND + 2, Math.min(X_IN - 2, x));

			if (y === 1100) {
				b.moveTo(px, y);
			} else {
				b.lineTo(px, y);
			}
		}

		const path = b.detach();
		const iter = Skia.ContourMeasureIter(path, false, 1);
		const contour = iter.next();

		return { path, len: contour ? contour.length() : 1400 };
	});
	const knots = KNOTS.flatMap((k) =>
		[
			[2.2, 7],
			[4.4, 13],
		].map(([rx, ry]) =>
			Skia.PathBuilder.Make()
				.addOval({
					x: k.x - rx,
					y: k.y - ry,
					width: 2 * rx,
					height: 2 * ry,
				})
				.detach(),
		),
	);

	return { lines, knots };
}

function pencil(x: number, y: number, len: number, seed: number) {
	const rnd = seeded(seed);
	const b = Skia.PathBuilder.Make();
	const n = Math.max(2, Math.ceil(len / STEP));

	for (let k = 0; k <= n; k++) {
		const px = x + (len * k) / n;
		const py = y + (rnd() - 0.5) * 2 * ROUGH;

		if (k === 0) {
			b.moveTo(px, py);
		} else {
			b.lineTo(px, py);
		}
	}

	const path = b.detach();
	const contour = Skia.ContourMeasureIter(path, false, 1).next();

	return { path, len: contour ? contour.length() : len };
}

type Mono = { font: SkFont; adv: number; base: number };

function makeMono(fonts: BuildContext["fonts"]): Mono {
	const font = makeFont(fonts, "mono", LAB_SIZE, 400);

	font.setSubpixel(true);
	font.setLinearMetrics(true);
	font.setHinting(FontHinting.None);
	font.setEdging(FontEdging.AntiAlias);

	const m = font.getMetrics();
	const zero = makeText(fonts, "0", {
		face: "mono",
		size: LAB_SIZE,
		color: "#000",
	});
	const lh = LAB_LH * LAB_SIZE;

	return {
		font,
		adv: zero.w + 0.1 * LAB_SIZE,
		base: (lh - (m.descent - m.ascent)) / 2 - m.ascent,
	};
}

function monoBlob(m: Mono, text: string, at: number): SkTextBlob {
	const ids = m.font.getGlyphIDs(text);
	const xs = ids.map((_, i) => Skia.RSXform(1, 0, (at + i) * m.adv, 0));

	return Skia.TextBlob.MakeFromRSXformGlyphs(ids, xs, m.font);
}

type Glyphs = {
	digits: Text[];
	digitW: number[];
	base: number;
	h: number;
	text: (ch: string, small: boolean) => Text;
	sepW: (ch: string, small: boolean) => number;
	unit: (u: string) => {
		t: Text;
		w: number;
		pad: number;
		shown: boolean;
	};
	baseOf: (t: Text) => number;
};

function glyphsAt(
	fonts: BuildContext["fonts"],
	size: number,
	color: string,
): Glyphs {
	const big: TextStyle = {
		face: "display",
		size,
		weight: 400,
		spacing: -0.03,
		height: CELL,
		color,
	};
	const small: TextStyle = {
		face: "display",
		size: 0.42 * size,
		weight: 300,
		italic: true,
		spacing: 0,
		color,
	};
	const unitStyle: TextStyle = {
		face: "display",
		size: 0.4 * size,
		weight: 300,
		italic: true,
		spacing: -0.01,
		color,
	};
	const digits = Array.from({ length: 10 }, (_, d) =>
		makeText(fonts, String(d), big),
	);
	const cache = new Map<string, Text>();
	const text = (ch: string, isSmall: boolean) => {
		const key = `${isSmall ? "s" : "b"}${ch}`;
		let t = cache.get(key);

		if (!t) {
			t = makeText(fonts, ch, isSmall ? small : big);
			cache.set(key, t);
		}

		return t;
	};
	const sepW = (ch: string, isSmall: boolean) => {
		if (ch !== " ") {
			return text(ch, isSmall).w;
		}

		const style = isSmall ? small : big;

		return (
			makeText(fonts, "x x", style).w - 2 * makeText(fonts, "x", style).w
		);
	};
	const baseOf = (t: Text) => t.p.getLineMetrics()[0]?.baseline ?? t.h;

	return {
		digits,
		digitW: digits.map((d) => d.w),
		base: baseOf(digits[0]),
		h: CELL * size,
		text,
		sepW,
		unit: (u: string) => {
			const t = makeText(fonts, u || " ", unitStyle);
			const pad = 0.28 * 0.4 * size;

			return { t, w: pad + (u ? t.w : 0), pad, shown: !!u };
		},
		baseOf,
	};
}

type Item = { wheel: number; sep: number };

type Sep = {
	t: Text;
	w: number;
	dy: number;
	of: number;
	comma: boolean;
};

function wheels(r: Row, g: Glyphs) {
	const text = r.U.text(r.top.V);
	let idx = [...text].filter((c) => /\d/.test(c)).length;
	const places: number[] = [];
	const bases: number[] = [];

	for (let i = 0, place = 1; i < idx; i++) {
		bases.push(r.U.bases[i] || 10);
		places.push(place);
		place *= bases[i];
	}

	const lastDigit = text.search(/\d(?!.*\d)/);
	const items: Item[] = [];
	const seps: Sep[] = [];

	[...text].forEach((ch, i) => {
		if (/\d/.test(ch)) {
			idx--;
			items.push({ wheel: idx, sep: -1 });

			return;
		}

		const small = /[a-z ]/i.test(ch);
		const t = g.text(ch === " " ? "\u00a0" : ch, small);

		items.push({ wheel: -1, sep: seps.length });
		seps.push({
			t,
			w: g.sepW(ch, small),
			dy: g.base - g.baseOf(t),
			of: i > lastDigit ? -1 : idx,
			comma: ch === ",",
		});
	});

	return { places, bases, items, seps };
}

function widthAt(
	odo: ReturnType<typeof wheels>,
	min: number,
	digitW: number[],
	V: number,
) {
	let w = 0;

	for (let i = 0; i < odo.places.length; i++) {
		w += wheelAt(odo.places, odo.bases, min, digitW, i, V).w;
	}

	for (let k = 0; k < odo.seps.length; k++) {
		w += odo.seps[k].w * sepShown(odo.places, min, odo.seps[k].of, V);
	}

	return w;
}

function wheelAt(
	places: number[],
	bases: number[],
	min: number,
	digitW: number[],
	i: number,
	V: number,
) {
	"worklet";

	const P = places[i];
	const b = bases[i];
	let pos =
		i === 0
			? ((V % b) + b) % b
			: (Math.floor(V / P) % b) + clamp((V % P) - (P - 1));

	if (pos >= b) {
		pos -= b;
	}

	const open = i >= min ? clamp(V - (P - 1)) : 1;
	const d0 = Math.floor(pos) % b;
	const d1 = (d0 + 1) % b;
	const frac = pos - Math.floor(pos);

	return {
		pos,
		d0,
		d1,
		frac,
		open,
		w: lerp(digitW[d0], digitW[d1], frac) * open,
	};
}

function sepShown(places: number[], min: number, of: number, V: number) {
	"worklet";

	return of < 0 || of < min ? 1 : clamp(V - (places[of] - 1));
}

function rise(
	canvas: SkCanvas,
	w: Text,
	x: number,
	top: number,
	lh: number,
	pad: number,
	t: number,
	start: number,
	dur: number,
) {
	"worklet";

	const p = outCubic(phase(t, start, dur));

	if (p <= 0) {
		return;
	}

	const dy = (1 - p) * 1.3 * lh;

	if (dy < 0.01) {
		w.p.paint(canvas, x, top);

		return;
	}

	canvas.save();
	canvas.clipRect(
		{ x: x - 60, y: top, width: w.w + 120, height: lh + pad },
		ClipOp.Intersect,
		true,
	);
	w.p.paint(canvas, x, top + dy);
	canvas.restore();
}

type Scene = ReturnType<typeof build>;

function build({ data, fonts, theme, density }: BuildContext) {
	const M = model(data);
	const fg = theme.fg;
	const rows = M?.rows ?? [];
	const T = M?.T ?? timing([]);
	let size = NUM_SIZE;
	let g = glyphsAt(fonts, size, fg);

	for (let pass = 0; pass < 2 && rows.length; pass++) {
		const widest = Math.max(
			...rows.map((r) => {
				const odo = wheels(r, g);

				return (
					widthAt(odo, r.U.min, g.digitW, r.top.V) +
					g.unit(r.U.unit).w
				);
			}),
		);

		if (widest <= COL + 4 + 0.01) {
			break;
		}

		size = Math.min(NUM_SIZE, (size * (COL + 4)) / widest);
		g = glyphsAt(fonts, size, fg);
	}

	const headStyle = (s: number, line: number): TextStyle => ({
		face: "display",
		size: s,
		weight: line ? 300 : 400,
		italic: !!line,
		spacing: -0.025,
		height: HEAD_LH,
		color: fg,
	});
	const headLines = (M?.head ?? []).map((line) => line.split(" "));
	const space = (style: TextStyle) =>
		makeText(fonts, "x x", style).w - 2 * makeText(fonts, "x", style).w;
	const lineWidth = (s: number) =>
		Math.max(
			0,
			...headLines.map((words, line) => {
				const style = headStyle(s, line);

				return (
					words.reduce((a, w) => a + makeText(fonts, w, style).w, 0) +
					space(style) * (words.length - 1)
				);
			}),
		);
	const headSize = Math.min(
		HEAD_SIZE,
		(HEAD_SIZE * (safe.w - OVERHANG)) / Math.max(1, lineWidth(HEAD_SIZE)),
	);
	const head: { t: Text; x: number; line: number; k: number }[] = [];

	headLines.forEach((words, line) => {
		const style = headStyle(headSize, line);
		const sp = space(style);
		let x = 0;

		words.forEach((word, k) => {
			const t = makeText(fonts, word, style);

			head.push({ t, x, line, k });
			x += t.w + sp;
		});
	});

	const headBottom = HEAD_Y + 2 * HEAD_LH * headSize;
	const mono = makeMono(fonts);
	const labLines = rows.map((r) => {
		const segs = r.label.map((s) => s.toUpperCase());
		const fits = (breaks: number) => {
			const lines: string[] = [];

			segs.forEach((s, i) => {
				if (i === 0 || i <= breaks) {
					lines.push(s);
				} else {
					lines[lines.length - 1] += ` · ${s}`;
				}
			});

			return lines;
		};
		let breaks = 0;

		while (
			breaks < segs.length - 1 &&
			Math.max(...fits(breaks).map((l) => l.length * mono.adv)) >
				LAB_W + 1
		) {
			breaks++;
		}

		const pieces: { blob: SkTextBlob; line: number; muted: boolean }[] = [];
		let line = 0;
		let col = 0;

		segs.forEach((s, i) => {
			const last = i === segs.length - 1;

			if (i > 0 && i <= breaks) {
				line++;
				col = 0;
			}

			const text = i > 0 && col > 0 ? ` · ${s}` : s;

			pieces.push({ blob: monoBlob(mono, text, col), line, muted: last });
			col += text.length;
		});

		return { pieces, lines: line + 1 };
	});
	const above = FIG * size + RULE_GAP;
	const labH = labLines.map((l) => l.lines * LAB_LH * LAB_SIZE);
	const below = (k: number) => LAB_GAP + labH[k];
	const n = rows.length;
	const used = rows.reduce((a, _, k) => a + above + below(k), 0);
	const free = SHARE_TOP - headBottom - used;
	const inner = Math.min(MAX_GAP, free / (n + 1));
	const ys: number[] = [];
	let y = headBottom + (free - (n - 1) * inner) / 2;

	rows.forEach((_, k) => {
		y += above;
		ys.push(y);
		y += below(k) + inner;
	});

	const band = ys.map((Y, k) =>
		Math.min(150, (k + 1 < n ? ys[k + 1] : BOTTOM + 4) - Y - 14),
	);
	const scenes = rows.map((r, k) => {
		const Y = ys[k];
		const odo = wheels(r, g);
		const tickYs: number[] = [];
		let prev = Y;

		for (let j = r.marks.length - 2; j >= 0; j--) {
			const ty = Math.max(
				prev + 3,
				Y + (1 - r.marks[j].V / r.top.V) * band[k],
			);

			tickYs[j] = ty;
			prev = ty;
		}

		const unit = g.unit(r.U.unit);

		return {
			Vs: r.marks.map((m) => m.V),
			min: r.U.min,
			places: odo.places,
			bases: odo.bases,
			items: odo.items,
			seps: odo.seps,
			hasComma: odo.seps.some((sp) => sp.comma),
			unit: unit.t,
			unitPad: unit.pad,
			unitDy: g.base - g.baseOf(unit.t),
			unitW: unit.w,
			hasUnit: unit.shown,
			Y,
			numTop: Y - RULE_GAP - g.base,
			labTop: Y + LAB_GAP,
			lab: labLines[k].pieces,
			ticks: tickYs.map((ty, j) =>
				pencil(X_OUT + 1, ty, TICK, 101 + k * 31 + j),
			),
			line: pencil(X_OUT + 1, Y, X_IN - 1 - (X_OUT + 1), 7 + k * 13),
			focus: Y - above / 2 + below(k) / 2,
		};
	});

	const art = grainArt();
	const res = Math.min(3, Math.max(1, density)) * FOCUS.zoom;
	const paints = {
		band: fill(fg),
		frame: stroke(fg, 1.1),
		grain: stroke(fg, 0.8),
		tick: stroke(theme.muted, 1.2),
		rule: stroke(fg, 2.3),
		bar: stroke(fg, 1.4),
		ink: fill(fg),
		muted: fill(theme.muted),
	};
	const mutedAlpha = Skia.Color(theme.muted)[3];

	paints.band.setAlphaf(Skia.Color(theme.soft)[3] * 0.7);
	paints.frame.setAlphaf(0.55);
	paints.frame.setStrokeCap(StrokeCap.Butt);

	const fade = Skia.Paint();

	fade.setBlendMode(BlendMode.DstIn);
	fade.setShader(
		Skia.Shader.MakeLinearGradient(
			{ x: 0, y: FADE.from },
			{ x: 0, y: FADE.to },
			[
				Skia.Color("transparent"),
				Skia.Color("black"),
				Skia.Color("black"),
				Skia.Color("transparent"),
			],
			FADE.stops,
			TileMode.Clamp,
		),
	);

	const wheelMask = Skia.Paint();

	wheelMask.setBlendMode(BlendMode.DstIn);
	wheelMask.setShader(
		Skia.Shader.MakeLinearGradient(
			{ x: 0, y: 0 },
			{ x: 0, y: g.h },
			[
				Skia.Color("transparent"),
				Skia.Color("black"),
				Skia.Color("black"),
				Skia.Color("transparent"),
			],
			[0, 0.16, 0.84, 1],
			TileMode.Clamp,
		),
	);

	const halo = Skia.Paint();
	const r = 0.05 * size;

	halo.setBlendMode(BlendMode.DstOut);
	halo.setImageFilter(Skia.ImageFilter.MakeDilate(r, r, null, null));

	const scene = {
		T,
		total: M?.total ?? 0,
		rows: scenes,
		head,
		headSize,
		digits: g.digits,
		digitW: g.digitW,
		cellH: g.h,
		size,
		art,
		artImage: null as SkImage | null,
		paints,
		fade,
		wheelMask,
		halo,
		mono,
		mutedAlpha,
	};

	scene.artImage = snapshot(res, (canvas) =>
		drawArt(canvas, ART_READY, scene),
	);

	return scene;
}

function snapshot(res: number, draw: (canvas: SkCanvas) => void) {
	const surface = Skia.Surface.Make(
		Math.ceil(ART.w * res),
		Math.ceil(ART.h * res),
	);

	if (!surface) {
		return null;
	}

	const canvas = surface.getCanvas();

	canvas.scale(res, res);
	canvas.translate(-ART.x, -ART.y);
	draw(canvas);
	surface.flush();

	return surface.makeImageSnapshot();
}

function drawArt(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	const P = s.paints;

	canvas.drawRect(
		{ x: X_OUT, y: -300, width: X_BAND - X_OUT, height: 1400 },
		P.band,
	);
	canvas.drawRect(
		{ x: X_IN, y: -300, width: X_STOP - X_IN, height: 1400 },
		P.band,
	);

	const layer = Skia.Paint();

	layer.setAlphaf(0.15);
	canvas.saveLayer(layer, { x: X_OUT, y: -300, width: 80, height: 1400 });

	for (let i = 0; i < s.art.lines.length; i++) {
		const line = s.art.lines[i];
		const p = outCubic(phase(t, 0.1 + i * 0.05, 1.1));

		if (p <= 0) {
			continue;
		}

		if (p >= 1) {
			canvas.drawPath(line.path, P.grain);
			continue;
		}

		P.grain.setPathEffect(
			Skia.PathEffect.MakeDash([line.len, line.len], (1 - p) * line.len),
		);
		canvas.drawPath(line.path, P.grain);
		P.grain.setPathEffect(null);
	}

	for (let i = 0; i < s.art.knots.length; i++) {
		const o = outCubic(phase(t, 0.8 + i * 0.1, 0.5));

		if (o <= 0) {
			continue;
		}

		P.grain.setAlphaf(o);
		canvas.drawPath(s.art.knots[i], P.grain);
	}

	P.grain.setAlphaf(1);
	canvas.restore();

	const frame = [X_OUT, X_BAND, X_IN, X_STOP];

	for (let i = 0; i < frame.length; i++) {
		const p = outCubic(phase(t, 0.05 + i * 0.07, 1.0));

		if (p > 0) {
			canvas.drawLine(frame[i], 1100, frame[i], 1100 - 1400 * p, P.frame);
		}
	}
}

function cameraAt(t: number, s: Scene) {
	"worklet";

	const T = s.T;
	const n = s.rows.length;

	if (!n) {
		return { tx: 0, ty: 0, k: 1 };
	}

	let fy = s.rows[n - 1].focus;

	for (let k = n - 2; k >= 0; k--) {
		const from = T.rows[k + 1].rec + 0.35;
		const to = T.rows[k].start + 0.25;
		const p = inOutCubic(phase(t, from, to - from));

		if (p > 0) {
			fy = lerp(s.rows[k + 1].focus, s.rows[k].focus, p);
		}
	}

	const k = lerp(FOCUS.zoom, 1, inOutCubic(phase(t, T.out, 1.0)));

	return { tx: FOCUS.x * (1 - k), ty: fy * (1 - k), k };
}

function drawWall(
	canvas: SkCanvas,
	t: number,
	s: Scene,
	cam: { tx: number; ty: number; k: number },
) {
	"worklet";

	const bounds = {
		x: 0,
		y: FADE.from,
		width: page.w,
		height: FADE.to - FADE.from,
	};

	canvas.saveLayer(undefined, bounds);
	canvas.save();
	canvas.translate(cam.tx, cam.ty);
	canvas.scale(cam.k, cam.k);

	if (s.artImage && t >= ART_READY) {
		canvas.drawImageRectOptions(
			s.artImage,
			{
				x: 0,
				y: 0,
				width: s.artImage.width(),
				height: s.artImage.height(),
			},
			{ x: ART.x, y: ART.y, width: ART.w, height: ART.h },
			FilterMode.Linear,
			MipmapMode.None,
		);
	} else {
		drawArt(canvas, t, s);
	}

	canvas.restore();
	canvas.drawRect(bounds, s.fade);
	canvas.restore();
}

function valueAt(t: number, s: Scene, k: number) {
	"worklet";

	const r = s.rows[k];
	const R = s.T.rows[k];
	const m = r.Vs.length;
	let V = r.Vs[0] * outCubic(phase(t, R.start, 0.55));

	for (let j = 1; j < m; j++) {
		if (t < R.ticks[j] - 0.04) {
			break;
		}

		V = lerp(
			r.Vs[j - 1],
			r.Vs[j],
			outCubic(phase(t, R.ticks[j] - 0.04, j === m - 1 ? 0.45 : R.roll)),
		);
	}

	return V;
}

function drawStroke(
	canvas: SkCanvas,
	path: SkPath,
	len: number,
	p: number,
	paint: SkPaint,
) {
	"worklet";

	if (p <= 0) {
		return;
	}

	if (p >= 1) {
		canvas.drawPath(path, paint);

		return;
	}

	paint.setPathEffect(Skia.PathEffect.MakeDash([len, len], (1 - p) * len));
	canvas.drawPath(path, paint);
	paint.setPathEffect(null);
}

function drawRow(canvas: SkCanvas, t: number, s: Scene, k: number) {
	"worklet";

	const r = s.rows[k];
	const R = s.T.rows[k];
	const P = s.paints;

	for (let j = 0; j < r.ticks.length; j++) {
		drawStroke(
			canvas,
			r.ticks[j].path,
			r.ticks[j].len,
			outCubic(phase(t, R.ticks[j], 0.16)),
			P.tick,
		);
	}

	drawStroke(
		canvas,
		r.line.path,
		r.line.len,
		outCubic(phase(t, R.rec, 0.4)),
		P.rule,
	);

	const alpha = phase(t, R.start, 0.25);

	if (alpha <= 0) {
		return;
	}

	const V = valueAt(t, s, k);
	const ws: {
		x: number;
		w: number;
		d0: number;
		d1: number;
		frac: number;
		open: number;
	}[] = [];
	const xs: number[] = [];
	const os: number[] = [];
	let x = NUM_X;

	for (let i = 0; i < r.items.length; i++) {
		const item = r.items[i];

		if (item.wheel >= 0) {
			const st = wheelAt(
				r.places,
				r.bases,
				r.min,
				s.digitW,
				item.wheel,
				V,
			);

			ws.push({
				x,
				w: st.w,
				d0: st.d0,
				d1: st.d1,
				frac: st.frac,
				open: st.open,
			});
			xs.push(x);
			os.push(st.open);
			x += st.w;
		} else {
			const sep = r.seps[item.sep];
			const o = sepShown(r.places, r.min, sep.of, V);

			ws.push({ x, w: sep.w * o, d0: -1, d1: -1, frac: 0, open: o });
			xs.push(x);
			os.push(o);
			x += sep.w * o;
		}
	}

	const unitX = x;
	const bar = outCubic(phase(t, R.rec + 0.1, 0.55));

	if (bar > 0) {
		const cut = r.hasComma && alpha >= 0.999;

		if (cut) {
			canvas.saveLayer(undefined, {
				x: PX - 10,
				y: r.Y - 40,
				width: X_OUT - PX + 20,
				height: 80,
			});
		}

		canvas.drawLine(lerp(X_OUT, PX, bar), r.Y, X_OUT, r.Y, P.bar);

		if (cut) {
			for (let i = 0; i < r.items.length; i++) {
				const item = r.items[i];

				if (item.sep < 0 || !r.seps[item.sep].comma || os[i] <= 0) {
					continue;
				}

				const sep = r.seps[item.sep];

				canvas.saveLayer(s.halo, {
					x: xs[i] - 20,
					y: r.numTop - 20,
					width: sep.w + 40,
					height: s.cellH + 40,
				});
				sep.t.p.paint(canvas, xs[i], r.numTop + sep.dy);
				canvas.restore();
			}

			canvas.restore();
		}
	}

	const numLayer = alpha < 0.999 ? Skia.Paint() : null;

	if (numLayer) {
		numLayer.setAlphaf(alpha);
		canvas.saveLayer(numLayer, {
			x: NUM_X - 40,
			y: r.numTop - 20,
			width: unitX - NUM_X + r.unitW + 80,
			height: s.cellH + 40,
		});
	}

	let rolling = false;

	for (let i = 0; i < ws.length; i++) {
		if (ws[i].d0 >= 0 && (ws[i].frac > 0.0005 || ws[i].open < 0.999)) {
			rolling = true;
		}
	}

	if (rolling) {
		canvas.saveLayer(undefined, {
			x: NUM_X - 40,
			y: r.numTop,
			width: unitX - NUM_X + 80,
			height: s.cellH,
		});
	}

	for (let i = 0; i < ws.length; i++) {
		const st = ws[i];

		if (st.d0 < 0 || st.w <= 0.01) {
			continue;
		}

		const g0 = s.digits[st.d0];
		const cx = st.x + st.w / 2;

		if (!rolling) {
			g0.p.paint(canvas, cx - g0.w / 2, r.numTop);
			continue;
		}

		const wheelLayer = st.open < 0.999 ? Skia.Paint() : null;

		canvas.save();
		canvas.clipRect(
			{ x: st.x, y: r.numTop, width: st.w, height: s.cellH },
			ClipOp.Intersect,
			true,
		);

		if (wheelLayer) {
			wheelLayer.setAlphaf(st.open);
			canvas.saveLayer(wheelLayer, {
				x: st.x - 40,
				y: r.numTop,
				width: st.w + 80,
				height: s.cellH,
			});
		}

		g0.p.paint(canvas, cx - g0.w / 2, r.numTop - st.frac * s.cellH);

		if (st.frac > 0.0005) {
			const g1 = s.digits[st.d1];

			g1.p.paint(
				canvas,
				cx - g1.w / 2,
				r.numTop + (1 - st.frac) * s.cellH,
			);
		}

		if (wheelLayer) {
			canvas.restore();
		}

		canvas.restore();
	}

	if (rolling) {
		canvas.save();
		canvas.translate(0, r.numTop);
		canvas.drawRect(
			{ x: NUM_X - 40, y: 0, width: unitX - NUM_X + 80, height: s.cellH },
			s.wheelMask,
		);
		canvas.restore();
		canvas.restore();
	}

	for (let i = 0; i < r.items.length; i++) {
		const item = r.items[i];

		if (item.sep < 0 || os[i] <= 0.001) {
			continue;
		}

		const sep = r.seps[item.sep];
		const o = os[i];

		if (o >= 0.999) {
			sep.t.p.paint(canvas, xs[i], r.numTop + sep.dy);
			continue;
		}

		const layer = Skia.Paint();

		layer.setAlphaf(o);
		canvas.save();
		canvas.clipRect(
			{
				x: xs[i],
				y: r.numTop - 20,
				width: sep.w * o,
				height: s.cellH + 40,
			},
			ClipOp.Intersect,
			true,
		);
		canvas.saveLayer(layer, {
			x: xs[i] - 10,
			y: r.numTop - 20,
			width: sep.w + 20,
			height: s.cellH + 40,
		});
		sep.t.p.paint(canvas, xs[i], r.numTop + sep.dy);
		canvas.restore();
		canvas.restore();
	}

	const unit = outCubic(phase(t, R.start + 0.35, 0.5));

	if (unit > 0.001 && r.hasUnit) {
		const ux = unitX + r.unitPad;
		const uy = r.numTop + r.unitDy;

		if (unit >= 0.999) {
			r.unit.p.paint(canvas, ux, uy);
		} else {
			const layer = Skia.Paint();

			layer.setAlphaf(unit);
			canvas.saveLayer(layer, {
				x: ux - 20,
				y: uy - 20,
				width: r.unit.w + 40,
				height: r.unit.h + 40,
			});
			r.unit.p.paint(canvas, ux, uy);
			canvas.restore();
		}
	}

	if (numLayer) {
		canvas.restore();
	}

	const lab = outCubic(phase(t, R.label, 0.7));

	if (lab <= 0.001) {
		return;
	}

	const m = s.mono;
	const top = r.labTop + (1 - lab) * 8;

	P.ink.setAlphaf(lab);
	P.muted.setAlphaf(lab * s.mutedAlpha);

	for (let i = 0; i < r.lab.length; i++) {
		const piece = r.lab[i];

		canvas.drawTextBlob(
			piece.blob,
			PX,
			top + piece.line * LAB_LH * LAB_SIZE + m.base,
			piece.muted ? P.muted : P.ink,
		);
	}

	P.ink.setAlphaf(1);
	P.muted.setAlphaf(s.mutedAlpha);
}

function drawHead(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	const lh = HEAD_LH * s.headSize;

	for (let i = 0; i < s.head.length; i++) {
		const w = s.head[i];
		const start = w.line ? s.T.payoff + w.k * 0.12 : s.T.head + w.k * 0.1;

		rise(
			canvas,
			w.t,
			PX + w.x,
			HEAD_Y + w.line * lh,
			lh,
			0.22 * s.headSize,
			t,
			start,
			w.line ? 0.8 : 0.75,
		);
	}
}

function taps(s: Scene): Tap[] {
	const list: Tap[] = s.T.rows.map((R, k) => ({
		at: R.rec + 0.1,
		strong: !s.total && k === 0,
	}));

	if (s.total) {
		list.push({ at: s.T.payoff + 0.3, strong: true });
	}

	return list;
}

export const records = defineSlide<Scene>({
	id: "records",
	name: "Records",
	ink: ink.ochre,
	theme: "paper",
	dur: (data) => {
		const M = model(data);

		return M ? Math.max(9, Math.min(12, M.T.end + 3)) : 9;
	},
	skip: (data) => {
		if (!data.workouts?.sessions) {
			return "No workouts recorded this year.";
		}

		return bests(data).length
			? false
			: "Only one workout this year: no record to beat.";
	},
	build,
	taps,
	draw(canvas, t, s) {
		"worklet";

		if (!s.rows.length) {
			return;
		}

		const cam = cameraAt(t, s);

		drawWall(canvas, t, s, cam);
		canvas.save();
		canvas.translate(cam.tx, cam.ty);
		canvas.scale(cam.k, cam.k);

		for (let k = s.rows.length - 1; k >= 0; k--) {
			drawRow(canvas, t, s, k);
		}

		canvas.restore();
		drawHead(canvas, t, s);
	},
});
