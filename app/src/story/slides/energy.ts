import {
	BlendMode,
	ClipOp,
	FilterMode,
	MipmapMode,
	type SkCanvas,
	type SkImage,
	Skia,
	type SkPaint,
	type SkPath,
	type SkRect,
	StrokeCap,
	TileMode,
} from "@shopify/react-native-skia";
import { ink } from "@/theme/ink";
import {
	clamp,
	cssEase,
	fmt,
	inOutCubic,
	lerp,
	outBack,
	outCubic,
	outQuart,
	phase,
} from "../motion";
import { eraser, faded, fill, stroke } from "../paint";
import { seeded } from "../random";
import { type BuildContext, defineSlide, page, safe } from "../slide";
import { dateOf, LATE, sinceOf, spanOf } from "../span";
import { makeFont, makeText, type Text } from "../text";
import { drawNumber, makeDigits, makeLine, numberWidth } from "../words";
import type { Year } from "../year";

const OX = safe.x;
const OY = safe.top;
const W = safe.w;

const T = {
	lead: 0.35,
	roll: 0.7,
	unit: 1.6,
	cam: 2.35,
	camDur: 1,
	year: 2.85,
	base: 2.8,
	sweep: 2.95,
	sweepDur: 1.8,
	find: 4.9,
	findDur: 1,
	ring: 5.6,
	note: 5.85,
	out: 6.6,
	outDur: 0.9,
};
const DUR = 10;

const HEAD_Y0 = 286;
const HEAD_Y = 27;
const NOTE_Y = 210;
const TOP = 368;
const BASE = 636;
const H = BASE - TOP;
const MAX_OTHER = 0.84;
const BREAK_AT = 0.22;
const TYPICAL_H = 0.3;
const BREAK_Y = BASE - 0.9 * H;
const ZOOM = 6.5;
const LAG = 7;
const TICK = 21;
const GAP = 29;
const NUM_PX = 60;
const NUM_MIN = 44;
const LINE = 26;

const ODO = { size: 84, cell: 1.2, spacing: -0.03 };
const ODO_H = ODO.size * ODO.cell;
const ODO_NUDGE = (-ODO.spacing * ODO.size) / 2;
const LEAD = { size: 30, height: 1.12, pad: 6, spacing: -0.01 };
const LEAD_NUDGE = (-LEAD.spacing * LEAD.size) / 2;
const LABEL = { size: 12, spacing: 0.16 };
const NUM_SPACING = -0.03;
const UNIT = { size: 26, height: 1.15, overlap: 8 };
const WHY = { size: 20, height: 1.3 };
const LAND = { dur: 0.8, rise: 0.42, blur: 5 };

const FADE_AT = 0.15;
const FADE_DUR = 0.6;
const SLOPE = 0.4;
const RAMP = 110;
const LOW = OY + BASE - 10;
const KO = 14;
const LIFTED = 390 + 14 + RAMP;

type Workout = { kind: string; minutes: number };

type Best = Year["energy"]["best"] & { workouts?: Workout[] };

type Box = { x: number; y: number; w: number; h: number };

const NOUN: Record<string, string> = {
	strength: "strength session",
	weights: "weights session",
	yoga: "yoga class",
	pilates: "Pilates class",
	hiit: "HIIT session",
	dance: "dance class",
};
const NUMBER = [
	"no",
	"one",
	"two",
	"three",
	"four",
	"five",
	"six",
	"seven",
	"eight",
	"nine",
];
const LONG = 22;
const WEEKDAYS = [
	"Sunday",
	"Monday",
	"Tuesday",
	"Wednesday",
	"Thursday",
	"Friday",
	"Saturday",
];

const noun = (w: Workout) => NOUN[w.kind] ?? w.kind;
const plural = (n: string) => (/(s|sh|ch|x)$/.test(n) ? `${n}es` : `${n}s`);
const pad = (m: number) => String(m).padStart(2, "0");

function article(w: string) {
	const lead = (w.match(/^[\d,]+/) ?? [""])[0].split(",")[0];
	const vowel = lead
		? lead[0] === "8" || lead === "11" || lead === "18"
		: /^[aeiou]/i.test(w);

	return vowel ? "an" : "a";
}

function asAdj(min: number) {
	if (min < 60) {
		return `${min}-minute`;
	}

	return min % 60
		? `${Math.floor(min / 60)}h ${pad(min % 60)}m`
		: `${min / 60}-hour`;
}

function asTotal(min: number) {
	if (min < 60) {
		return `${min} minute${min === 1 ? "" : "s"}`;
	}

	return min % 60
		? `${Math.floor(min / 60)}h ${pad(min % 60)}m`
		: `${min / 60} hour${min === 60 ? "" : "s"}`;
}

const join = (a: string, b: string) =>
	a.length + b.length + 1 > LONG ? [a, b] : [`${a} ${b}`];

function workouts(list: Workout[]) {
	const minutes = Math.round(list.reduce((a, w) => a + (w.minutes || 0), 0));

	if (list.length === 1) {
		const d = asAdj(Math.round(list[0].minutes));

		return join(`on ${article(d)} ${d}`, `${noun(list[0])}.`);
	}

	const kinds = [...new Set(list.map(noun))];

	if (list.length === 2 && kinds.length === 2) {
		return [
			`${article(kinds[0])} ${kinds[0]} and`,
			`${article(kinds[1])} ${kinds[1]}.`,
		];
	}

	const count = NUMBER[list.length] ?? String(list.length);

	return [
		`${count} ${kinds.length === 1 ? plural(kinds[0]) : "workouts"},`,
		`${asTotal(minutes)} in all.`,
	];
}

function breakWhy(
	segs: string[],
	room: number,
	measure: (line: string) => number,
) {
	let best: { lines: string[]; w: number; key: number[] } | null = null;

	for (
		let mask = segs.length > 1 ? 1 : 0;
		mask < 1 << (segs.length - 1);
		mask++
	) {
		const lines: string[] = [segs[0]];

		for (let k = 1; k < segs.length; k++) {
			if (mask & (1 << (k - 1))) {
				lines.push(segs[k]);
			} else {
				lines[lines.length - 1] += ` ${segs[k]}`;
			}
		}

		const w = Math.max(...lines.map(measure));
		const key = w <= room ? [0, lines.length, w] : [1, 0, w];
		const d =
			best &&
			(key[0] - best.key[0] ||
				key[1] - best.key[1] ||
				key[2] - best.key[2]);

		if (!best || (d !== null && d < 0)) {
			best = { lines, w, key };
		}
	}

	return best ?? { lines: segs, w: 0, key: [] };
}

