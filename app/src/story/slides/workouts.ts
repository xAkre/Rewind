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
import { monthAt, spanOf } from "../span";
import { makeFont, makeText, type Text, type TextStyle } from "../text";
import type { Workout, Year } from "../year";

export type Lane = Workout & { monthly?: number[] };

const T = {
	total: 0.35,
	totalLabel: 0.8,
	ticks: 0.6,
	ticksDur: 1.1,
	mins: 1.5,
	words: 1.95,
	fold: 3.55,
	trace: 4.0,
	lanes: 4.4,
	race: 4.65,
	raceDur: 2.65,
	hero: 7.45,
	head: 8.0,
	num: 8.3,
	cap: 8.85,
};
const END = 12;

const PX = safe.x;
const PY = safe.top;
const SAFE_W = safe.w;
const OPEN_GAP = 46;
const FIG = 0.71;
const MID_Y = 341;
const TRACE_Y = 24;
const TRACE_TICKS_Y = 46;
const TRACK_Y = 136;
const ZOOM = 1.32;
const LANE_H = 60;
const BAR_Y = 28;
const BAR = 7;
const HERO_BAR = 18;
const GHOST_BAR = 2.5;
const GHOST_Y = 19;
const GHOST_GAP = 13;
const TICKS_H = 54;
const TICK_COLS = 104;
const TICK_ROWS = 4;
const TICK_MAX_PITCH = 7;
const SHADES = [1, 0.62, 0.42, 0.27, 0.15];
const OTHER_SHADE = 0.14;
const RACE_W = 284;
const HERO_W = 342;

const HEAD_Y = 132;
const HEAD_SIZE = 60;
const HEAD_LH = 1.02;
const HEAD_MAX_H = 150;
const HEAD_OVERHANG = 6;
const STACK0 =
	2 * HEAD_LH * HEAD_SIZE +
	(BAR_Y + GHOST_Y + 3 * GHOST_GAP + GHOST_BAR / 2) -
	(BAR_Y - HERO_BAR / 2);
const GAP = 70;
const NUM_SIZE = 124;
const NUM_INK = 28;
const CAP_DY = 145;

const ODO_SIZE = 112;
const CELL = 1.2;
const MONTH_W = 17;
const MONTHS_Y = 104;

const BG = {
	draw: 0.05,
	stagger: 0.06,
	dur: 1.1,
	marks: 0.45,
	markStagger: 0.09,
	markDur: 0.9,
	glide: 7,
};
const BEND = { cx: -70, cy: 510, r0: 372, lw: 19 };
const BG_ALPHA = 0.085;
const KO_PAD = 8;
const KO_BLUR = 7;
const TAIL_H = 50;

const NOISE_STEP = 4;
const NOISE_N = Math.ceil(HERO_W / NOISE_STEP) + 3;
const ROUGH = 0.9;

const MONTHLY: Record<string, number[]> = {
	Running: [300, 280, 320, 300, 260, 200, 180, 200, 480, 560, 560, 570],
	Cycling: [80, 90, 180, 280, 420, 520, 560, 480, 200, 90, 40, 40],
	Strength: [150, 150, 140, 140, 130, 120, 110, 120, 140, 150, 140, 150],
	Yoga: [100, 90, 90, 90, 90, 90, 100, 100, 90, 90, 90, 100],
	Swimming: [0, 0, 20, 40, 70, 110, 140, 130, 80, 30, 10, 10],
};

const NOUNS: Record<string, [string, string]> = {
	Running: ["run", "runs"],
	Cycling: ["ride", "rides"],
	Biking: ["ride", "rides"],
	Swimming: ["swim", "swims"],
	"Open water swimming": ["swim", "swims"],
	"Pool swimming": ["swim", "swims"],
	Walking: ["walk", "walks"],
	Hiking: ["hike", "hikes"],
};

const noun = (name: string, n: number) =>
	(NOUNS[name] ?? ["session", "sessions"])[n === 1 ? 0 : 1];

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

function model(data: Year) {
	const w = data.workouts;
	const lanes = (w.top as Lane[]).slice(0, 5);
	const max = Math.max(...lanes.map((l) => l.minutes));
	const win = lanes.findIndex((l) => l.minutes === max);
	const top = lanes[win];
	const daily = data.steps.daily ?? [];
	const range = spanOf(data, "workouts");
	const recorded = data.daysInMonth.map((n, m) => {
		if (range) {
			return m >= monthAt(data, range.first) &&
				m <= monthAt(data, range.last)
				? 1
				: 0;
		}

		const days = daily.slice(data.monthStart[m], data.monthStart[m] + n);

		return days.length ? days.filter((v) => v > 0).length / n : 1;
	});
	const from = Math.max(
		0,
		recorded.findIndex((r) => r > 0),
	);
	const to =
		12 -
		Math.max(
			0,
			[...recorded].reverse().findIndex((r) => r > 0),
		);
	const spread = (row: number[]) => {
		const kept = row.map((v, m) => v * recorded[m]);

		return kept.some((v) => v > 0) ? kept : row;
	};
	const running = lanes.map((l) => {
		let row =
			l.monthly && l.monthly.length === 12
				? l.monthly
				: spread(MONTHLY[l.name] ?? Array(12).fill(1));

		if (row.length !== 12 || !row.some((v) => v > 0)) {
			row = spread(Array(12).fill(1));
		}

		const k = l.minutes / row.reduce((a, b) => a + b, 0);
		const acc = [0];

		for (const v of row) {
			acc.push(acc[acc.length - 1] + v * k);
		}

		return acc;
	});

	let ledAll = true;

	for (let m = 1; m <= 12; m++) {
		const v = running.map((a) => a[m]);
		const best = Math.max(...v);

		if (best > 0 && v[win] < best - 1e-6) {
			ledAll = false;
		}
	}

	const second = Math.max(
		0,
		...lanes.filter((_, i) => i !== win).map((l) => l.minutes),
	);
	const single = lanes.length === 1 && top.sessions >= w.sessions;
	let name = top.name;
	let tail = "pulled ahead.";

	if (single && top.sessions === 1) {
		name = `One ${noun(top.name, 1)},`;
		tail = "and it counts.";
	} else if (single) {
		name = `${top.name},`;
		tail = "every time.";
	} else if (ledAll) {
		tail = "led from the start.";
	} else if (second >= 0.95 * max) {
		tail = "just edged it.";
	}

	const mins = plural(top.minutes, "minute", "minutes");
	const km = top.km ? ` and ${fmt(top.km)} km` : "";
	const cap =
		single && top.sessions === 1
			? [`${mins}${km}`, `of ${top.name.toLowerCase()}.`]
			: top.sessions === 1
				? [`${mins}${km},`, `in a single ${noun(top.name, 1)}.`]
				: [
						`${mins}${km},`,
						`across ${fmt(top.sessions)} ${noun(top.name, 2)}.`,
					];

	const n = Math.max(1, w.sessions);
	const rows = Math.min(TICK_ROWS, Math.ceil(n / TICK_COLS));
	const cols = Math.ceil(n / rows);
	const pitch = Math.min(SAFE_W / cols, TICK_MAX_PITCH);
	const rowPitch = TICKS_H / (rows - 0.3);
	const tick = {
		rows,
		cols,
		pitch,
		w: pitch * 0.49,
		h: rowPitch * 0.7,
		rowPitch,
	};

	return {
		w,
		lanes,
		max,
		win,
		top,
		running,
		from,
		to,
		name,
		tail,
		cap,
		tick,
	};
}