function reason(data: Year, best: Best, peak: number, date: string) {
	const list = best.workouts ?? [];
	const steps = data.steps?.daily?.[peak] ?? 0;

	if (list.length) {
		return [`${date},`, ...workouts(list)];
	}

	if (best.why) {
		const found = best.why.match(/^(an? [\d][^ ]*(?: \d+m)?) (.+)$/);

		return [
			`${date},`,
			...(found
				? join(`on ${found[1]}`, `${found[2]}.`)
				: [`on ${best.why}.`]),
		];
	}

	if (steps >= Math.max(8000, 1.5 * (data.steps?.dailyAvg || 0))) {
		const n = `${fmt(steps)}-step`;

		return [`${date},`, `${article(n)} ${n} day.`];
	}

	const month = data.monthStart.findIndex(
		(s, m) => peak >= s && peak < s + data.daysInMonth[m],
	);
	const weekday =
		WEEKDAYS[
			new Date(
				Date.UTC(data.year, month, peak - data.monthStart[month] + 1),
			).getUTCDay()
		];

	return [`${weekday} ${date}.`];
}

const boxBlur = (a: number[], r: number) =>
	a.map((_, j) => {
		let s = 0;
		let c = 0;

		for (
			let k = Math.max(0, j - r);
			k <= Math.min(a.length - 1, j + r);
			k++
		) {
			s += a[k];
			c++;
		}

		return s / c;
	});

const runMax = (a: number[], r: number) =>
	a.map((_, j) => Math.max(...a.slice(Math.max(0, j - r), j + r + 1)));

type Model = ReturnType<typeof model>;

function model(data: Year) {
	const EN = data.energy;
	const best = EN.best as Best;
	const { months, monthStart, daysInMonth } = data;
	const days = daysInMonth.reduce((a, b) => a + b, 0);
	const daily = data.steps?.daily;
	const known = Array.isArray(daily) && daily.some((v) => v > 0);
	const range = spanOf(data, "energy");
	const recorded = Array.from({ length: days }, (_, i) =>
		range ? i >= range.first && i <= range.last : !known || daily[i] > 0,
	);
	let first = 0;
	let last = days - 1;

	while (first < last && !recorded[first]) {
		first++;
	}

	while (last > first && !recorded[last]) {
		last--;
	}

	const narrow = last - first + 1 < 300;
	const x0 = narrow ? first : 0;
	const n = narrow ? last - first + 1 : days;
	const pitch = W / n;
	const xOf = (i: number) => (i - x0 + 0.5) * pitch;
	const since = range
		? sinceOf(data, "energy")
		: first >= LATE
			? dateOf(data, first)
			: "";

	const [dayStr, monStr] = best.date.split(" ");
	const day = Number(dayStr);
	const month = months.findIndex((m) => m.startsWith(monStr));
	const peak = monthStart[month] + day - 1;
	const px = xOf(peak);
	const date = `${day} ${months[month]}`;
	const segs = reason(data, best, peak, date);

	const activeSum = EN.activeMonthly.reduce((a, b) => a + b, 0);
	const recordedDays = Math.max(1, recorded.filter(Boolean).length);
	const total = EN.totalKcal > 0;
	const rest = total
		? Math.max(0, (EN.totalKcal - activeSum * 1000) / recordedDays)
		: 0;
	const kcal =
		total && best.total ? best.total : Math.round(best.kcal + rest);
	const typical = (activeSum * 1000) / recordedDays + rest;
	const broken = typical < BREAK_AT * kcal;
	const scale = broken ? typical / TYPICAL_H : kcal;
	const dir = px >= W / 2 ? -1 : 1;
	const room = (dir < 0 ? px : W - px) - GAP;
	const headline = total
		? EN.totalKcal
		: EN.activeKcal || Math.round(activeSum * 1000);
	const lag = (LAG * n) / days;

	const m = {
		data,
		kcal,
		active: best.kcal,
		rest,
		total,
		headline,
		days,
		recorded,
		x0,
		n,
		pitch,
		since,
		peak,
		px,
		dir,
		room,
		segs,
		typical,
		broken,
		scale,
		sw: Math.max(0.7, Math.min(5, pitch * 0.5)),
		zoom: Math.max(1, (ZOOM * W) / days / pitch),
		lag,
		heights: [] as number[],
	};

	m.heights = series(m);

	return m;
}

function series(m: {
	data: Year;
	active: number;
	rest: number;
	days: number;
	recorded: boolean[];
	peak: number;
	typical: number;
	scale: number;
}) {
	const { data: D, active, rest, recorded, peak: PEAK, typical, scale } = m;
	const EN = D.energy;
	const rand = seeded(2208);
	const cap = Math.max(1, scale * MAX_OTHER - rest);
	const knee = cap * 0.7;
	const spread = Math.max(
		0,
		Math.min(1, (0.85 * (cap / Math.max(1, typical - rest) - 1)) / 1.1),
	);
	const soft = (v: number) =>
		v < knee
			? v
			: knee + (cap - knee) * Math.tanh((v - knee) / (cap - knee));
	const perDay = EN.activeMonthly.map(
		(k, i) => (k * 1000) / D.daysInMonth[i],
	);
	const mid = D.monthStart.map((s, i) => s + D.daysInMonth[i] / 2);
	const meanAt = (i: number) => {
		const k = mid.findIndex((x) => x > i);

		if (k === 0) {
			return perDay[0];
		}

		if (k < 0) {
			return perDay[11];
		}

		return lerp(
			perDay[k - 1],
			perDay[k],
			(i - mid[k - 1]) / (mid[k] - mid[k - 1]),
		);
	};
	const shift = rand() * 6;
	const raw = Array.from({ length: m.days }, (_, i) => {
		const rest = i % 7 === 4 ? 0.4 : 1;
		const weeks =
			1 +
			0.22 * Math.sin(i / 6.3 + shift) +
			0.12 * Math.sin(i / 2.1 + shift * 2);

		return (
			meanAt(i) *
			(1 + ((0.45 + 1.1 * rand()) * rest * weeks - 1) * spread) *
			(recorded[i] ? 1 : 0)
		);
	});
	const out: number[] = [];

	D.daysInMonth.forEach((len, mo) => {
		const start = D.monthStart[mo];
		const peakHere = PEAK >= start && PEAK < start + len;
		const target = Math.max(
			0,
			EN.activeMonthly[mo] * 1000 - (peakHere ? active : 0),
		);
		let vals = raw.slice(start, start + len);

		for (let k = 0; k < 4; k++) {
			const sum = vals.reduce(
				(a, v, d) => a + (start + d === PEAK ? 0 : v),
				0,
			);

			vals = vals.map((v) => soft(sum > 0 ? v * (target / sum) : 0));
		}

		if (peakHere) {
			vals[PEAK - start] = active;
		}

		out.push(...vals);
	});

	return out.map((v, i) =>
		i === PEAK ? H : ((v + (recorded[i] ? rest : 0)) / scale) * H,
	);
}

function envelope(m: Model, reach: number, over: number) {
	const { heights, x0, n, pitch, peak } = m;
	const R = Math.max(1, Math.round(reach / pitch));
	const h = Array.from({ length: n }, (_, j) =>
		x0 + j === peak ? 0 : heights[x0 + j] * over,
	);

	return boxBlur(boxBlur(runMax(h, 2 * R), R), R);
}

function isotherms(m: Model, top: number) {
	const { x0, n, pitch } = m;
	const xOf = (i: number) => (i - x0 + 0.5) * pitch;
	const env = envelope(m, 10, 1.12);
	const xs = [-14, ...env.map((_, j) => OX + xOf(x0 + j)), 404];
	const ye = [env[0], ...env, env[n - 1]].map((h) => OY + BASE - h);
	const mean = ye.reduce((a, v) => a + v, 0) / ye.length;
	const finals: number[][] = [];
	let shape = ye;
	let prev = ye.map((y) => y - 6);
	let d = 9;

	for (let k = 0; k < 80; ) {
		shape = boxBlur(shape, Math.max(1, Math.round((2 + 0.7 * k) / pitch)));

		const relax = 1 - Math.exp(-d / 260);
		const y = shape.map((v, j) =>
			Math.min(lerp(v, mean, relax) - d, prev[j] - 3),
		);

		if (y.reduce((a, v) => a + v, 0) / y.length < top) {
			break;
		}

		finals.push(y);
		prev = y;
		k++;
		d += 6.4 + 0.3 * k;
	}

	const keep = xs
		.map((_, j) => j)
		.filter((j) => xs.length < 200 || j % 2 === 0 || j === xs.length - 1);
	const gap = Math.min(5, 170 / Math.max(1, finals.length));

	return {
		xs: keep.map((j) => xs[j]),
		fin: finals.map((y) => keep.map((j) => y[j])),
		low: finals.map((_, k) =>
			keep.map(
				(j) =>
					LOW - 2 - k * gap + 1.8 * Math.sin(xs[j] / 47 + k * 0.42),
			),
		),
		alpha: finals.map(
			(_, k) =>
				Math.round(
					(1 - (0.7 * k) / Math.max(1, finals.length - 1)) * 100,
				) / 100,
		),
	};
}

function polyline(xs: number[], ys: number[]) {
	const b = Skia.PathBuilder.Make();

	b.moveTo(xs[0], ys[0]);

	for (let j = 1; j < xs.length; j++) {
		b.lineTo(xs[j], ys[j]);
	}

	return b.detach();
}

function artImage(
	paths: SkPath[],
	paints: SkPaint[],
	rect: Box,
	density: number,
	keep?: Keep,
): SkImage | null {
	const k = Math.min(3, Math.max(1, density));
	const surface = Skia.Surface.Make(
		Math.ceil(rect.w * k),
		Math.ceil(rect.h * k),
	);

	if (!surface) {
		return null;
	}

	const canvas = surface.getCanvas();

	canvas.scale(k, k);
	canvas.translate(-rect.x, -rect.y);

	for (let i = 0; i < paths.length; i++) {
		canvas.drawPath(paths[i], paints[i]);
	}

	if (keep) {
		eraseKeepOuts(canvas, eraser(8), keep, {
			dy: 0,
			lead: 0,
			note: 1,
			stroke: 1,
			pen: 0,
			penX: 0,
		});
	}

	surface.flush();

	return surface.makeImageSnapshot();
}

function bandOf(rows: number[][]) {
	let lo = page.h;
	let hi = 0;

	for (const row of rows) {
		for (const y of row) {
			lo = Math.min(lo, y);
			hi = Math.max(hi, y);
		}
	}

	const y = Math.max(0, Math.floor(lo - 3));

	return {
		x: 0,
		y,
		w: page.w,
		h: Math.min(page.h, Math.ceil(hi + 3)) - y,
	};
}

function penTime(m: Model, x: number) {
	const s = clamp(((x / W) * m.n) / (m.n + m.lag));

	return T.sweep + (Math.acos(1 - 2 * s) / Math.PI) * T.sweepDur;
}

function lineStroke(color: string, width: number, cap: StrokeCap) {
	const p = stroke(color, width);

	p.setStrokeCap(cap);

	return p;
}

function dashed(
	color: string,
	width: number,
	cap: StrokeCap,
	on: number,
	off: number,
) {
	const p = lineStroke(color, width, cap);

	p.setPathEffect(Skia.PathEffect.MakeDash([on, off], 0));

	return p;
}

function colorWith(color: string, alpha: number) {
	const c = Skia.Color(color);

	return Float32Array.of(c[0], c[1], c[2], c[3] * alpha);
}

type Scene = ReturnType<typeof build>;