const inOutCubicInv = (y: number) =>
	y < 0.5 ? Math.cbrt(y / 4) : 1 - Math.cbrt(2 * (1 - y)) / 2;

type Odo = {
	size: number;
	h: number;
	x: number[];
	w: number[];
	adv: number[];
	to: number[];
	col: number[];
	width: number;
	digits: Text[];
	comma: Text;
	mask: SkPaint;
	base: number;
	cols: number;
};

function digitStyle(size: number, color: string): TextStyle {
	return { face: "display", size, weight: 400, height: CELL, color };
}

function odoWidth(
	fonts: BuildContext["fonts"],
	value: number,
	size: number,
	spacing: number,
) {
	let w = 0;

	for (const ch of fmt(value)) {
		w += makeText(fonts, ch, digitStyle(size, "#000")).w + spacing * size;
	}

	return w;
}

function fitSize(base: number, room: number, measure: (s: number) => number) {
	let size = base;

	for (let i = 0; i < 4; i++) {
		const w = measure(size);

		if (w <= room) {
			break;
		}

		size *= room / w;
	}

	return size;
}

function makeOdo(
	fonts: BuildContext["fonts"],
	value: number,
	size: number,
	spacing: number,
	color: string,
): Odo {
	const style = digitStyle(size, color);
	const digits = Array.from({ length: 10 }, (_, d) =>
		makeText(fonts, String(d), style),
	);
	const comma = makeText(fonts, ",", style);
	const ls = spacing * size;
	const h = CELL * size;
	const o = {
		x: [] as number[],
		w: [] as number[],
		adv: [] as number[],
		to: [] as number[],
		col: [] as number[],
	};
	let x = 0;
	let col = 0;

	for (const ch of fmt(value)) {
		const g = ch === "," ? comma : digits[Number(ch)];

		o.x.push(x);
		o.w.push(g.w + ls);
		o.adv.push(g.w);

		if (ch === ",") {
			o.to.push(-1);
			o.col.push(-1);
		} else {
			o.to.push(col * 10 + Number(ch));
			o.col.push(col++);
		}

		x += g.w + ls;
	}

	const mask = Skia.Paint();

	mask.setBlendMode(BlendMode.DstIn);
	mask.setShader(
		Skia.Shader.MakeLinearGradient(
			{ x: 0, y: 0 },
			{ x: 0, y: h },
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

	return {
		size,
		h,
		...o,
		width: x,
		digits,
		comma,
		mask,
		base: digits[0].p.getLineMetrics()[0]?.baseline ?? 0.8 * h,
		cols: col,
	};
}

type Mono = { font: SkFont; adv: number; base: number; size: number };

function makeMono(
	fonts: BuildContext["fonts"],
	size: number,
	spacing: number,
): Mono {
	const font = makeFont(fonts, "mono", size, 400);

	font.setSubpixel(true);
	font.setLinearMetrics(true);
	font.setHinting(FontHinting.None);
	font.setEdging(FontEdging.AntiAlias);

	const m = font.getMetrics();
	const zero = makeText(fonts, "0", { face: "mono", size, color: "#000" });

	return {
		font,
		adv: zero.w + spacing * size,
		base: (size - (m.descent - m.ascent)) / 2 - m.ascent,
		size,
	};
}

function monoBlob(m: Mono, text: string): { blob: SkTextBlob; w: number } {
	const ids = m.font.getGlyphIDs(text);
	const xs = ids.map((_, i) => Skia.RSXform(1, 0, i * m.adv, 0));

	return {
		blob: Skia.TextBlob.MakeFromRSXformGlyphs(ids, xs, m.font),
		w: ids.length * m.adv,
	};
}

function noiseRow(seed: number) {
	const rand = seeded(seed);
	const coarse = Array.from({ length: 24 }, () => rand() * 2 - 1);
	const fine = Array.from({ length: 48 }, () => rand() * 2 - 1);
	const at = (list: number[], x: number, period: number) => {
		const u = x / period;
		const i = Math.floor(u);
		const f = u - i;
		const k = f * f * (3 - 2 * f);

		return lerp(list[i % list.length], list[(i + 1) % list.length], k);
	};

	return Array.from({ length: NOISE_N }, (_, k) => {
		const x = k * NOISE_STEP;

		return ROUGH * (0.7 * at(coarse, x, 28) + 0.3 * at(fine, x, 13));
	});
}

function bendArt(n: number) {
	const { cx, cy, r0, lw } = BEND;
	const arc = (r: number) => {
		const a = Math.acos(Math.max(-1, Math.min(1, (-12 - cx) / r)));
		const deg = (a * 180) / Math.PI;

		return { r, start: deg, sweep: -2 * deg };
	};
	const arcs = [arc(r0 - 3.5)];

	for (let k = 0; k <= n; k++) {
		arcs.push(arc(r0 + k * lw));
	}

	const rad = (deg: number) => (deg * Math.PI) / 180;
	const marks = Array.from({ length: n }, (_, i) => {
		const th = rad(26 - i * 3);
		const ra = r0 + i * lw;
		const rb = ra + lw;
		const c = Math.cos(th);
		const s = Math.sin(th);
		const tn = th - rad(4.2);
		const rm = ra + lw / 2;

		return {
			x0: cx + ra * c,
			y0: cy + ra * s,
			x1: cx + rb * c,
			y1: cy + rb * s,
			tx: cx + rm * Math.cos(tn),
			ty: cy + rm * Math.sin(tn),
			rot: (tn * 180) / Math.PI,
			label: String(i + 1),
		};
	});

	return { arcs, marks };
}

type Art = ReturnType<typeof bendArt>;

function drawArt(
	canvas: SkCanvas,
	t: number,
	art: Art,
	line: SkPaint,
	mark: SkPaint,
	num: SkPaint,
	font: SkFont,
	numW: number[],
	numDy: number,
) {
	"worklet";

	const { cx, cy } = BEND;

	for (let i = 0; i < art.arcs.length; i++) {
		const a = art.arcs[i];
		const p = outCubic(phase(t, BG.draw + i * BG.stagger, BG.dur));

		if (p <= 0) {
			continue;
		}

		const path = Skia.PathBuilder.Make()
			.addArc(
				{ x: cx - a.r, y: cy - a.r, width: 2 * a.r, height: 2 * a.r },
				a.start,
				a.sweep * p,
			)
			.detach();

		canvas.drawPath(path, line);
	}

	for (let i = 0; i < art.marks.length; i++) {
		const m = art.marks[i];
		const p = outCubic(phase(t, BG.marks + i * BG.markStagger, BG.markDur));

		if (p <= 0) {
			continue;
		}

		mark.setAlphaf(p);
		num.setAlphaf(p);
		canvas.save();
		canvas.rotate(BG.glide * (1 - p), cx, cy);
		canvas.drawLine(m.x0, m.y0, m.x1, m.y1, mark);
		canvas.save();
		canvas.translate(m.tx, m.ty);
		canvas.rotate(m.rot, 0, 0);
		canvas.drawText(m.label, -numW[i] / 2, numDy, num, font);
		canvas.restore();
		canvas.restore();
	}

	mark.setAlphaf(1);
	num.setAlphaf(1);
}

type Scene = ReturnType<typeof build>;

function build({ data, fonts, theme, density }: BuildContext) {
	const M = model(data);
	const fg = theme.fg;
	const w = M.w;

	const label = makeText(fonts, plural(w.sessions, "workout", "workouts"), {
		face: "display",
		size: 36,
		weight: 300,
		italic: true,
		height: 1.1,
		color: fg,
	});

	const shrink = (
		value: number,
		base: number,
		spacing: number,
		room: number,
	) => fitSize(base, room, (s) => odoWidth(fonts, value, s, spacing));
	const totalSize = shrink(
		w.sessions,
		ODO_SIZE,
		-0.035,
		SAFE_W + 4 - 14 - HEAD_OVERHANG - label.w,
	);
	const minsSize = shrink(w.minutes, ODO_SIZE, -0.035, SAFE_W + 4);
	const numSize = shrink(M.top.minutes, NUM_SIZE, -0.04, SAFE_W + 4);
	const numScale = numSize / NUM_SIZE;
	const total = makeOdo(fonts, w.sessions, totalSize, -0.035, fg);
	const mins = makeOdo(fonts, w.minutes, minsSize, -0.035, fg);
	const num = makeOdo(fonts, M.top.minutes, numSize, -0.04, fg);

	const lineStyle: TextStyle = {
		face: "display",
		size: 32,
		weight: 300,
		italic: true,
		spacing: -0.01,
		height: 1.12,
		color: fg,
	};
	const lineH = 1.12 * 32;
	const space = (style: TextStyle) =>
		makeText(fonts, "x x", style).w - 2 * makeText(fonts, "x", style).w;
	const openSpace = space(lineStyle);
	const openLines = [
		[plural(w.minutes, "minute", "minutes"), "of", "moving"],
		["on", "purpose."],
	];
	const openWords: { t: Text; x: number; line: number; k: number }[] = [];
	let openW = 0;

	openLines.forEach((words, line) => {
		let x = 0;

		for (const word of words) {
			const t = makeText(fonts, word, lineStyle);

			openWords.push({ t, x, line, k: openWords.length });
			x += t.w + openSpace;
		}

		openW = Math.max(openW, x - openSpace);
	});

	const totalBase = total.base;
	const totalInk = totalBase - FIG * total.size;
	const minsInk = mins.base - FIG * mins.size;
	const rowH = Math.max(total.h, 1.1 * 36 + 24);
	const minsTop = totalBase + OPEN_GAP + TICKS_H + OPEN_GAP - minsInk;
	const lineTop = minsTop + mins.h - 6;
	const bottom = lineTop + 2 * lineH;
	const openY = MID_Y - (totalInk + bottom) / 2;
	const ticksY = openY + totalBase + OPEN_GAP;
	const openBoxW = Math.max(
		-4 + total.width + 14 + label.w,
		-4 + mins.width,
		openW,
	);

	const headName = (size: number): TextStyle => ({
		face: "display",
		size,
		weight: 400,
		spacing: -0.03,
		height: HEAD_LH,
		color: fg,
	});
	const headTail = (size: number): TextStyle => ({
		...headName(size),
		weight: 300,
		italic: true,
	});
	const nameWords = M.name.split(" ");
	const tailWords = M.tail.split(" ");
	const measureHead = (size: number) => {
		const sp = space(headName(size));
		const ws = nameWords.map((s) => makeText(fonts, s, headName(size)).w);
		const tw = tailWords.map((s) => makeText(fonts, s, headTail(size)).w);
		const tailW = tw.reduce((a, b) => a + b, 0) + sp * (tw.length - 1);

		return { sp, ws, tailW };
	};
	const at60 = measureHead(HEAD_SIZE);
	const lineWidths = (ws: number[], sp: number, breaks: number[]) =>
		[...breaks, ws.length].map((end, j, all) => {
			const start = j ? all[j - 1] : 0;

			return (
				ws.slice(start, end).reduce((a, b) => a + b, 0) +
				sp * (end - start - 1)
			);
		});
	const splits = (from: number, left: number): number[][] =>
		!left
			? [[]]
			: Array.from(
					{ length: Math.max(0, nameWords.length - from) },
					(_, k) => from + k,
				).flatMap((j) =>
					splits(j + 1, left - 1).map((rest) => [j, ...rest]),
				);
	let best = { k: 1, size: 0, br: [] as number[] };
	let found = false;

	for (let k = 1; k <= Math.min(3, nameWords.length); k++) {
		for (const br of splits(1, k - 1)) {
			const widest = Math.max(
				at60.tailW,
				...lineWidths(at60.ws, at60.sp, br),
			);
			const size = Math.min(
				HEAD_SIZE,
				(HEAD_SIZE * (SAFE_W - HEAD_OVERHANG)) / widest,
				HEAD_MAX_H / ((k + 1) * HEAD_LH),
			);

			if (!found || size > best.size * (k === best.k ? 1 : 1.15)) {
				best = { k, size, br };
				found = true;
			}
		}
	}

	const headWidth = (size: number) => {
		const m = measureHead(size);

		return Math.max(m.tailW, ...lineWidths(m.ws, m.sp, best.br));
	};
	const headSize = fitSize(best.size, SAFE_W - HEAD_OVERHANG, headWidth);
	const hm = measureHead(headSize);
	const headLines = [...best.br, nameWords.length].map((end, j, all) =>
		nameWords.slice(j ? all[j - 1] : 0, end),
	);
	const head: { t: Text; x: number; line: number }[] = [];

	headLines.forEach((words, line) => {
		let x = 0;

		for (const word of words) {
			const t = makeText(fonts, word, headName(headSize));

			head.push({ t, x, line });
			x += t.w + hm.sp;
		}
	});

	let tx = 0;

	for (const word of tailWords) {
		const t = makeText(fonts, word, headTail(headSize));

		head.push({ t, x: tx, line: best.k });
		tx += t.w + hm.sp;
	}

	const headW = Math.max(hm.tailW, ...lineWidths(hm.ws, hm.sp, best.br));

	const capStyle: TextStyle = {
		face: "text",
		size: 23,
		weight: 400,
		italic: true,
		height: 1.3,
		color: fg,
	};
	const cap = M.cap.map((s) => makeText(fonts, s, capStyle));
	const capW = Math.max(...cap.map((c) => c.w));
	const capH = cap.length * 1.3 * 23;

	const hh = (best.k + 1) * HEAD_LH * headSize;
	const ghosts = M.lanes.length - 1;
	const bb =
		(ghosts
			? BAR_Y + GHOST_Y + (ghosts - 1) * GHOST_GAP + GHOST_BAR / 2
			: BAR_Y + HERO_BAR / 2) -
		(BAR_Y - HERO_BAR / 2);
	const nc = (CAP_DY - NUM_INK) * (numScale - 1);
	const d = (STACK0 - hh - bb - nc) / 4;
	const headTop = HEAD_Y + d;
	const barTop = headTop + hh + GAP + d;
	const heroY = barTop - (BAR_Y - HERO_BAR / 2);
	const numTop = barTop + bb + GAP + d - NUM_INK * numScale;
	const capTop = numTop + CAP_DY * numScale;
	const numInk = numTop + NUM_INK * numScale;

	const nameMono0 = makeMono(fonts, 11, 0.14);
	const labels = M.lanes.map(
		(l) =>
			`${l.name}${l.km ? ` · ${fmt(l.km)} km` : ""}`.length *
			nameMono0.adv,
	);
	const widest = Math.max(...labels);
	const zoom = Math.max(1, Math.min(ZOOM, (SAFE_W + 20) / widest));
	const nameSize = widest > SAFE_W ? (11 * SAFE_W) / widest : 11;
	const nameMono = makeMono(fonts, nameSize, 0.14);
	const valMono = makeMono(fonts, 12, 0.04);
	const traceMono = makeMono(fonts, 12, 0.14);
	const monthMono = makeMono(fonts, 11, 0);
	const names = M.lanes.map((l) => monoBlob(nameMono, l.name.toUpperCase()));
	const traceText = `${fmt(w.sessions)} ${plural(w.sessions, "workout", "workouts")} · ${fmt(w.minutes)} ${plural(w.minutes, "minute", "minutes")}`;
	const trace = monoBlob(traceMono, traceText.toUpperCase());
	const monthLetters = data.months.map((m) => m[0]);
	const monthOn = data.months.map((_, k) => {
		if (k < M.from || k > Math.min(11, Math.floor(M.to))) {
			return 1e9;
		}

		if (k === M.from) {
			return T.race;
		}

		return (
			T.race + T.raceDur * inOutCubicInv((k - M.from) / (M.to - M.from))
		);
	});

	const { rows, pitch } = M.tick;
	const shade: number[] = [];

	M.lanes.forEach((l, i) => {
		for (let k = 0; k < l.sessions; k++) {
			shade.push(i);
		}
	});

	while (shade.length < w.sessions) {
		shade.push(5);
	}

	const tones = [...SHADES, OTHER_SHADE];
	const ticks = {
		x: [] as number[],
		y: [] as number[],
		col: [] as number[],
		shade: [] as number[],
	};
	const tickPaths = tones.map(() => Skia.PathBuilder.Make());

	shade.slice(0, w.sessions).forEach((o, k) => {
		const x = Math.floor(k / rows) * pitch;
		const y = (k % rows) * M.tick.rowPitch;

		ticks.x.push(x);
		ticks.y.push(y);
		ticks.col.push(Math.floor(k / rows));
		ticks.shade.push(o);
		tickPaths[o].addRect({ x, y, width: M.tick.w, height: M.tick.h });
	});

	const tickPaints = tones.map((o) => {
		const p = fill(fg);

		p.setAlphaf(o);

		return p;
	});

	const art = bendArt(M.lanes.length);
	const numFont = makeFont(fonts, "display", 15, 400);

	numFont.setSubpixel(true);
	numFont.setLinearMetrics(true);
	numFont.setHinting(FontHinting.None);
	const numW = art.marks.map((m) => numFont.getTextWidth(m.label));
	const nm = numFont.getMetrics();
	const numDy = (-nm.ascent - nm.descent) / 2;
	const artLine = stroke(fg, 0.9);
	const artMark = stroke(fg, 1.2);
	const artInk = fill(fg);
	const artReady = Math.max(
		BG.draw + (art.arcs.length - 1) * BG.stagger + BG.dur,
		BG.marks + (art.marks.length - 1) * BG.markStagger + BG.markDur,
	);
	const res = Math.min(3, Math.max(1, density));
	const snapshot = (draw: (canvas: SkCanvas) => void): SkImage | null => {
		const surface = Skia.Surface.Make(
			Math.ceil(page.w * res),
			Math.ceil(page.h * res),
		);

		if (!surface) {
			return null;
		}

		const canvas = surface.getCanvas();

		canvas.scale(res, res);
		draw(canvas);
		surface.flush();

		return surface.makeImageSnapshot();
	};
	const artImage = snapshot((canvas) =>
		drawArt(
			canvas,
			END,
			art,
			artLine,
			artMark,
			artInk,
			numFont,
			numW,
			numDy,
		),
	);

	const tailErase = eraser(KO_BLUR);

	tailErase.setShader(
		Skia.Shader.MakeLinearGradient(
			{ x: 0, y: 0 },
			{ x: 0, y: TAIL_H + 2 * KO_PAD },
			[Skia.Color("black"), Skia.Color("transparent")],
			[0, 1],
			TileMode.Clamp,
		),
	);

	const scene = {
		lanes: M.lanes.map((l) => ({
			minutes: l.minutes,
			km: l.km ?? 0,
		})),
		max: M.max,
		win: M.win,
		running: M.running,
		from: M.from,
		to: M.to,
		tick: M.tick,
		ticks,
		tickPaths: tickPaths.map((b) => b.detach()),
		tickPaints,
		total,
		mins,
		num,
		label,
		openWords,
		lineH,
		openY,
		ticksY,
		totalLabelX: -4 + total.width + 14,
		totalTop: rowH - total.h,
		labelTop: rowH - 24 - 1.1 * 36,
		minsTop,
		lineTop,
		head,
		headSize,
		headTop,
		cap,
		capTop,
		heroY,
		numTop,
		zoom,
		nameMono,
		valMono,
		traceMono,
		monthMono,
		names,
		trace,
		monthLetters,
		monthOn,
		noise: { top: noiseRow(29), bot: noiseRow(71) },
		box: {
			open: { top: totalInk, bottom: bottom + 10, w: openBoxW },
			traceW: trace.w,
			head: {
				top: headTop,
				bottom: headTop + hh + 6,
				w: headW + HEAD_OVERHANG,
			},
			num: {
				top: numInk - 4,
				bottom: numInk + (FIG * NUM_SIZE + 26) * numScale,
				w: num.width - 4,
			},
			cap: { top: capTop, bottom: capTop + capH, w: capW },
		},
		art,
		artReady,
		artImage,
		finalImage: null as SkImage | null,
		finalBars: [] as SkPath[],
		numFont,
		numW,
		numDy,
		paint: {
			ink: fill(fg),
			bar: fill(fg),
			artLine,
			artMark,
			artInk,
			erase: eraser(KO_BLUR),
			tailErase,
		},
	};

	const end = pose(END, scene);

	scene.finalBars = end.lanes.map((l, i) =>
		barPath(
			l.len,
			l.thick,
			i === scene.win,
			scene.noise.top,
			scene.noise.bot,
		),
	);
	scene.finalImage = snapshot((canvas) =>
		drawBackground(canvas, END, scene, end),
	);

	return scene;
}

function raceAt(t: number, s: Scene) {
	"worklet";

	const year = lerp(s.from, s.to, inOutCubic(phase(t, T.race, T.raceDur)));
	const m = Math.min(11, Math.floor(year));
	const mins: number[] = [];
	let most = 0;
	let lead = -1;

	for (let i = 0; i < s.running.length; i++) {
		const a = s.running[i];
		const v = a[m] + (a[m + 1] - a[m]) * (year - m);

		mins.push(v);

		if (lead < 0 || v > most) {
			most = v;
			lead = i;
		}
	}

	return {
		year,
		mins,
		lead: year > s.from + 0.3 && most > 0 ? lead : -1,
	};
}

function pose(t: number, s: Scene) {
	"worklet";

	const gone = outCubic(phase(t, T.fold, 0.4));
	const fold = inOutCubic(phase(t, T.fold + 0.2, 0.8));
	const trace = outCubic(phase(t, T.trace, 0.6));
	const race = raceAt(t, s);
	const cam = lerp(s.zoom, 1, inOutCubic(phase(t, T.race - 0.1, 2)));
	const hero = inOutCubic(phase(t, T.hero, 0.95));
	const fade = 1 - phase(t, T.hero, 0.35);
	const scale = lerp(RACE_W, HERO_W, hero) / s.max;
	const trackY = lerp(TRACK_Y, s.heroY, hero);
	const ext = {
		win: [1e9, -1e9, 0, 0],
		others: [1e9, -1e9, 0, 0],
	};
	const lanes: {
		appear: number;
		thick: number;
		len: number;
		y: number;
	}[] = [];

	for (let i = 0; i < s.lanes.length; i++) {
		const win = i === s.win;
		const rank = i < s.win ? i + 1 : i;
		const appear = outCubic(phase(t, T.lanes + i * 0.07, 0.6));
		const thick = lerp(BAR, win ? HERO_BAR : GHOST_BAR, hero);
		const len = Math.max(thick, race.mins[i] * scale);
		const y = lerp(
			i * LANE_H,
			win ? 0 : GHOST_Y + (rank - 1) * GHOST_GAP,
			hero,
		);
		const e = win ? ext.win : ext.others;
		const words = fade > 0.02;

		lanes.push({ appear, thick, len, y });
		e[0] = Math.min(e[0], y + (words ? 0 : BAR_Y - thick / 2));
		e[1] = Math.max(e[1], y + BAR_Y + Math.max(thick / 2, words ? 8 : 0));
		e[2] = Math.max(e[2], words ? SAFE_W : len);
		e[3] = Math.max(e[3], appear);
	}

	return {
		gone,
		fold,
		trace,
		race,
		cam,
		hero,
		fade,
		trackY,
		lanes,
		ext,
		openY: lerp(s.openY, s.openY - 14, gone),
		stripY: lerp(s.ticksY, TRACE_TICKS_Y, fold),
		months: outCubic(phase(t, T.lanes, 0.6)) * fade,
	};
}

type Pose = ReturnType<typeof pose>;

function drawBackground(canvas: SkCanvas, t: number, s: Scene, v: Pose) {
	"worklet";

	if (s.finalImage && t >= T.cap) {
		canvas.drawImageRectOptions(
			s.finalImage,
			{
				x: 0,
				y: 0,
				width: s.finalImage.width(),
				height: s.finalImage.height(),
			},
			{ x: 0, y: 0, width: page.w, height: page.h },
			FilterMode.Linear,
			MipmapMode.None,
		);

		return;
	}

	const layer = Skia.Paint();

	layer.setAlphaf(BG_ALPHA);
	canvas.saveLayer(layer, { x: 0, y: 0, width: page.w, height: page.h });

	if (s.artImage && t >= s.artReady) {
		canvas.drawImageRectOptions(
			s.artImage,
			{
				x: 0,
				y: 0,
				width: s.artImage.width(),
				height: s.artImage.height(),
			},
			{ x: 0, y: 0, width: page.w, height: page.h },
			FilterMode.Linear,
			MipmapMode.None,
		);
	} else {
		drawArt(
			canvas,
			t,
			s.art,
			s.paint.artLine,
			s.paint.artMark,
			s.paint.artInk,
			s.numFont,
			s.numW,
			s.numDy,
		);
	}

	const e = s.paint.erase;
	const keep = (
		x0: number,
		y0: number,
		x1: number,
		y1: number,
		o: number,
	) => {
		const a = clamp(o);
		const w = x1 - x0 + 2 * KO_PAD;
		const h = y1 - y0 + 2 * KO_PAD;

		if (a <= 0.001 || w <= 0 || h <= 0) {
			return;
		}

		e.setAlphaf(a);
		canvas.drawRect(
			{ x: PX + x0 - KO_PAD, y: PY + y0 - KO_PAD, width: w, height: h },
			e,
		);
	};

	e.setAlphaf(1);
	canvas.drawRect({ x: -20, y: -20, width: 430, height: 88 }, e);
	canvas.drawRRect(
		{ rect: { x: 124, y: 756, width: 142, height: 70 }, rx: 35, ry: 35 },
		e,
	);

	const B = s.box;

	keep(
		-4,
		v.openY + B.open.top,
		B.open.w,
		v.openY + B.open.bottom,
		1 - v.gone,
	);
	keep(
		0,
		v.stripY,
		s.tick.cols * s.tick.pitch,
		v.stripY + TICKS_H * lerp(1, 0.5, v.fold),
		1,
	);
	keep(0, TRACE_Y, B.traceW, TRACE_Y + 12, v.trace);
	keep(SAFE_W - 12 * MONTH_W, MONTHS_Y, SAFE_W, MONTHS_Y + 11, v.months);

	const groups = [v.ext.win, v.ext.others];

	for (let g = 0; g < groups.length; g++) {
		const [top, bottom, right, shown] = groups[g];

		keep(
			0,
			v.trackY + top * v.cam,
			right * v.cam,
			v.trackY + bottom * v.cam,
			bottom > top ? shown : 0,
		);
	}

	const raceEnd = v.trackY + Math.max(v.ext.win[1], v.ext.others[1]) * v.cam;
	const tail = clamp(v.ext.win[3] * (1 - v.hero));

	if (tail > 0.001) {
		const te = s.paint.tailErase;

		te.setAlphaf(tail);
		canvas.save();
		canvas.translate(PX - KO_PAD, PY + raceEnd - KO_PAD);
		canvas.drawRect(
			{
				x: 0,
				y: 0,
				width: SAFE_W * v.cam + 2 * KO_PAD,
				height: TAIL_H + 2 * KO_PAD,
			},
			te,
		);
		canvas.restore();
	}

	keep(0, B.head.top, B.head.w, B.head.bottom, phase(t, T.head - 0.4, 0.4));
	keep(-4, B.num.top, B.num.w, B.num.bottom, phase(t, T.num - 0.3, 0.3));
	keep(0, B.cap.top, B.cap.w, B.cap.bottom + 14, phase(t, T.cap - 0.3, 0.3));
	canvas.restore();
}

function landing(o: Odo, start: number) {
	const last = o.cols - 1;

	return start + last * 0.05 + 0.8 + last * 0.09;
}

function drawOdo(
	canvas: SkCanvas,
	o: Odo,
	x: number,
	y: number,
	t: number,
	start: number,
	alpha: number,
) {
	"worklet";

	if (alpha <= 0.001) {
		return;
	}

	const last = o.cols - 1;
	const landed = t >= start + last * 0.05 + 0.8 + last * 0.09;

	if (landed && alpha >= 0.999) {
		canvas.save();
		canvas.translate(x, y);

		for (let i = 0; i < o.to.length; i++) {
			const cx = o.x[i];

			if (o.to[i] >= 0) {
				o.digits[o.to[i] % 10].p.paint(canvas, cx, 0);
				continue;
			}

			const cell = { x: cx - 10, y: 0, width: o.w[i] + 20, height: o.h };

			canvas.saveLayer(undefined, cell);
			o.comma.p.paint(canvas, cx, 0);
			canvas.drawRect(cell, o.mask);
			canvas.restore();
		}

		canvas.restore();

		return;
	}

	const bounds = { x: -30, y: 0, width: o.width + 60, height: o.h };
	let layer: SkPaint | undefined;

	if (alpha < 0.999) {
		layer = Skia.Paint();
		layer.setAlphaf(alpha);
	}

	canvas.save();
	canvas.translate(x, y);
	canvas.saveLayer(layer, bounds);

	for (let i = 0; i < o.to.length; i++) {
		const cx = o.x[i];

		if (o.to[i] < 0) {
			o.comma.p.paint(canvas, cx, 0);
			continue;
		}

		const j = o.col[i];
		const p = outQuart(phase(t, start + j * 0.05, 0.8 + j * 0.09));
		const pos = p * o.to[i];
		const k0 = Math.floor(pos);
		const frac = pos - k0;

		for (let n = 0; n < (frac > 0.0005 ? 2 : 1); n++) {
			const g = o.digits[(k0 + n) % 10];

			g.p.paint(canvas, cx + (o.adv[i] - g.w) / 2, (n - frac) * o.h);
		}
	}

	canvas.drawRect(bounds, o.mask);
	canvas.restore();
	canvas.restore();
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

function monoText(
	canvas: SkCanvas,
	m: Mono,
	paint: SkPaint,
	text: string,
	x: number,
	y: number,
) {
	"worklet";

	for (let i = 0; i < text.length; i++) {
		const ch = text[i];

		if (ch !== " ") {
			canvas.drawText(ch, x + i * m.adv, y, paint, m.font);
		}
	}
}

function drawOpen(canvas: SkCanvas, t: number, s: Scene, v: Pose) {
	"worklet";

	const alpha = Math.min(phase(t, T.total, 0.25), 1 - v.gone);

	if (alpha <= 0.001) {
		return;
	}

	const sc = lerp(1, 0.96, v.gone);
	const bounds = {
		x: -40,
		y: -20,
		width: SAFE_W + 80,
		height: s.lineTop + 2 * s.lineH + 60,
	};

	canvas.save();
	canvas.translate(PX, PY + v.openY);
	canvas.scale(sc, sc);
	faded(
		canvas,
		alpha,
		() => {
			drawOdo(canvas, s.total, -4, s.totalTop, t, T.total, 1);

			const label = outCubic(phase(t, T.totalLabel, 0.7));

			const lx = s.totalLabelX - 10 * (1 - label);

			faded(
				canvas,
				label,
				() => {
					s.label.p.paint(canvas, lx, s.labelTop);
				},
				{
					x: lx - 20,
					y: s.labelTop - 20,
					width: s.label.w + 40,
					height: s.label.h + 40,
				},
			);
			drawOdo(
				canvas,
				s.mins,
				-4,
				s.minsTop,
				t,
				T.mins,
				phase(t, T.mins, 0.25),
			);

			for (let i = 0; i < s.openWords.length; i++) {
				const w = s.openWords[i];

				rise(
					canvas,
					w.t,
					w.x,
					s.lineTop + w.line * s.lineH,
					s.lineH,
					0.2 * 32,
					t,
					T.words + w.k * 0.12,
					0.7,
				);
			}
		},
		bounds,
	);
	canvas.restore();
}

function drawTicks(canvas: SkCanvas, t: number, s: Scene, v: Pose) {
	"worklet";

	const { rows, cols, pitch, w, h } = s.tick;
	const span = Math.max(1, cols - 1);
	const landed =
		t >= T.ticks + T.ticksDur + 0.3
			? cols
			: Math.max(
					0,
					Math.min(
						cols,
						Math.floor(((t - 0.3 - T.ticks) / T.ticksDur) * span) +
							1,
					),
				);

	canvas.save();
	canvas.translate(PX, PY + v.stripY);
	canvas.scale(1, lerp(1, 0.5, v.fold));

	if (landed > 0) {
		canvas.save();

		if (landed < cols) {
			canvas.clipRect(
				{
					x: -1,
					y: -40,
					width: landed * pitch + 1,
					height: TICKS_H + 80,
				},
				ClipOp.Intersect,
				true,
			);
		}

		for (let i = 0; i < s.tickPaths.length; i++) {
			canvas.drawPath(s.tickPaths[i], s.tickPaints[i]);
		}

		canvas.restore();
	}

	for (let k = landed * rows; k < s.ticks.x.length; k++) {
		const at = T.ticks + (s.ticks.col[k] / span) * T.ticksDur;
		const sy = Math.round(outBack(phase(t, at, 0.3)) * 100) / 100;

		if (sy <= 0) {
			break;
		}

		canvas.drawRect(
			{
				x: s.ticks.x[k],
				y: s.ticks.y[k] + h * (1 - sy),
				width: w,
				height: h * sy,
			},
			s.tickPaints[s.ticks.shade[k]],
		);
	}

	canvas.restore();
}

function barPath(
	len: number,
	thick: number,
	rough: boolean,
	top: number[],
	bot: number[],
): SkPath {
	"worklet";

	const r = thick / 2;
	const y0 = BAR_Y - r;
	const y1 = BAR_Y + r;
	const body = Math.max(0, len - r);
	const b = Skia.PathBuilder.Make();
	const amp = rough ? 1 : 0;
	const n = Math.ceil(body / NOISE_STEP);

	b.moveTo(0, y0 + amp * top[0]);

	for (let k = 1; k < n; k++) {
		b.lineTo(k * NOISE_STEP, y0 + amp * top[k]);
	}

	b.lineTo(body, y0);
	b.arcToOval(
		{ x: body - r, y: y0, width: thick, height: thick },
		-90,
		180,
		false,
	);

	for (let k = n - 1; k >= 0; k--) {
		b.lineTo(k * NOISE_STEP, y1 + amp * bot[k]);
	}

	b.close();

	return b.detach();
}

function leadHistory(t: number, s: Scene) {
	"worklet";

	const out: number[] = [];

	for (let k = 0; k <= 15; k++) {
		out.push(raceAt(t - 0.02 * k, s).lead);
	}

	return out;
}

function leadMix(history: number[], i: number) {
	"worklet";

	const now = history[0] === i;

	for (let k = 1; k < history.length; k++) {
		if ((history[k] === i) !== now) {
			const c = cssEase(clamp((0.02 * k - 0.01) / 0.3));

			return now ? c : 1 - c;
		}
	}

	return now ? 1 : 0;
}

function drawRace(canvas: SkCanvas, t: number, s: Scene, v: Pose) {
	"worklet";

	const ink = s.paint.ink;

	if (v.months > 0.001) {
		const m = s.monthMono;
		const x0 = PX + SAFE_W - 12 * MONTH_W;

		for (let k = 0; k < s.monthLetters.length; k++) {
			const on = cssEase(clamp((t - s.monthOn[k]) / 0.25));

			ink.setAlphaf(lerp(0.18, 1, on) * v.months);
			canvas.drawText(
				s.monthLetters[k],
				x0 + k * MONTH_W + (MONTH_W - m.adv) / 2,
				PY + MONTHS_Y + m.base,
				ink,
				m.font,
			);
		}
	}

	if (t < T.lanes) {
		ink.setAlphaf(1);

		return;
	}

	const words = v.fade > 0.001;
	const history = words ? leadHistory(t, s) : [];
	const settled = s.finalBars.length > 0 && t >= T.hero + 0.95;

	canvas.save();
	canvas.translate(PX, PY + v.trackY);
	canvas.scale(v.cam, v.cam);

	for (let i = 0; i < s.lanes.length; i++) {
		const l = v.lanes[i];

		if (l.appear <= 0) {
			continue;
		}

		const win = i === s.win;
		const bar = s.paint.bar;
		const rough = win || v.hero < 0.4;

		bar.setAlphaf(l.appear * (win ? 1 : lerp(1, 0.34, v.hero)));
		canvas.save();
		canvas.translate(0, l.y);
		canvas.drawPath(
			settled
				? s.finalBars[i]
				: barPath(l.len, l.thick, rough, s.noise.top, s.noise.bot),
			bar,
		);

		if (words) {
			const a = l.appear * v.fade * lerp(0.64, 1, leadMix(history, i));
			const lane = s.lanes[i];
			const name = s.names[i];
			const nx = -10 * (1 - l.appear);
			const nm = s.nameMono;

			ink.setAlphaf(a);
			canvas.drawTextBlob(name.blob, nx, nm.base, ink);

			if (lane.km > 0) {
				const km = ` · ${fmt((lane.km * v.race.mins[i]) / lane.minutes)} KM`;

				monoText(canvas, nm, ink, km, nx + name.w, nm.base);
			}

			const vm = s.valMono;

			monoText(
				canvas,
				vm,
				ink,
				fmt(v.race.mins[i]),
				l.len + 9,
				BAR_Y - 6 + vm.base,
			);
		}

		canvas.restore();
	}

	canvas.restore();
	ink.setAlphaf(1);
}

function drawHero(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	if (t < T.head) {
		return;
	}

	const lh = HEAD_LH * s.headSize;

	for (let i = 0; i < s.head.length; i++) {
		const w = s.head[i];

		rise(
			canvas,
			w.t,
			PX + w.x,
			PY + s.headTop + w.line * lh,
			lh,
			0.2 * s.headSize,
			t,
			T.head + i * 0.16,
			0.8,
		);
	}

	drawOdo(
		canvas,
		s.num,
		PX - 4,
		PY + s.numTop,
		t,
		T.num,
		phase(t, T.num, 0.25),
	);

	const cap = outCubic(phase(t, T.cap, 0.8));

	if (cap <= 0) {
		return;
	}

	const y = PY + s.capTop + 14 * (1 - cap);

	faded(
		canvas,
		cap,
		() => {
			for (let i = 0; i < s.cap.length; i++) {
				s.cap[i].p.paint(canvas, PX, y + i * 1.3 * 23);
			}
		},
		{ x: PX - 20, y: y - 20, width: SAFE_W + 40, height: 120 },
	);
}

export const workouts = defineSlide<Scene>({
	id: "workouts",
	name: "Workouts",
	ink: ink.forest,
	theme: "paper",
	dur: 13,
	skip: (data) => {
		const w = data.workouts;

		return !w?.sessions || !w.top?.length
			? "No workouts recorded this year."
			: false;
	},
	build,
	taps: (s) => [
		{ at: landing(s.total, T.total) },
		{ at: landing(s.mins, T.mins) },
		{ at: landing(s.num, T.num), strong: true },
	],
	draw(canvas, t, s) {
		"worklet";

		const v = pose(t, s);

		drawBackground(canvas, t, s, v);
		drawOpen(canvas, t, s, v);
		drawTicks(canvas, t, s, v);

		if (v.trace > 0.001) {
			const m = s.traceMono;

			s.paint.ink.setAlphaf(v.trace);
			canvas.drawTextBlob(
				s.trace.blob,
				PX,
				PY + TRACE_Y + 8 * (1 - v.trace) + m.base,
				s.paint.ink,
			);
			s.paint.ink.setAlphaf(1);
		}

		drawRace(canvas, t, s, v);
		drawHero(canvas, t, s);
	},
});