function build({ data, fonts, theme, density }: BuildContext) {
	const m = model(data);
	const { dir, room, px, n, x0, pitch } = m;
	const fg = theme.fg;

	const leadStyle = {
		face: "display" as const,
		size: LEAD.size,
		weight: 300,
		italic: true,
		spacing: LEAD.spacing,
		height: LEAD.height,
		color: fg,
	};
	const lead0 = makeLine(fonts, [
		{
			text: m.total ? "Awake or asleep," : "Just by moving,",
			style: leadStyle,
		},
	]);
	const lead = [
		lead0,
		makeLine(
			fonts,
			[
				{
					text: m.total ? "your body burned" : "you burned",
					style: leadStyle,
				},
			],
			Number.POSITIVE_INFINITY,
			lead0.words.length,
		),
	];
	const leadW = Math.max(lead[0].w, lead[1].w);
	const leadH = 2 * LEAD.size * LEAD.height + LEAD.pad;

	const odoStyle = {
		face: "display" as const,
		size: ODO.size,
		weight: 340,
		opsz: 144,
		spacing: ODO.spacing,
		height: ODO.cell,
		color: fg,
	};
	const digits = Array.from({ length: 10 }, (_, d) =>
		makeText(fonts, String(d), odoStyle),
	);
	const comma = makeText(fonts, ",", odoStyle);
	const cells: { x: number; w: number; to: number }[] = [];
	const commas: number[] = [];
	let ox = OX - 3;
	let col = 0;

	for (const ch of fmt(m.headline)) {
		if (ch === ",") {
			commas.push(ox);
			ox += comma.w;
			continue;
		}

		const w = digits[Number(ch)].w;

		cells.push({ x: ox, w, to: col++ * 10 + Number(ch) });
		ox += w;
	}

	const odoW = ox - (OX - 3);
	const rollEnd = Math.max(
		...cells.map((_, j) => T.roll + j * 0.06 + 0.9 + j * 0.12),
	);

	const unitText =
		(m.total ? "burned" : "burned on the move") +
		(m.since ? ` since ${m.since}.` : m.total ? " this year." : ".");
	const unitStyle = (size: number) => ({
		face: "display" as const,
		size,
		weight: 300,
		italic: true,
		height: UNIT.height,
		color: fg,
	});
	const unitAt = (size: number) =>
		makeLine(fonts, [
			{ text: `calories ${unitText}`, style: unitStyle(size) },
		]);
	let unit = unitAt(UNIT.size);
	let unitSize = UNIT.size;

	if (unit.w > W) {
		unitSize = Math.floor((UNIT.size * W) / unit.w);
		unit = unitAt(unitSize);
	}

	const stop = makeText(fonts, ".", unitStyle(unitSize));
	const unitH = UNIT.height * unitSize;
	const headW = Math.min(W, Math.max(odoW - 3, unit.w));
	const headH = ODO_H + unitH - UNIT.overlap;

	const whyStyle = {
		face: "text" as const,
		size: WHY.size,
		italic: true,
		height: WHY.height,
		color: fg,
	};
	const widths = new Map<string, number>();
	const measure = (line: string) => {
		const known = widths.get(line);

		if (known !== undefined) {
			return known;
		}

		const w = makeText(fonts, line, whyStyle).w;

		widths.set(line, w);

		return w;
	};
	const why = breakWhy(m.segs, room, measure);
	const whyLines = why.lines.map((line) => makeText(fonts, line, whyStyle));
	const whyW = why.w;
	const lift = Math.max(0, whyLines.length - 2) * LINE;

	const label = makeText(fonts, "Your biggest day", {
		face: "mono",
		size: LABEL.size,
		weight: 500,
		spacing: LABEL.spacing,
		upper: true,
		height: 16 / 12,
		color: fg,
	});
	const kcal = makeText(fonts, "kcal", {
		face: "display",
		size: 26,
		weight: 300,
		italic: true,
		height: 1,
		color: fg,
	});
	const spaceW =
		makeText(fonts, "x x", { face: "text", size: 16, color: fg }).w -
		2 * makeText(fonts, "x", { face: "text", size: 16, color: fg }).w;
	const numStyle = (size: number) => ({
		face: "display" as const,
		size,
		weight: 340,
		opsz: 144,
		spacing: NUM_SPACING,
		tabular: true,
		height: 1,
		color: fg,
	});
	const final = fmt(m.kcal);
	let numPx = NUM_PX;
	let num = makeDigits(fonts, numStyle(numPx));
	const numW60 = numberWidth(num, final);
	const over = numW60 + spaceW + 2 + kcal.w - room;

	if (over > 0) {
		numPx = Math.max(
			NUM_MIN,
			Number(((NUM_PX * (numW60 - over)) / numW60).toFixed(1)),
		);
		num = makeDigits(fonts, numStyle(numPx));
	}

	const kcalBase = kcal.p.getLineMetrics()[0]?.baseline ?? kcal.h;
	const bestW = numberWidth(num, final) + spaceW + 2 + kcal.w;
	const noteW = Math.max(label.w, bestW, whyW);
	const noteH = 16 + 8 + numPx + 10 + whyLines.length * LINE;
	const k = noteW > room ? Number((room / noteW).toFixed(3)) : 1;
	const noteTop = OY + NOTE_Y - lift;
	const edge = OX + px + dir * GAP;
	const noteLeft = dir < 0 ? edge - noteW : edge;
	const tickY = OY + NOTE_Y - lift + 8;

	const boxes = {
		head: { x: OX - 3, y: OY + HEAD_Y, w: headW + 3, h: headH },
		lead: { x: OX, y: OY + HEAD_Y - leadH, w: leadW, h: leadH },
		note: {
			x: dir < 0 ? edge - noteW * k : edge,
			y: noteTop + 8 * (1 - k),
			w: noteW * k,
			h: noteH * k,
		},
	};

	const iso = isotherms(m, boxes.head.y + boxes.head.h + 22);
	const isoPaints = iso.alpha.map((a) => {
		const p = stroke(fg, 0.8);

		p.setAlphaf(a);

		return p;
	});
	const finPaths = iso.fin.map((ys) => polyline(iso.xs, ys));
	const lowPaths = iso.low.map((ys) => polyline(iso.xs, ys));
	const finRect = bandOf(iso.fin);
	const lowRect = bandOf(iso.low);
	const artRect = bandOf([...iso.fin, ...iso.low]);
	const keep: Keep = {
		...boxes,
		px,
		dir,
		tickY,
		bounds: { x: 0, y: artRect.y, width: page.w, height: artRect.h },
	};

	const heat = fill(fg);

	heat.setShader(
		Skia.Shader.MakeLinearGradient(
			{ x: 0, y: BASE },
			{ x: 0, y: TOP },
			[colorWith(fg, 0.28), colorWith(fg, 0.75), colorWith(fg, 1)],
			[0, 0.45, 1],
			TileMode.Clamp,
		),
	);

	const monthFont = makeFont(fonts, "mono", 11);
	const metrics = monthFont.getMetrics();
	const monthBase =
		OY +
		BASE +
		12 +
		(11 - (metrics.descent - metrics.ascent)) / 2 -
		metrics.ascent;
	const monthCells: { s: string; x: number; on: number }[] = [];

	data.months.forEach((name, mo) => {
		const a = Math.max(data.monthStart[mo], x0);
		const b = Math.min(data.monthStart[mo] + data.daysInMonth[mo], x0 + n);

		if (b - a < Math.min(7, n)) {
			return;
		}

		const letter = name[0];
		const thr = (a - x0 + (3 * n) / m.days) / (n + m.lag);
		const x = OX + ((a + b) / 2 - 0.5 - x0 + 0.5) * pitch;

		monthCells.push({
			s: letter,
			x: x - monthFont.measureText(letter).width / 2,
			on:
				thr < 1
					? T.sweep + (Math.acos(1 - 2 * thr) / Math.PI) * T.sweepDur
					: 1e9,
		});
	});

	const odoMask = Skia.Paint();

	odoMask.setBlendMode(BlendMode.DstIn);
	odoMask.setShader(
		Skia.Shader.MakeLinearGradient(
			{ x: 0, y: 0 },
			{ x: 0, y: ODO_H },
			[
				Skia.Color("transparent"),
				Skia.Color("black"),
				Skia.Color("black"),
				Skia.Color("transparent"),
			],
			[0, 0.13, 0.87, 1],
			TileMode.Clamp,
		),
	);

	const ringFill = fill(theme.bg);

	return {
		n,
		x0,
		pitch,
		lag: m.lag,
		peak: m.peak,
		px,
		dir,
		sw: m.sw,
		zoom: m.zoom,
		broken: m.broken,
		heights: m.heights,
		kcal: m.kcal,
		penT: penTime(m, px),
		lead,
		leadW,
		leadH,
		digits,
		comma,
		cells,
		commas,
		odoW,
		rollEnd,
		unit,
		unitSize,
		stop,
		label,
		kcalText: kcal,
		kcalBase,
		spaceW,
		num,
		numPx,
		whyLines,
		note: {
			k,
			top: noteTop,
			left: noteLeft,
			edge,
			w: noteW,
			tickY: tickY - OY,
			ox: edge,
			oy: noteTop + 8,
		},
		months: monthCells,
		monthFont,
		monthBase,
		iso: {
			xs: iso.xs,
			fin: iso.fin,
			low: iso.low,
			finPaths,
			lowPaths,
			paints: isoPaints,
			density: Math.min(3, Math.max(1, density)),
			finImage: artImage(finPaths, isoPaints, finRect, density),
			lowImage: artImage(lowPaths, isoPaints, lowRect, density),
			poster: artImage(finPaths, isoPaints, finRect, density, keep),
			finRect,
			lowRect,
			bounds: keep.bounds,
		},
		keep,
		paint: {
			heat,
			peak: lineStroke(fg, m.sw + 0.15, StrokeCap.Round),
			base: lineStroke(theme.line, 1, StrokeCap.Butt),
			cursor: dashed(fg, 1, StrokeCap.Butt, 2, 3),
			leader: dashed(fg, 1, StrokeCap.Round, 1, 4),
			tick: lineStroke(fg, 1, StrokeCap.Butt),
			brk: lineStroke(fg, 1.2, StrokeCap.Round),
			ring: lineStroke(fg, 1.6, StrokeCap.Butt),
			ringFill,
			month: fill(fg),
			odoMask,
			layer: Skia.Paint(),
			image: Skia.Paint(),
			poster: Skia.Paint(),
			erase: eraser(8),
		},
	};
}

function sine(p: number) {
	"worklet";

	return 0.5 - 0.5 * Math.cos(Math.PI * p);
}

function liftAt(x: number, f: number) {
	"worklet";

	const p = clamp((f - x) / RAMP);

	return p * p * (3 - 2 * p);
}

type View = {
	cam: number;
	away: number;
	headY: number;
	head: number;
	zin: number;
	zout: number;
	z: number;
	sc: number;
	penX: number;
	penOn: number;
};

function view(t: number, s: Scene): View {
	"worklet";

	const cam = inOutCubic(phase(t, T.cam, T.camDur));
	const sweep = sine(phase(t, T.sweep, T.sweepDur));
	const head = sweep * (s.n + s.lag);
	const zin = inOutCubic(phase(t, T.find, T.findDur));
	const zout = inOutCubic(phase(t, T.out, T.outDur));
	const z = zin * (1 - zout);

	return {
		cam,
		away: outCubic(phase(t, T.cam, 0.5)),
		headY: lerp(HEAD_Y0, HEAD_Y, cam),
		head,
		zin,
		zout,
		z,
		sc: s.zoom ** z,
		penX: Math.min(W, (head / s.n) * W),
		penOn:
			sweep > 0 && sweep < 1
				? Math.min(1, sweep * 12, (1 - sweep) * 12)
				: 0,
	};
}

function drop(
	canvas: SkCanvas,
	text: Text,
	x: number,
	y: number,
	p: number,
	alpha: number,
	size: number,
) {
	"worklet";

	const a = p * alpha;

	if (a <= 0.001) {
		return;
	}

	if (p >= 1 && alpha >= 0.999) {
		text.p.paint(canvas, x, y);

		return;
	}

	const dy = LAND.rise * size * (1 - p);
	const blur = LAND.blur * (1 - p);
	const m = 3 * blur + 0.3 * size;
	const paint = Skia.Paint();

	paint.setAlphaf(a);

	if (blur > 0.05) {
		paint.setImageFilter(
			Skia.ImageFilter.MakeBlur(blur, blur, TileMode.Decal, null),
		);
	}

	canvas.saveLayer(paint, {
		x: x - m,
		y: y + dy - m,
		width: text.w + 2 * m,
		height: text.h + 2 * m,
	});
	text.p.paint(canvas, x, y + dy);
	canvas.restore();
}

function landing(t: number, start: number) {
	"worklet";

	return outCubic(phase(t, start, LAND.dur));
}

function drawImage(
	canvas: SkCanvas,
	image: SkImage | null,
	paths: SkPath[],
	r: { x: number; y: number },
	s: Scene,
	paint: SkPaint,
) {
	"worklet";

	if (!image) {
		for (let k = 0; k < paths.length; k++) {
			canvas.drawPath(paths[k], s.iso.paints[k]);
		}

		return;
	}

	const k = s.iso.density;

	canvas.drawImageRectOptions(
		image,
		{ x: 0, y: 0, width: image.width(), height: image.height() },
		{
			x: r.x,
			y: r.y,
			width: image.width() / k,
			height: image.height() / k,
		},
		FilterMode.Linear,
		MipmapMode.None,
		paint,
	);
}

function drawIsotherms(canvas: SkCanvas, t: number, s: Scene, v: View) {
	"worklet";

	const iso = s.iso;
	const steady = -RAMP + (t - (T.sweep - 0.9)) * 300;
	const pen = t >= T.sweep ? OX + (v.head / s.n) * W + RAMP + 4 : -RAMP;
	const f = Math.max(-RAMP, Math.min(LIFTED, Math.max(steady, pen)));

	if (v.sc > 1.0001) {
		const cx = OX + s.px;
		const m = Skia.Matrix()
			.translate(cx, 0)
			.scale(v.sc, 1)
			.translate(-cx, 0);

		for (let k = 0; k < iso.finPaths.length; k++) {
			canvas.drawPath(
				Skia.PathBuilder.MakeFromPath(iso.finPaths[k])
					.transform(m)
					.detach(),
				iso.paints[k],
			);
		}

		return;
	}

	if (f <= iso.xs[0]) {
		drawImage(
			canvas,
			iso.lowImage,
			iso.lowPaths,
			iso.lowRect,
			s,
			s.paint.image,
		);

		return;
	}

	const a = f - RAMP;

	if (a >= iso.xs[iso.xs.length - 1]) {
		drawImage(
			canvas,
			iso.finImage,
			iso.finPaths,
			iso.finRect,
			s,
			s.paint.image,
		);

		return;
	}

	if (a > iso.xs[0]) {
		canvas.save();
		canvas.clipRect(
			{ x: -20, y: 0, width: a + 20, height: page.h },
			ClipOp.Intersect,
			true,
		);
		drawImage(
			canvas,
			iso.finImage,
			iso.finPaths,
			iso.finRect,
			s,
			s.paint.image,
		);
		canvas.restore();
	}

	if (f < iso.xs[iso.xs.length - 1]) {
		canvas.save();
		canvas.clipRect(
			{ x: f, y: 0, width: page.w + 20 - f, height: page.h },
			ClipOp.Intersect,
			true,
		);
		drawImage(
			canvas,
			iso.lowImage,
			iso.lowPaths,
			iso.lowRect,
			s,
			s.paint.image,
		);
		canvas.restore();
	}

	const xs = iso.xs;
	let lo = 0;
	let hi = xs.length - 1;

	while (lo < xs.length - 1 && xs[lo + 1] <= a) {
		lo++;
	}

	while (hi > 0 && xs[hi - 1] >= f) {
		hi--;
	}

	const lift: number[] = [];

	for (let j = lo; j <= hi; j++) {
		lift.push(liftAt(xs[j], f));
	}

	canvas.save();
	canvas.clipRect(
		{ x: a, y: 0, width: RAMP, height: page.h },
		ClipOp.Intersect,
		true,
	);

	for (let k = 0; k < iso.fin.length; k++) {
		const low = iso.low[k];
		const fin = iso.fin[k];
		const pts: { x: number; y: number }[] = [];

		for (let j = lo; j <= hi; j++) {
			pts.push({ x: xs[j], y: lerp(low[j], fin[j], lift[j - lo]) });
		}

		canvas.drawPath(
			Skia.PathBuilder.Make().addPoly(pts, false).detach(),
			iso.paints[k],
		);
	}

	canvas.restore();
}

type Keep = {
	head: Box;
	lead: Box;
	note: Box;
	px: number;
	dir: number;
	tickY: number;
	bounds: SkRect;
};

type KeepState = {
	dy: number;
	lead: number;
	note: number;
	stroke: number;
	pen: number;
	penX: number;
};

function eraseKeepOuts(canvas: SkCanvas, e: SkPaint, k: Keep, st: KeepState) {
	"worklet";

	const b = k.bounds;
	const rect = (x: number, y: number, w: number, h: number, a: number) => {
		if (a <= 0.001 || y > b.y + b.height + 24 || y + h < b.y - 24) {
			return;
		}

		e.setAlphaf(Math.min(1, a));
		canvas.drawRect({ x, y, width: w, height: h }, e);
	};
	const px = OX + k.px;

	rect(0, 0, page.w, 66, 1);
	e.setAlphaf(1);
	canvas.drawRRect(
		{ rect: { x: 104, y: 752, width: 182, height: 84 }, rx: 40, ry: 40 },
		e,
	);
	rect(
		k.head.x - KO,
		k.head.y - KO + st.dy,
		k.head.w + 2 * KO,
		k.head.h + 2 * KO,
		1,
	);
	rect(
		k.lead.x - KO,
		k.lead.y - KO - 16 + st.dy,
		k.lead.w + 2 * KO,
		k.lead.h + 2 * KO + 16,
		st.lead,
	);
	rect(
		k.note.x - KO,
		k.note.y - KO,
		k.note.w + 2 * KO,
		k.note.h + 2 * KO,
		st.note,
	);
	rect(Math.min(px, px + k.dir * GAP) - 4, k.tickY - 9, GAP + 8, 18, st.note);
	rect(px - 9, k.tickY - 9, 18, OY + BASE - k.tickY + 12, st.stroke);

	if (st.pen > 0) {
		rect(OX + st.penX - 7, OY + TOP - 16, 14, BASE - TOP + 18, st.pen);
	}
}

function drawBackground(canvas: SkCanvas, t: number, s: Scene, v: View) {
	"worklet";

	const fade = outCubic(phase(t, FADE_AT, FADE_DUR));

	if (fade <= 0) {
		return;
	}

	if (t >= T.out + T.outDur && s.iso.poster) {
		s.paint.poster.setAlphaf(0.1);
		drawImage(
			canvas,
			s.iso.poster,
			s.iso.finPaths,
			s.iso.finRect,
			s,
			s.paint.poster,
		);

		return;
	}

	const layer = s.paint.layer;
	const u = sine(phase(t, FADE_AT, 0.8));

	layer.setAlphaf(0.1 * fade);
	canvas.saveLayer(layer, s.iso.bounds);

	if (u < 1) {
		const g = lerp(-20, 410 + SLOPE * (OY + BASE), u);
		const fy = (y: number) => g - SLOPE * (OY + BASE - y);

		canvas.save();
		canvas.clipPath(
			Skia.PathBuilder.Make()
				.moveTo(-20, -20)
				.lineTo(fy(-20), -20)
				.lineTo(fy(page.h + 20), page.h + 20)
				.lineTo(-20, page.h + 20)
				.close()
				.detach(),
			ClipOp.Intersect,
			true,
		);
	}

	drawIsotherms(canvas, t, s, v);

	if (u < 1) {
		canvas.restore();
	}

	eraseKeepOuts(canvas, s.paint.erase, s.keep, {
		dy: v.headY - HEAD_Y,
		lead: 1 - v.away,
		note: phase(t, T.note - 0.4, 0.4),
		stroke: phase(t, s.penT - 0.25, 0.2),
		pen: v.penOn,
		penX: v.penX,
	});
	canvas.restore();
}

function drawComma(canvas: SkCanvas, s: Scene, x: number) {
	"worklet";

	const box = { x: x - 4, y: 0, width: s.comma.w + 12, height: ODO_H };

	canvas.saveLayer(undefined, box);
	s.comma.p.paint(canvas, x + ODO_NUDGE, 0);
	canvas.drawRect(box, s.paint.odoMask);
	canvas.restore();
}

function drawOdometer(canvas: SkCanvas, t: number, s: Scene, top: number) {
	"worklet";

	const a = phase(t, T.roll, 0.25);

	if (a <= 0) {
		return;
	}

	canvas.save();
	canvas.translate(0, top);

	if (t >= s.rollEnd && a >= 1) {
		for (let j = 0; j < s.cells.length; j++) {
			const c = s.cells[j];
			const g = s.digits[c.to % 10];

			g.p.paint(canvas, c.x + c.w / 2 - g.w / 2 + ODO_NUDGE, 0);
		}

		for (let j = 0; j < s.commas.length; j++) {
			drawComma(canvas, s, s.commas[j]);
		}

		canvas.restore();

		return;
	}

	const box = { x: OX - 43, y: 0, width: s.odoW + 86, height: ODO_H };
	const paint = Skia.Paint();

	paint.setAlphaf(a);
	canvas.saveLayer(paint, box);
	canvas.clipRect(box, ClipOp.Intersect, true);

	for (let j = 0; j < s.cells.length; j++) {
		const c = s.cells[j];
		const p = outQuart(phase(t, T.roll + j * 0.06, 0.9 + j * 0.12));
		const pos = p * c.to;
		const d0 = Math.floor(pos);
		const frac = pos - d0;

		for (let k = 0; k < 2; k++) {
			if (k === 1 && frac <= 0) {
				break;
			}

			const g = s.digits[(d0 + k) % 10];

			g.p.paint(
				canvas,
				c.x + c.w / 2 - g.w / 2 + ODO_NUDGE,
				(k - frac) * ODO_H,
			);
		}
	}

	for (let j = 0; j < s.commas.length; j++) {
		s.comma.p.paint(canvas, s.commas[j] + ODO_NUDGE, 0);
	}

	canvas.drawRect(box, s.paint.odoMask);
	canvas.restore();
	canvas.restore();
}

function drawHead(canvas: SkCanvas, t: number, s: Scene, v: View) {
	"worklet";

	const top = OY + v.headY;
	const leadA = 1 - v.away;

	if (leadA > 0.001) {
		const y0 = top - s.leadH - 16 * v.away;
		const last = s.lead[1].words[s.lead[1].words.length - 1].i;
		const settled = t >= T.lead + last * 0.11 + LAND.dur;
		const words = (alpha: number) => {
			for (let i = 0; i < s.lead.length; i++) {
				const line = s.lead[i];

				for (let k = 0; k < line.words.length; k++) {
					const w = line.words[k];

					drop(
						canvas,
						w.t,
						OX + w.x + LEAD_NUDGE,
						y0 + i * LEAD.size * LEAD.height + line.base - w.base,
						landing(t, T.lead + w.i * 0.11),
						alpha,
						LEAD.size,
					);
				}
			}
		};

		if (settled && leadA < 0.999) {
			faded(canvas, leadA, () => words(1), {
				x: OX - 20,
				y: y0 - 20,
				width: s.leadW + 40,
				height: s.leadH + 40,
			});
		} else {
			words(leadA);
		}
	}

	drawOdometer(canvas, t, s, top);

	const uy = top + ODO_H - UNIT.overlap;
	const u = s.unit;
	const cal = u.words[0];
	const pc = landing(t, T.unit);

	drop(canvas, cal.t, OX + cal.x, uy, pc, 1, s.unitSize);
	drop(
		canvas,
		s.stop,
		OX + cal.x + cal.t.w,
		uy,
		pc,
		1 - phase(t, T.year - 0.1, 0.25),
		s.unitSize,
	);

	for (let k = 1; k < u.words.length; k++) {
		const w = u.words[k];

		drop(
			canvas,
			w.t,
			OX + w.x,
			uy + u.base - w.base,
			landing(t, T.year + (k - 1) * 0.1),
			1,
			s.unitSize,
		);
	}
}

function bar(
	canvas: SkCanvas,
	x: number,
	top: number,
	w: number,
	paint: SkPaint,
) {
	"worklet";

	const r = w / 2;
	const y0 = Math.min(top, BASE);
	const h = Math.abs(BASE - top);

	canvas.drawRRect(
		{
			rect: { x: x - r, y: y0 - r, width: w, height: h + w },
			rx: r,
			ry: r,
		},
		paint,
	);
}

function drawTrace(canvas: SkCanvas, t: number, s: Scene, v: View) {
	"worklet";

	const P = s.px;
	const paint = s.paint;

	canvas.save();
	canvas.translate(OX, OY);

	const heat = paint.heat;
	const w = lerp(s.sw, Math.max(2, s.sw), v.z);

	heat.setAlphaf(lerp(lerp(1, 0.4, v.zin), 0.62, v.zout));

	if (v.head > 0) {
		const full = Math.floor(v.head - s.lag);
		const all = v.sc > 1.0001 || full >= s.n - 1;
		const last = all ? s.n - 1 : full;

		for (let j = 0; j <= last; j++) {
			const i = s.x0 + j;

			if (i === s.peak || !(s.heights[i] > 0)) {
				continue;
			}

			bar(
				canvas,
				P + ((j + 0.5) * s.pitch - P) * v.sc,
				BASE - s.heights[i],
				w,
				heat,
			);
		}

		for (let j = Math.max(0, full + 1); !all && j < s.n; j++) {
			const p = clamp((v.head - j) / s.lag);

			if (p <= 0) {
				break;
			}

			const i = s.x0 + j;

			if (i === s.peak || !(s.heights[i] > 0)) {
				continue;
			}

			bar(
				canvas,
				(j + 0.5) * s.pitch,
				BASE - s.heights[i] * outBack(p),
				w,
				heat,
			);
		}
	}

	const pp = clamp((v.head - (s.peak - s.x0)) / s.lag);
	let gap = false;

	if (pp > 0) {
		const top = BASE - s.heights[s.peak] * outBack(pp);
		const peak = paint.peak;

		gap = s.broken && top < BREAK_Y - 3;
		peak.setStrokeWidth(lerp(s.sw + 0.15, Math.max(3, s.sw + 1.5), v.zin));

		if (gap) {
			canvas.drawLine(P, BASE, P, BREAK_Y + 3, peak);
			canvas.drawLine(P, BREAK_Y - 3, P, top, peak);
		} else {
			canvas.drawLine(P, BASE, P, top, peak);
		}
	}

	const base = inOutCubic(phase(t, T.base, 0.6));

	if (base > 0) {
		canvas.drawLine(
			P - P * v.sc,
			BASE,
			P + (W * base - P) * v.sc,
			BASE,
			paint.base,
		);
	}

	if (v.penOn > 0) {
		paint.cursor.setAlphaf(v.penOn);
		canvas.drawLine(v.penX, TOP - 10, v.penX, BASE, paint.cursor);
	}

	if (gap) {
		const y = BREAK_Y;

		canvas.drawLine(P - 6, y + 5.5, P + 6, y + 0.5, paint.brk);
		canvas.drawLine(P - 6, y - 0.5, P + 6, y - 5.5, paint.brk);
	}

	const lead = inOutCubic(phase(t, T.ring + 0.05, 0.45));
	const tickY = s.note.tickY;

	if (lead > 0) {
		canvas.drawLine(
			P,
			lerp(TOP - 9, tickY, lead),
			P,
			TOP - 9,
			paint.leader,
		);
	}

	const tick = outCubic(phase(t, T.ring + 0.4, 0.4));

	if (tick > 0) {
		canvas.drawLine(
			lerp(P, P + s.dir * TICK, tick),
			tickY,
			P,
			tickY,
			paint.tick,
		);
	}

	const ring = phase(t, T.ring, 0.6);

	if (ring > 0) {
		const k = outBack(ring);

		faded(
			canvas,
			Math.min(1, ring * 4),
			() => {
				canvas.save();
				canvas.translate(P, TOP);
				canvas.scale(k, k);
				canvas.drawCircle(0, 0, 5.5, paint.ringFill);
				canvas.drawCircle(0, 0, 5.5, paint.ring);
				canvas.restore();
			},
			{ x: P - 12, y: TOP - 12, width: 24, height: 24 },
		);
	}

	canvas.restore();
}

function drawMonths(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	const a = Math.min(phase(t, T.base, 0.6), 1 - phase(t, T.find - 0.1, 0.35));

	if (a <= 0) {
		return;
	}

	const paint = s.paint.month;

	for (let k = 0; k < s.months.length; k++) {
		const c = s.months[k];

		paint.setAlphaf(a * lerp(0.22, 0.68, cssEase(phase(t, c.on, 0.3))));
		canvas.drawText(c.s, c.x, s.monthBase, paint, s.monthFont);
	}
}

function drawNote(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	const lab = outCubic(phase(t, T.note, 0.7));
	const best = phase(t, T.note + 0.15, 0.25);
	const why = landing(t, T.note + 0.5);

	if (lab <= 0 && best <= 0 && why <= 0) {
		return;
	}

	const n = s.note;
	const left = s.dir < 0;
	const bestTop = n.top + 24;

	canvas.save();

	if (n.k < 1) {
		canvas.translate(n.ox, n.oy);
		canvas.scale(n.k, n.k);
		canvas.translate(-n.ox, -n.oy);
	}

	if (lab > 0) {
		const x =
			(left ? n.edge - s.label.w : n.edge) +
			(1 - lab) * 14 * -s.dir -
			(LABEL.spacing * LABEL.size) / 2;

		faded(
			canvas,
			lab,
			() => {
				s.label.p.paint(canvas, x, n.top);
			},
			{ x: x - 4, y: n.top - 4, width: s.label.w + 8, height: 24 },
		);
	}

	if (best > 0) {
		const str = fmt(s.kcal * outQuart(phase(t, T.note + 0.15, 0.9)));
		const w = numberWidth(s.num, str);
		const kx = left ? n.edge - s.kcalText.w : n.edge + w + s.spaceW + 2;
		const nx = left ? kx - 2 - s.spaceW - w : n.edge;

		faded(
			canvas,
			best,
			() => {
				drawNumber(
					canvas,
					s.num,
					str,
					nx - (NUM_SPACING * s.numPx) / 2,
					bestTop,
				);
				s.kcalText.p.paint(
					canvas,
					kx,
					bestTop + s.num.base - s.kcalBase,
				);
			},
			{
				x: n.left - 20,
				y: bestTop - 20,
				width: n.w + 40,
				height: s.numPx + 40,
			},
		);
	}

	if (why > 0) {
		const top = bestTop + s.numPx + 10;
		const lines = () => {
			for (let i = 0; i < s.whyLines.length; i++) {
				const line = s.whyLines[i];

				line.p.paint(
					canvas,
					left ? n.edge - line.w : n.edge,
					top + i * LINE,
				);
			}
		};

		if (why >= 1) {
			lines();
		} else {
			const dy = LAND.rise * WHY.size * (1 - why);
			const blur = LAND.blur * (1 - why);
			const paint = Skia.Paint();

			paint.setAlphaf(why);

			if (blur > 0.05) {
				paint.setImageFilter(
					Skia.ImageFilter.MakeBlur(blur, blur, TileMode.Decal, null),
				);
			}

			canvas.saveLayer(paint, {
				x: n.left - 30,
				y: top + dy - 30,
				width: n.w + 60,
				height: s.whyLines.length * LINE + 60,
			});
			canvas.translate(0, dy);
			lines();
			canvas.restore();
		}
	}

	canvas.restore();
}

export const energy = defineSlide<Scene>({
	id: "energy",
	name: "Energy",
	ink: ink.rust,
	theme: "inverted",
	dur: DUR,
	skip(data) {
		const e = data.energy;
		const active =
			(e?.activeMonthly ?? []).some((v) => v > 0) &&
			(e?.best?.kcal ?? 0) > 0 &&
			!!e?.best?.date;

		if (!((e?.totalKcal ?? 0) > 0) && !active) {
			return "No calories recorded this year.";
		}

		if (!active) {
			return "Only a yearly calorie total: no day-by-day burn to draw.";
		}

		return false;
	},
	build,
	taps: (s) => [{ at: s.rollEnd, strong: true }, { at: T.ring + 0.5 }],
	draw(canvas, t, s) {
		"worklet";

		const v = view(t, s);

		drawBackground(canvas, t, s, v);
		drawHead(canvas, t, s, v);
		drawTrace(canvas, t, s, v);
		drawMonths(canvas, t, s);
		drawNote(canvas, t, s);
	},
});
