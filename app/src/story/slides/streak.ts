import {
	BlendMode,
	ClipOp,
	ColorChannel,
	FilterMode,
	MipmapMode,
	type SkCanvas,
	type SkContourMeasure,
	type SkImage,
	type SkImageFilter,
	Skia,
	type SkPath,
	type SkShader,
	TileMode,
} from "@shopify/react-native-skia";
import { ink } from "@/theme/ink";
import {
	clamp,
	fmt,
	inOutCubic,
	lerp,
	outCubic,
	outExpo,
	phase,
} from "../motion";
import { eraser, faded, fill, stroke } from "../paint";
import { seeded } from "../random";
import { type BuildContext, defineSlide, page, safe } from "../slide";
import { makeText, type Text } from "../text";
import type { Year } from "../year";

const OX = safe.x;
const OY = safe.top;
const SAFE_W = safe.w;
const SAFE_H = 676;

const BIG_PX = 104;
const SMALL_PX = 38;
const HEAD_Y = 14;
const BIG_MID = 322;

const H = 70;
const GAP = 16;
const COL = 112;
const ROW = 100;
const GROUP_W = 3 * GAP + 22;
const PAD = 14;
const SW = 5.6;
const SW_SLASH = 4.6;

const UNIT_GAP = 14;
const ODO_PX = 150;
const LABEL_INK = 76;
const AGAIN_INK = 625;
const DIGIT_INK = 20;
const DATES_AT = 140;
const COUNT_H = 165;
const GAP_MIN = 38;
const FIELD_MAX_H = AGAIN_INK - LABEL_INK - COUNT_H - 3 * GAP_MIN;
const K_MAX = 3.2;
const ZOOM = 2.7;

const T = {
	words: [0.4, 0.8, 1.2],
	shrink: 1.85,
	goal: 2.85,
	tally: 2.6,
	tallyDur: 2.35,
	cam: 3.05,
	camDur: 2.1,
	unit: 5.0,
	dates: 5.5,
	again: 6.3,
};

const BG = { sums: 0.15, step: 0.4, alpha: 0.12, pad: 12, blur: 4, gap: 24 };
const SHARE_BOX = { x0: 120, y0: 762, x1: 270, y1: 830 };
const TILE_PX = 720;
const TILE_UNITS = 120;
const UNDERLINE = "M3 8 Q60 3 110 6 T197 5";

const holesOf = (a: number, b: number) => [
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	a,
	b,
];

type Box = { x0: number; y0: number; x1: number; y1: number };
type Quad = [number, number, number, number, number, number];
type Mark = {
	q: Quad;
	slash: boolean;
	cx: number;
	cy: number;
	at: number;
	dur: number;
};

function dayOf(data: Year, i: number) {
	let m = 11;

	while (m > 0 && data.monthStart[m] > i) {
		m--;
	}

	return [i - data.monthStart[m] + 1, m];
}

function copyFor(data: Year) {
	const s = data.streak;
	const next = data.year + 1;
	const goal = fmt(s.goal);
	const [d1, m1] = dayOf(data, s.fromIndex);
	const [d2, m2] = dayOf(data, s.toIndex);
	const month = (m: number) => data.months[m];

	if (s.days <= 1) {
		const n = Math.max(1, s.goalDays || 1);

		if (n === 1) {
			return {
				words: ["One.", "Big.", "Day."],
				label: `${goal} steps or more`,
				n,
				unit: "day\non target",
				line: `On ${d1} ${month(m1)}.`,
				again: `More like it in ${next}?`,
			};
		}

		return {
			words: ["Step.", "By.", "Step."],
			label: `${goal} steps, one day at a time`,
			n,
			unit: "days\non target",
			line: "Each one a fresh start.",
			again: `Two in a row in ${next}?`,
		};
	}

	const daily = data.steps?.daily ?? [];
	let lastDay = daily.length - 1;

	while (lastDay > 0 && !(daily[lastDay] > 0)) {
		lastDay--;
	}

	const unfinished =
		lastDay === data.today && daily[lastDay] < (s.goal || 8000);
	const end = unfinished ? lastDay - 1 : lastDay;
	const going = end > 0 && s.toIndex >= end;
	let line = `${d1} ${month(m1)} to ${d2} ${month(m2)}.`;

	if (going) {
		line =
			s.fromIndex === 0
				? "All year, and counting."
				: `Since ${d1} ${month(m1)}, and counting.`;
	} else if (m1 === m2) {
		line = `${d1} to ${d2} ${month(m2)}.`;
	}

	return {
		words:
			s.days < 7
				? ["Day.", "After.", "Day."]
				: ["Every.", "Single.", "Day."],
		label: `${goal} steps, no days off`,
		n: s.days,
		unit: "days\nin a row",
		line,
		again: going ? `Keep it going into ${next}?` : `Go again in ${next}?`,
	};
}

function columnsFor(groups: number) {
	let best = { cols: 1, k: 0, tall: 1 };

	for (let cols = 1; cols <= groups; cols++) {
		const rows = Math.ceil(groups / cols);
		const byWidth = (SAFE_W - 4) / ((cols - 1) * COL + GROUP_W);
		const k = Math.min(
			K_MAX,
			byWidth,
			FIELD_MAX_H / ((rows - 1) * ROW + H),
		);
		const tall =
			rows === 1 && k === byWidth
				? Math.max(1, Math.min(1.5, FIELD_MAX_H / (k * H) - 0.1))
				: 1;

		if (k > best.k + 1e-6) {
			best = { cols, k, tall };
		}
	}

	return best;
}

function buildMarks(days: number) {
	const rand = seeded(4141);
	const j = (n: number) => (rand() - 0.5) * n;
	const groups = Math.ceil(days / 5);
	const { cols, tall } = columnsFor(groups);
	const Ht = H * tall;
	const marks: Mark[] = [];
	const box: Box = {
		x0: Number.POSITIVE_INFINITY,
		y0: Number.POSITIVE_INFINITY,
		x1: Number.NEGATIVE_INFINITY,
		y1: Number.NEGATIVE_INFINITY,
	};
	const take = (...pts: [number, number][]) => {
		for (const [x, y] of pts) {
			box.x0 = Math.min(box.x0, x);
			box.x1 = Math.max(box.x1, x);
			box.y0 = Math.min(box.y0, y);
			box.y1 = Math.max(box.y1, y);
		}
	};

	for (let g = 0; g < groups; g++) {
		const gx = PAD + 11 + (g % cols) * COL + j(6);
		const gy = PAD + Math.floor(g / cols) * ROW + j(6);

		if (groups > 1) {
			take([gx - 11, gy], [gx + 3 * GAP + 11, gy + Ht]);
		}

		for (let k = 0; k < 5 && marks.length < days; k++) {
			let q: Quad;

			if (k < 4) {
				const x = gx + k * GAP + j(3);
				const y1 = gy + j(6);
				const y2 = gy + Ht + j(6);
				const lean = j(6);
				const bow = j(5);

				q = [x, y1, x + lean / 2 + bow, (y1 + y2) / 2, x + lean, y2];
				take([x, y1], [x + lean, y2], [q[2], q[3]]);
			} else {
				const x1 = gx - 11 + j(4);
				const y1 = gy + Ht * 0.8 + j(8);
				const x2 = gx + 3 * GAP + 11 + j(4);
				const y2 = gy + Ht * 0.18 + j(8);

				q = [
					x1,
					y1,
					(x1 + x2) / 2 + j(6),
					(y1 + y2) / 2 + j(10),
					x2,
					y2,
				];
				take([x1, y1], [x2, y2]);
			}

			marks.push({
				q,
				slash: k === 4,
				cx: gx + 1.5 * GAP,
				cy: gy + Ht / 2,
				at: 0,
				dur: 0,
			});
		}
	}

	const dur = Math.min(T.tallyDur, 0.5 * (days - 1));

	marks.forEach((m, i) => {
		m.at = T.tally + (days > 1 ? dur * (i / (days - 1)) ** 0.55 : 0);
	});
	marks.forEach((m, i) => {
		const next = marks[i + 1] ? marks[i + 1].at - m.at : 0.3;

		m.dur = Math.min(m.slash ? 0.2 : 0.26, Math.max(0.07, next * 0.9));
	});

	const last = marks[marks.length - 1];
	const lastK = (days - 1) % 5;
	let ghost: Quad | null = null;

	if (lastK < 3) {
		const x = last.cx - 1.5 * GAP + (lastK + 1) * GAP;
		const y = last.cy - Ht / 2;

		ghost = [x, y + 2, x + 1, y + Ht / 2, x - 1, y + Ht - 2];
	}

	return { marks, ghost, box, Ht, groups };
}

const strokeFor = (k: number) => SW * k ** (k < 1 ? -0.35 : -0.5);

function layoutFor(tally: ReturnType<typeof buildMarks>) {
	const { box } = tally;
	const k0 = Math.min(
		K_MAX,
		(SAFE_W - 4) / (box.x1 - box.x0 + SW),
		FIELD_MAX_H / (box.y1 - box.y0 + SW),
	);
	const sw = strokeFor(k0);
	const k = Math.min(
		K_MAX,
		(SAFE_W - 4) / (box.x1 - box.x0 + sw),
		FIELD_MAX_H / (box.y1 - box.y0 + sw),
	);
	const fh = (box.y1 - box.y0 + sw) * k;
	const g = (AGAIN_INK - LABEL_INK - COUNT_H - fh) / 3;
	const top = LABEL_INK + g;
	const digits = top + fh + g;
	const clear = [LABEL_INK + 34, digits - 22];
	const room = (clear[1] - clear[0] - 2 * 14) / (tally.Ht + 6 + sw);
	const s0 = Math.max(k, Math.min(Math.max(ZOOM, k * 1.35), room));

	return {
		k,
		sw,
		fh,
		top,
		digits,
		clear,
		s0,
		camY: (clear[0] + clear[1]) / 2,
		ox: 2 - (box.x0 - sw / 2) * k,
		oy: top - (box.y0 - sw / 2) * k,
		countTop: digits - DIGIT_INK,
		datesTop: digits + DATES_AT,
	};
}

type SumSpec = { line: string; column?: number[] };

function sumsFor(data: Year, n: number) {
	const s = data.streak;
	const out: SumSpec[] = [];

	if (s.days <= 1 && n === 1) {
		const v = data.steps.daily[s.fromIndex];
		const g = s.goal;

		if (v > g) {
			out.push({ line: `${fmt(v)} \u2212 ${fmt(g)} = ${fmt(v - g)}` });
		}

		return out;
	}

	if (s.days > 1) {
		const [d1, m1] = dayOf(data, s.fromIndex);
		const [d2, m2] = dayOf(data, s.toIndex);

		if (m1 === m2) {
			out.push({ line: `${d2} \u2212 ${d1} + 1 = ${n}` });
		} else {
			const parts = [data.daysInMonth[m1] - d1 + 1];

			for (let mm = m1 + 1; mm < m2; mm++) {
				parts.push(data.daysInMonth[mm]);
			}

			parts.push(d2);
			out.push({ line: `${parts.join(" + ")} = ${n}`, column: parts });
		}
	}

	const q = Math.floor(n / 5);
	const r = n % 5;

	if (n >= 5) {
		out.push({ line: `${q} \u00d7 5${r ? ` + ${r}` : ""} = ${n}` });
	} else if (n >= 2) {
		const ones = Array(n).fill(1);

		out.push({ line: `${ones.join(" + ")} = ${n}`, column: ones });
	}

	return out;
}

function noiseShader(
	freq: number,
	octaves: number,
	seed: number,
	units: number,
): SkShader | null {
	const surface = Skia.Surface.Make(TILE_PX, TILE_PX);

	if (!surface) {
		return null;
	}

	const canvas = surface.getCanvas();
	const paint = Skia.Paint();

	paint.setShader(
		Skia.Shader.MakeFractalNoise(freq, freq, octaves, seed, units, units),
	);
	canvas.scale(TILE_PX / units, TILE_PX / units);
	canvas.drawRect({ x: 0, y: 0, width: units, height: units }, paint);
	surface.flush();

	return surface
		.makeImageSnapshot()
		.makeShaderOptions(
			TileMode.Repeat,
			TileMode.Repeat,
			FilterMode.Linear,
			MipmapMode.None,
			Skia.Matrix().scale(units / TILE_PX, units / TILE_PX),
		);
}

const fixed = (v: number, places: number) => Number(v.toFixed(places));

function chalkTiles(r: number, q: number): SkImageFilter | null {
	const units = Math.max(8, Math.round(TILE_UNITS / r));
	const rough = noiseShader(fixed(0.8 * r, 3), 2, 7, units);
	const grit = noiseShader(fixed(1.4 * r, 3), 1, 3, units);

	if (!rough || !grit) {
		return null;
	}

	return Skia.ImageFilter.MakeBlend(
		BlendMode.SrcIn,
		Skia.ImageFilter.MakeColorFilter(
			Skia.ColorFilter.MakeMatrix(holesOf(-2.4, 1.9)),
			Skia.ImageFilter.MakeShader(grit),
		),
		Skia.ImageFilter.MakeDisplacementMap(
			ColorChannel.R,
			ColorChannel.G,
			fixed(3.2 / q, 2),
			Skia.ImageFilter.MakeShader(rough),
			null,
		),
	);
}

function roughFilter() {
	return Skia.ImageFilter.MakeBlend(
		BlendMode.SrcIn,
		Skia.ImageFilter.MakeColorFilter(
			Skia.ColorFilter.MakeMatrix(holesOf(-2.4, 1.9)),
			Skia.ImageFilter.MakeShader(
				Skia.Shader.MakeFractalNoise(1.4, 1.4, 1, 3, 0, 0),
			),
		),
		Skia.ImageFilter.MakeDisplacementMap(
			ColorChannel.R,
			ColorChannel.G,
			3.2,
			Skia.ImageFilter.MakeShader(
				Skia.Shader.MakeFractalNoise(0.8, 0.8, 2, 7, 0, 0),
			),
			null,
		),
	);
}

function quadPath(q: Quad) {
	return Skia.PathBuilder.Make()
		.moveTo(q[0], q[1])
		.quadTo(q[2], q[3], q[4], q[5])
		.detach();
}

function snapshot(
	w: number,
	h: number,
	density: number,
	draw: (canvas: SkCanvas) => void,
): SkImage | null {
	const surface = Skia.Surface.Make(
		Math.max(1, Math.ceil(w * density)),
		Math.max(1, Math.ceil(h * density)),
	);

	if (!surface) {
		return null;
	}

	const canvas = surface.getCanvas();

	canvas.scale(density, density);
	draw(canvas);
	surface.flush();

	return surface.makeImageSnapshot();
}

type Placed = {
	image: SkImage | null;
	x: number;
	y: number;
	w: number;
	h: number;
	rot: number;
	cx: number;
	cy: number;
	region: { x: number; y: number; width: number; height: number };
	at: number;
	dur: number;
	axis: number;
	from: number;
	to: number;
};

function build(ctx: BuildContext) {
	const { data, fonts, theme } = ctx;
	const density = Math.min(3, Math.max(1, ctx.density));
	const copy = copyFor(data);
	const tally = buildMarks(copy.n);
	const L = layoutFor(tally);
	const marks = tally.marks;
	const lastAt = marks[marks.length - 1].at;
	const late = Math.max(0, lastAt + 0.4 - T.unit);
	const beats = {
		unit: T.unit + late,
		dates: T.dates + late,
		again: T.again + late,
	};

	const words = copy.words.map((w, i) =>
		makeText(fonts, w, {
			face: "display",
			size: BIG_PX,
			weight: i === 2 ? 500 : 600,
			italic: i === 2,
			spacing: -0.035,
			height: 1,
			opsz: BIG_PX,
			color: theme.fg,
		}),
	);
	const ww = words.map((w) => Math.round(w.w));
	const fit = Math.min(1, (SAFE_W - 4) / Math.max(...ww));
	const space = SMALL_PX * 0.26;
	let small = SMALL_PX / BIG_PX;
	const total = ww.reduce((a, b) => a + b, 0) * small + space * 2;

	if (total > SAFE_W) {
		small *= SAFE_W / total;
	}

	const hx: number[] = [];
	let at = 0;

	for (const w of ww) {
		hx.push(at);
		at += w * small + space;
	}

	const pitch = BIG_PX * 0.9 * fit;
	const bigY = ww.map((_, i) => BIG_MID - pitch * 1.5 + i * pitch);

	const digits = Array.from({ length: 10 }, (_, d) =>
		makeText(fonts, String(d), {
			face: "display",
			size: ODO_PX,
			weight: 600,
			height: 1,
			opsz: 72,
			tabular: true,
			color: theme.fg,
		}),
	);
	const adv = digits.map((d) => Math.round(d.w));
	const nStr = String(copy.n);
	const finalW = [...nStr].map((d) => adv[Number(d)] - 0.04 * ODO_PX);
	const numW = finalW.reduce((a, b) => a + b, 0);
	const unit = makeText(fonts, copy.unit, {
		face: "text",
		size: 26,
		weight: 400,
		italic: true,
		height: 1.08,
		color: theme.fg,
	});
	const unitW = Math.round(unit.w);
	const z = Math.min(1, (SAFE_W - UNIT_GAP - unitW) / numW);
	const fsz = ODO_PX * z;
	const unitLeft = numW * z + UNIT_GAP;
	const cols = [...nStr].map((_, i) => {
		const place = nStr.length - 1 - i;
		const unitOf = 10 ** place;

		return {
			unit: unitOf,
			final: finalW[i] * z,
			max: place === 0 ? 10 : Math.floor(copy.n / unitOf),
			blank: place > 0,
		};
	});

	const goal = makeText(fonts, copy.label, {
		face: "mono",
		size: 12,
		weight: 400,
		spacing: 0.14,
		upper: true,
		height: 1.302,
		color: theme.muted,
	});
	const dates = makeText(fonts, copy.line, {
		face: "text",
		size: 21,
		weight: 400,
		height: 1.2,
		color: theme.muted,
	});
	const again = makeText(fonts, copy.again, {
		face: "display",
		size: 26,
		weight: 500,
		italic: true,
		spacing: -0.01,
		height: 1,
		color: theme.fg,
	});

	const sw = fixed(L.sw, 2);
	const swSlash = fixed((L.sw * SW_SLASH) / SW, 2);
	const r = L.k ** (L.k < 1 ? 0.35 : 0.85);
	const q = L.k ** (L.k < 1 ? 0.35 : 0.7);
	const chalk = chalkTiles(r, q);
	const chalkPaint = Skia.Paint();

	if (chalk) {
		chalkPaint.setImageFilter(chalk);
	}

	const up = stroke(theme.fg, sw);
	const sl = stroke(theme.fg, swSlash);
	const paths = marks.map((m) => quadPath(m.q));
	const contours = paths.map(
		(p) => Skia.ContourMeasureIter(p, false, 1).next() as SkContourMeasure,
	);
	const groups = Array.from({ length: tally.groups }, (_, g) => {
		const first = g * 5;
		const last = Math.min(marks.length, first + 5) - 1;
		const ub = Skia.PathBuilder.Make();
		let slash: SkPath | null = null;

		for (let i = first; i <= last; i++) {
			const m = marks[i];

			if (m.slash) {
				slash = paths[i];
			} else {
				ub.moveTo(m.q[0], m.q[1]).quadTo(
					m.q[2],
					m.q[3],
					m.q[4],
					m.q[5],
				);
			}
		}

		return {
			first,
			last,
			up: ub.detach(),
			slash,
			end: Math.max(
				...marks.slice(first, last + 1).map((m) => m.at + m.dur),
			),
		};
	});

	const reach = sw / 2 + 1.6 / q + 3;
	const tb = {
		x0: tally.box.x0 - reach,
		y0: tally.box.y0 - reach,
		x1: tally.box.x1 + reach,
		y1: tally.box.y1 + reach,
	};
	const slashes = marks.flatMap((m, i) => (m.slash ? [i] : []));
	const still = Math.max(
		T.cam + T.camDur,
		...marks.map((m) => m.at + m.dur),
		...slashes.map((i) => marks[i].at + marks[i].dur * 0.7 + 0.22),
	);

	const fieldImage = (b: Box, draw: (canvas: SkCanvas) => void) => {
		const left = Math.floor((OX + L.ox + L.k * b.x0) * density) / density;
		const top = Math.floor((OY + L.oy + L.k * b.y0) * density) / density;
		const fx0 = (left - OX - L.ox) / L.k;
		const fy0 = (top - OY - L.oy) / L.k;
		const w = (b.x1 - fx0) * L.k;
		const h = (b.y1 - fy0) * L.k;
		const image = snapshot(w, h, density, (canvas) => {
			canvas.scale(L.k, L.k);
			canvas.translate(-fx0, -fy0);
			canvas.saveLayer(chalkPaint);
			draw(canvas);
			canvas.restore();
		});

		return {
			image,
			x: left,
			y: top,
			w: image ? image.width() / density : 0,
			h: image ? image.height() / density : 0,
		};
	};

	const tallyImage = fieldImage(tb, (canvas) => {
		for (const g of groups) {
			canvas.drawPath(g.up, up);

			if (g.slash) {
				canvas.drawPath(g.slash, sl);
			}
		}
	});

	const ghostPath = tally.ghost ? quadPath(tally.ghost) : null;
	const ghostImage =
		ghostPath && tally.ghost
			? fieldImage(
					{
						x0:
							Math.min(tally.ghost[0], tally.ghost[4]) -
							reach -
							2,
						y0: tally.ghost[1] - reach,
						x1:
							Math.max(tally.ghost[0], tally.ghost[2]) +
							reach +
							2,
						y1: tally.ghost[5] + reach,
					},
					(canvas) => {
						const p = stroke(theme.fg, fixed(sw * 0.7, 3));

						p.setPathEffect(
							Skia.PathEffect.MakeDash([
								fixed(sw * 0.9, 1),
								fixed(sw * 1.4, 1),
							]),
						);
						canvas.drawPath(ghostPath, p);
					},
				)
			: null;

	const fieldMask = Skia.Paint();
	const band = {
		y0: OY + L.clear[0] - 20,
		y1: OY + L.clear[1] + 14,
	};

	fieldMask.setBlendMode(BlendMode.DstIn);
	fieldMask.setShader(
		Skia.Shader.MakeLinearGradient(
			{ x: 0, y: band.y0 },
			{ x: 0, y: band.y1 },
			[
				Skia.Color("transparent"),
				Skia.Color("black"),
				Skia.Color("black"),
				Skia.Color("transparent"),
			],
			[0, 20 / (band.y1 - band.y0), 1 - 14 / (band.y1 - band.y0), 1],
			TileMode.Clamp,
		),
	);

	const countTop = OY + L.countTop;
	const odoMask = Skia.Paint();

	odoMask.setBlendMode(BlendMode.DstIn);
	odoMask.setShader(
		Skia.Shader.MakeLinearGradient(
			{ x: 0, y: countTop },
			{ x: 0, y: countTop + fsz },
			[
				Skia.Color("transparent"),
				Skia.Color("black"),
				Skia.Color("black"),
				Skia.Color("transparent"),
			],
			[0, 0.14, 0.86, 1],
			TileMode.Clamp,
		),
	);

	const againW = again.w;
	const lineX = OX + SAFE_W - againW;
	const lineY = OY + SAFE_H - 28 + 10 - 12;
	const lineK = againW / 200;
	const underlinePath =
		Skia.Path.MakeFromSVGString(UNDERLINE) ?? Skia.Path.Make();
	const underlineMeasure = Skia.ContourMeasureIter(
		underlinePath,
		false,
		1,
	).next();
	const lineReveal: number[] = [];

	for (let i = 0; i <= 64; i++) {
		const len = underlineMeasure?.length() ?? 0;
		const [pos] = underlineMeasure
			? underlineMeasure.getPosTan((len * i) / 64)
			: [{ x: 0, y: 0 }];

		lineReveal.push(lineX + pos.x * lineK);
	}

	const roughPaint = Skia.Paint();

	roughPaint.setImageFilter(roughFilter());

	const underline = {
		x: lineX - 6,
		y: lineY - 4,
		w: againW + 12,
		h: 20,
	};
	const underlineImage = snapshot(underline.w, underline.h, density, (c) => {
		c.translate(-underline.x, -underline.y);
		c.translate(lineX, lineY);
		c.scale(lineK, 1);
		c.saveLayer(roughPaint);
		c.drawPath(underlinePath, stroke(theme.fg, 3));
		c.restore();
	});

	const headW = ww.reduce((a, b) => a + b, 0) * small + space * 2;
	const fieldW =
		(tally.box.x1 - tally.box.x0 + L.sw) * L.k +
		(tally.ghost ? GAP * L.k * 1.6 : 0);
	const rect = (x0: number, y0: number, x1: number, y1: number): Box => ({
		x0: x0 + OX,
		y0: y0 + OY,
		x1: x1 + OX,
		y1: y1 + OY,
	});
	const R = {
		head: rect(0, HEAD_Y, headW, HEAD_Y + BIG_PX * small * 1.12),
		goal: rect(2, 64, 2 + Math.round(goal.w), 64 + Math.round(goal.h)),
		field: rect(2, L.top, 2 + fieldW, L.top + L.fh),
		count: rect(
			0,
			L.digits,
			unitLeft + unitW,
			L.digits + ODO_PX * z * 0.72,
		),
		dates: rect(
			2,
			L.datesTop,
			2 + Math.round(dates.w),
			L.datesTop + Math.round(dates.h),
		),
		again: rect(
			SAFE_W - Math.round(againW),
			SAFE_H - 28 - Math.round(again.h),
			SAFE_W,
			SAFE_H - 28 + 10,
		),
	};

	const hw = L.sw / 2 + 3;
	const gx = tally.ghost ? GAP * 1.6 : 0;
	const endHoles: Box[] = [
		...ww.map((w, i) => ({
			x0: hx[i],
			y0: HEAD_Y,
			x1: hx[i] + w * small + BIG_PX * small * 0.05,
			y1: HEAD_Y + BIG_PX * small * 1.12,
		})),
		{
			x0: Math.max(-24, L.ox + L.k * (tally.box.x0 - hw)),
			x1: Math.min(SAFE_W + 24, L.ox + L.k * (tally.box.x1 + hw + gx)),
			y0: Math.max(L.clear[0] - 20, L.oy + L.k * (tally.box.y0 - hw)),
			y1: Math.min(L.clear[1] + 14, L.oy + L.k * (tally.box.y1 + hw)),
		},
	].map((b) => rect(b.x0, b.y0, b.x1, b.y1));
	const low = (b: Box) => ({ ...b, y1: b.y1 + 14 });
	const holes = [
		R.head,
		R.goal,
		R.field,
		low(R.count),
		low(R.dates),
		low(R.again),
		SHARE_BOX,
		...endHoles,
	];

	const sums = sumsFor(data, copy.n);
	const measured = new Map<string, Text>();
	const hand = (line: string, f: number) => {
		const key = `${f}|${line}`;
		let t = measured.get(key);

		if (!t) {
			t = makeText(fonts, line, {
				face: "hand",
				size: f,
				weight: 500,
				color: theme.fg,
			});
			measured.set(key, t);
		}

		return t;
	};
	const zones = [
		{
			x0: R.count.x1 + BG.gap,
			y0: R.count.y0,
			x1: OX + SAFE_W,
			y1: R.count.y1,
		},
		{
			x0: R.field.x1 + BG.gap,
			y0: R.field.y0,
			x1: OX + SAFE_W,
			y1: R.field.y1,
		},
		{
			x0: R.dates.x1 + BG.gap,
			y0: R.dates.y0 - 4,
			x1: OX + SAFE_W,
			y1: R.dates.y1 + 4,
		},
		{
			x0: OX,
			y0: R.again.y0 - 4,
			x1: R.again.x0 - BG.gap,
			y1: R.again.y1,
		},
		{
			x0: Math.max(R.head.x1, R.goal.x1) + BG.gap,
			y0: R.head.y0,
			x1: OX + SAFE_W,
			y1: R.goal.y1,
		},
	]
		.filter((zn) => zn.x1 - zn.x0 >= 40 && zn.y1 - zn.y0 >= 22)
		.map((zn) => ({ ...zn, used: false }));

	type Choice = {
		z: (typeof zones)[number];
		f: number;
		lines: string[];
		w: number;
		h: number;
		column: boolean;
	};
	const chosen: Choice[] = [];

	for (const sum of sums) {
		let best: Choice | null = null;

		for (const zn of zones) {
			if (zn.used) {
				continue;
			}

			const zw = zn.x1 - zn.x0;
			const zh = zn.y1 - zn.y0;

			for (const f of [27, 24, 21]) {
				const w = hand(sum.line, f).w;

				if (w <= zw && f * 1.2 <= zh && (!best || f > best.f)) {
					best = {
						z: zn,
						f,
						lines: [sum.line],
						w,
						h: f * 1.2,
						column: false,
					};
				}

				if (sum.column && sum.column.length <= 4) {
					const col = sum.column;
					const lines = col
						.map((v, i) =>
							i === col.length - 1 ? `+ ${v}` : `${v}`,
						)
						.concat(String(copy.n));
					const cw = Math.max(...lines.map((t) => hand(t, f).w));
					const ch = lines.length * f * 0.95 + 8;

					if (cw <= zw && ch <= zh && (!best || f > best.f + 3)) {
						best = { z: zn, f, lines, w: cw, h: ch, column: true };
					}
				}
			}
		}

		if (!best) {
			continue;
		}

		best.z.used = true;
		chosen.push(best);
	}

	const rand = seeded(9);
	const grit = Skia.Paint();

	grit.setImageFilter(
		Skia.ImageFilter.MakeBlend(
			BlendMode.SrcIn,
			Skia.ImageFilter.MakeColorFilter(
				Skia.ColorFilter.MakeMatrix(holesOf(-2.2, 1.8)),
				Skia.ImageFilter.MakeShader(
					Skia.Shader.MakeFractalNoise(1.1, 1.1, 1, 5, 0, 0),
				),
			),
			null,
		),
	);

	const rule = stroke(theme.fg, 1.4);
	const wipeOut = fill("#000000");

	wipeOut.setBlendMode(BlendMode.DstOut);

	const keep = eraser(BG.blur);
	const placed: Placed[] = chosen.map((p, i) => {
		const { z: zn, f, lines, w, h } = p;
		const x = zn.x0 + (zn.x1 - zn.x0 - w) / 2;
		const y = zn.y0 + (zn.y1 - zn.y0 - h) / 2;
		const rot = (rand() - 0.6) * 7;
		const lh = f * 0.95;
		const swipes = [0, 1].map(() => {
			const sx = x + rand() * w;
			const sw = 4 + rand() * 4;
			const lean = h * 0.6;

			return Skia.PathBuilder.Make()
				.moveTo(sx, y - 4)
				.lineTo(sx + sw, y - 4)
				.lineTo(sx + sw - lean, y + h + 4)
				.lineTo(sx - lean, y + h + 4)
				.close()
				.detach();
		});
		const toLeft = rand() < 0.5;
		const start = BG.sums + i * BG.step;
		const dur = p.column ? 0.8 : Math.min(1, 0.35 + w / 220);
		const region = { x: x - 20, y: y - 20, width: w + 40, height: h + 40 };
		const cx = x + w / 2;
		const cy = y + h / 2;
		const a = (rot * Math.PI) / 180;
		const corners = [
			[region.x, region.y],
			[region.x + region.width, region.y],
			[region.x, region.y + region.height],
			[region.x + region.width, region.y + region.height],
		].map(([px, py]) => [
			cx + (px - cx) * Math.cos(a) - (py - cy) * Math.sin(a),
			cy + (px - cx) * Math.sin(a) + (py - cy) * Math.cos(a),
		]);
		const bx = Math.floor(Math.min(...corners.map((c) => c[0])) - 2);
		const by = Math.floor(Math.min(...corners.map((c) => c[1])) - 2);
		const bw = Math.ceil(Math.max(...corners.map((c) => c[0])) + 2) - bx;
		const bh = Math.ceil(Math.max(...corners.map((c) => c[1])) + 2) - by;
		const wipe = Skia.Paint();

		wipe.setBlendMode(BlendMode.DstIn);
		wipe.setShader(
			Skia.Shader.MakeLinearGradient(
				{ x: toLeft ? region.x + region.width : region.x, y: 0 },
				{ x: toLeft ? region.x : region.x + region.width, y: 0 },
				[
					Skia.Color("rgba(0,0,0,1)"),
					Skia.Color(`rgba(0,0,0,${85 / 255})`),
				],
				[0, 1],
				TileMode.Clamp,
			),
		);

		const image = snapshot(bw, bh, density, (c) => {
			c.translate(-bx, -by);
			c.saveLayer(grit);
			c.save();
			c.rotate(rot, cx, cy);
			c.saveLayer();

			if (p.column) {
				const xr = x + w;

				lines.forEach((line, j) => {
					const t = hand(line, f);
					const base = t.p.getLineMetrics()[0]?.baseline ?? f;
					const y0 =
						y + f * 0.8 + j * lh + (j === lines.length - 1 ? 8 : 0);

					t.p.paint(c, xr - t.w, y0 - base);
				});

				const ry = y + f * 0.8 + (lines.length - 2) * lh + 9;

				c.drawLine(x - 2, ry, xr + 3, ry, rule);
			} else {
				const t = hand(lines[0], f);
				const base = t.p.getLineMetrics()[0]?.baseline ?? f;

				t.p.paint(c, x, y + f * 0.85 - base);
			}

			c.drawRect(region, wipe);

			for (const swipe of swipes) {
				c.drawPath(swipe, wipeOut);
			}

			c.restore();
			c.restore();
			c.restore();

			for (const b of holes) {
				c.drawRRect(
					{
						rect: {
							x: b.x0 - BG.pad,
							y: b.y0 - BG.pad,
							width: b.x1 - b.x0 + 2 * BG.pad,
							height: b.y1 - b.y0 + 2 * BG.pad,
						},
						rx: 10,
						ry: 10,
					},
					keep,
				);
			}
		});

		return {
			image,
			x: bx,
			y: by,
			w: image ? image.width() / density : bw,
			h: image ? image.height() / density : bh,
			rot,
			cx,
			cy,
			region,
			at: start,
			dur,
			axis: p.column ? 1 : 0,
			from: p.column ? y - 6 : x - 4,
			to: p.column ? y + h + 20 : x + w + 20,
		};
	});

	const art = Skia.Paint();

	art.setAlphaf(BG.alpha);

	return {
		words,
		ww,
		hx,
		bigY,
		fit,
		small,
		goal,
		dates,
		again,
		unit,
		unitX: OX + unitLeft,
		unitY: countTop + fsz - 24 - unit.h,
		datesTop: OY + L.datesTop,
		digits,
		z,
		fsz,
		roll: Math.max(...adv) * z,
		cols,
		countTop,
		odoMask,
		beats,
		at: marks.map((m) => m.at),
		dur: marks.map((m) => m.dur),
		isSlash: marks.map((m) => m.slash),
		slashes,
		lastAt,
		paths,
		contours,
		lens: contours.map((c) => (c ? c.length() : 0)),
		groups,
		up,
		sl,
		chalkPaint,
		tb,
		still,
		tallyImage,
		ghostImage,
		ghostAt: beats.again + 0.3,
		fieldMask,
		band,
		k: L.k,
		s0: L.s0,
		ox: L.ox,
		oy: L.oy,
		f1x: (tally.box.x0 + tally.box.x1) / 2,
		f1y: (tally.box.y0 + tally.box.y1) / 2,
		m0x: marks[0].cx,
		m0y: marks[0].cy,
		camY0: L.camY,
		clear0: L.clear[0],
		clear1: L.clear[1],
		box: tally.box,
		hw,
		gx,
		underlineImage,
		underline: {
			...underline,
			w: underlineImage ? underlineImage.width() / density : underline.w,
			h: underlineImage ? underlineImage.height() / density : underline.h,
		},
		lineReveal,
		lineCap: 1.5 * lineK,
		sums: placed,
		penEnd: Math.max(0, ...placed.map((p) => p.at + p.dur)),
		art,
		keep,
	};
}

type Scene = ReturnType<typeof build>;

type Pose = { x: number; y: number; k: number; op: number; blur: number };

function wordPose(t: number, s: Scene, i: number): Pose {
	"worklet";

	const a = phase(t, T.words[i], 0.55);
	const stamp = lerp(1.5, 1, outExpo(a));
	const r = phase(t, T.shrink + i * 0.09, 0.85);
	const qx = inOutCubic(clamp(r * 1.3));
	const qy = inOutCubic(clamp(r * 1.15 - 0.15));
	const sc = lerp(s.fit, s.small, inOutCubic(r));

	return {
		x: lerp(0, s.hx[i], qx) + (s.ww[i] * sc * (1 - stamp)) / 2,
		y: lerp(s.bigY[i], HEAD_Y, qy) + (BIG_PX * sc * (1 - stamp)) / 2,
		k: sc * stamp,
		op: clamp(a * 4),
		blur: a < 1 ? (1 - outCubic(a)) * 8 * sc * stamp : 0,
	};
}

type Cam = { sc: number; x: number; y: number };

function camAt(t: number, s: Scene): Cam {
	"worklet";

	const c = inOutCubic(phase(t, T.cam, T.camDur));
	const sc = s.s0 ** (1 - c) * s.k ** c;
	const fx = lerp(s.m0x, s.f1x, c);
	const fy = lerp(s.m0y, s.f1y, c);
	const px = lerp(SAFE_W / 2, s.ox + s.k * s.f1x, c);
	const py = lerp(s.camY0, s.oy + s.k * s.f1y, c);
	let kick = 0;

	for (let n = 0; n < s.slashes.length; n++) {
		const i = s.slashes[n];
		const p = phase(t, s.at[i] + s.dur[i] * 0.7, 0.22);

		if (p > 0 && p < 1) {
			kick = Math.max(kick, Math.sin(p * Math.PI));
		}
	}

	return { sc, x: px - sc * fx, y: py - sc * fy + kick * 2.5 * sc };
}

function countAt(t: number, s: Scene) {
	"worklet";

	let n = 0;

	while (n < s.at.length && s.at[n] <= t) {
		n++;
	}

	if (n === 0) {
		return 0;
	}

	const roll = Math.min(0.16, s.dur[n - 1]);

	return n - 1 + outCubic(phase(t, s.at[n - 1], roll));
}

function rise(t: number, start: number) {
	"worklet";

	return outCubic(phase(t, start, 0.8));
}

function drawBackground(
	canvas: SkCanvas,
	t: number,
	s: Scene,
	poses: Pose[],
	cam: Cam,
) {
	"worklet";

	const sums = s.sums;

	if (!sums.length) {
		return;
	}

	const holes: { x: number; y: number; w: number; h: number; o: number }[] =
		[];

	if (t < s.still) {
		for (let i = 0; i < poses.length; i++) {
			const p = poses[i];

			if (p.op <= 0.001) {
				continue;
			}

			const F = BIG_PX * p.k;

			holes.push({
				x: OX + p.x - BG.pad,
				y: OY + p.y - BG.pad,
				w: s.ww[i] * p.k + F * 0.05 + 2 * BG.pad,
				h: F * 1.12 + 2 * BG.pad,
				o: p.op,
			});
		}

		const fo = phase(t, T.tally - 0.35, 0.3);

		if (fo > 0.001) {
			const x0 = Math.max(-24, cam.x + cam.sc * (s.box.x0 - s.hw));
			const x1 = Math.min(
				SAFE_W + 24,
				cam.x + cam.sc * (s.box.x1 + s.hw + s.gx),
			);
			const y0 = Math.max(
				s.clear0 - 20,
				cam.y + cam.sc * (s.box.y0 - s.hw),
			);
			const y1 = Math.min(
				s.clear1 + 14,
				cam.y + cam.sc * (s.box.y1 + s.hw),
			);

			if (x1 > x0 && y1 > y0) {
				holes.push({
					x: OX + x0 - BG.pad,
					y: OY + y0 - BG.pad,
					w: x1 - x0 + 2 * BG.pad,
					h: y1 - y0 + 2 * BG.pad,
					o: fo,
				});
			}
		}
	}

	let live = false;

	for (let h = 0; h < holes.length && !live; h++) {
		const b = holes[h];

		for (let i = 0; i < sums.length; i++) {
			const m = sums[i];
			const reach = 3 * BG.blur;

			if (
				b.x - reach < m.x + m.w &&
				b.x + b.w + reach > m.x &&
				b.y - reach < m.y + m.h &&
				b.y + b.h + reach > m.y
			) {
				live = true;
				break;
			}
		}
	}

	if (live) {
		canvas.saveLayer(undefined, {
			x: 0,
			y: 0,
			width: page.w,
			height: page.h,
		});
	}

	for (let i = 0; i < sums.length; i++) {
		const m = sums[i];
		const p = phase(t, m.at, m.dur);

		if (p <= 0 || !m.image) {
			continue;
		}

		const dst = { x: m.x, y: m.y, width: m.w, height: m.h };
		const src = {
			x: 0,
			y: 0,
			width: m.image.width(),
			height: m.image.height(),
		};

		if (p >= 1) {
			canvas.drawImageRectOptions(
				m.image,
				src,
				dst,
				FilterMode.Linear,
				MipmapMode.None,
				s.art,
			);
			continue;
		}

		const pen = lerp(m.from, m.to, p);
		const r = m.region;

		canvas.save();
		canvas.rotate(m.rot, m.cx, m.cy);
		canvas.clipRect(
			m.axis === 0
				? {
						x: r.x,
						y: r.y,
						width: Math.max(0, pen - r.x),
						height: r.height,
					}
				: {
						x: r.x,
						y: r.y,
						width: r.width,
						height: Math.max(0, pen - r.y),
					},
			ClipOp.Intersect,
			true,
		);
		canvas.rotate(-m.rot, m.cx, m.cy);
		canvas.drawImageRectOptions(
			m.image,
			src,
			dst,
			FilterMode.Linear,
			MipmapMode.None,
			s.art,
		);
		canvas.restore();
	}

	if (!live) {
		return;
	}

	for (let h = 0; h < holes.length; h++) {
		const b = holes[h];

		s.keep.setAlphaf(b.o);
		canvas.drawRRect(
			{
				rect: { x: b.x, y: b.y, width: b.w, height: b.h },
				rx: 10,
				ry: 10,
			},
			s.keep,
		);
	}

	s.keep.setAlphaf(1);
	canvas.restore();
}

function drawWords(canvas: SkCanvas, s: Scene, poses: Pose[]) {
	"worklet";

	for (let i = 0; i < poses.length; i++) {
		const p = poses[i];

		if (p.op <= 0.001) {
			continue;
		}

		const word = s.words[i];
		const x = OX + p.x;
		const y = OY + p.y;
		const plain = p.op >= 0.999 && p.blur <= 0.01;

		if (!plain) {
			const paint = Skia.Paint();
			const F = BIG_PX * p.k;
			const m = 3 * p.blur + 4;

			paint.setAlphaf(p.op);

			if (p.blur > 0.05) {
				paint.setImageFilter(
					Skia.ImageFilter.MakeBlur(
						p.blur,
						p.blur,
						TileMode.Decal,
						null,
					),
				);
			}

			canvas.saveLayer(paint, {
				x: x - 0.15 * F - m,
				y: y - 0.3 * F - m,
				width: s.ww[i] * p.k + 0.4 * F + 2 * m,
				height: 1.6 * F + 2 * m,
			});
		}

		canvas.save();
		canvas.translate(x, y);
		canvas.scale(p.k, p.k);
		word.p.paint(canvas, 0, 0);
		canvas.restore();

		if (!plain) {
			canvas.restore();
		}
	}
}

function drawMarks(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	for (let g = 0; g < s.groups.length; g++) {
		const group = s.groups[g];

		if (t < s.at[group.first]) {
			break;
		}

		if (t >= group.end) {
			canvas.drawPath(group.up, s.up);

			if (group.slash) {
				canvas.drawPath(group.slash, s.sl);
			}

			continue;
		}

		for (let i = group.first; i <= group.last; i++) {
			if (t < s.at[i]) {
				break;
			}

			const paint = s.isSlash[i] ? s.sl : s.up;
			const e = outCubic(phase(t, s.at[i], s.dur[i]));

			if (e >= 1) {
				canvas.drawPath(s.paths[i], paint);
				continue;
			}

			const c = s.contours[i];

			if (c && e > 0) {
				canvas.drawPath(c.getSegment(0, e * s.lens[i], true), paint);
			}
		}
	}
}

function drawField(canvas: SkCanvas, t: number, s: Scene, cam: Cam) {
	"worklet";

	if (t < s.at[0]) {
		return;
	}

	if (t >= s.still) {
		const ti = s.tallyImage;

		if (ti.image) {
			canvas.drawImageRectOptions(
				ti.image,
				{
					x: 0,
					y: 0,
					width: ti.image.width(),
					height: ti.image.height(),
				},
				{ x: ti.x, y: ti.y, width: ti.w, height: ti.h },
				FilterMode.Linear,
				MipmapMode.None,
				null,
			);
		}

		const gi = s.ghostImage;
		const ga = phase(t, s.ghostAt, 0.8) * 0.4;

		if (gi?.image && ga > 0.001) {
			const paint = Skia.Paint();

			paint.setAlphaf(ga);
			canvas.drawImageRectOptions(
				gi.image,
				{
					x: 0,
					y: 0,
					width: gi.image.width(),
					height: gi.image.height(),
				},
				{ x: gi.x, y: gi.y, width: gi.w, height: gi.h },
				FilterMode.Linear,
				MipmapMode.None,
				paint,
			);
		}

		return;
	}

	const band = {
		x: 0,
		y: s.band.y0,
		width: page.w,
		height: s.band.y1 - s.band.y0,
	};
	const top = cam.y + cam.sc * s.tb.y0;
	const bottom = cam.y + cam.sc * s.tb.y1;
	const masked = top < s.clear0 || bottom > s.clear1;
	const fx0 = Math.max(s.tb.x0, (-OX - cam.x) / cam.sc);
	const fx1 = Math.min(s.tb.x1, (page.w - OX - cam.x) / cam.sc);
	const fy0 = Math.max(s.tb.y0, (s.clear0 - 20 - cam.y) / cam.sc);
	const fy1 = Math.min(s.tb.y1, (s.clear1 + 14 - cam.y) / cam.sc);

	if (fx1 <= fx0 || fy1 <= fy0) {
		return;
	}

	canvas.save();
	canvas.clipRect(band, ClipOp.Intersect, true);

	if (masked) {
		canvas.saveLayer(undefined, band);
	}

	canvas.save();
	canvas.translate(OX + cam.x, OY + cam.y);
	canvas.scale(cam.sc, cam.sc);
	canvas.saveLayer(s.chalkPaint, {
		x: fx0,
		y: fy0,
		width: fx1 - fx0,
		height: fy1 - fy0,
	});
	drawMarks(canvas, t, s);
	canvas.restore();
	canvas.restore();

	if (masked) {
		canvas.drawRect(band, s.fieldMask);
		canvas.restore();
	}

	canvas.restore();
}

function drawCount(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	const op = phase(t, T.tally, 0.25);

	if (op <= 0.001) {
		return;
	}

	const v = countAt(t, s);
	const settle = inOutCubic(phase(t, s.lastAt + 0.05, 0.35));
	const bump = phase(t, s.lastAt + 0.05, 0.5);
	const sc = 1 + Math.sin(bump * Math.PI) * 0.05;
	const widths: number[] = [];
	const spots: number[] = [];
	let W = 0;

	for (let i = 0; i < s.cols.length; i++) {
		const col = s.cols[i];
		const unit = col.unit;
		const pos =
			unit === 1
				? v % 10
				: Math.floor(v / unit) + Math.max(0, (v % unit) - (unit - 1));
		const rollW = unit > 1 ? s.roll * clamp(pos) : s.roll;
		const w = lerp(rollW, col.final, settle);

		widths.push(w);
		spots.push(pos);
		W += w;
	}

	const top = s.countTop;
	const fsz = s.fsz;
	const moving = op < 0.999 || t < s.lastAt + 0.55;
	const ox = OX + 0.2 * W;
	const oy = top + 0.8 * fsz;
	const bounds = { x: OX - 4, y: top, width: W + 8, height: fsz };

	canvas.save();
	canvas.translate(ox, oy);
	canvas.scale(sc, sc);
	canvas.translate(-ox, -oy);

	if (moving) {
		const paint = Skia.Paint();

		paint.setAlphaf(op);
		canvas.saveLayer(paint, bounds);
	}

	let x = OX;

	for (let i = 0; i < s.cols.length; i++) {
		const col = s.cols[i];
		const w = widths[i];

		if (w > 0.01) {
			const pos = spots[i];
			const base = Math.floor(pos);

			canvas.save();
			canvas.clipRect(
				{ x, y: top, width: w, height: fsz },
				ClipOp.Intersect,
				true,
			);

			for (let r = 0; r < 2; r++) {
				const idx = base + r;

				if (idx > col.max || (col.blank && idx === 0)) {
					continue;
				}

				const g = s.digits[idx % 10];
				const advance = g.w * s.z;
				const gx = w >= advance ? x + (w - advance) / 2 : x;

				canvas.save();
				canvas.translate(gx, top + (idx - pos) * fsz);
				canvas.scale(s.z, s.z);
				g.p.paint(canvas, 0, 0);
				canvas.restore();
			}

			canvas.restore();
		}

		x += w;
	}

	if (moving) {
		canvas.drawRect(bounds, s.odoMask);
		canvas.restore();
	}

	canvas.restore();
}

function drawText(
	canvas: SkCanvas,
	text: Text,
	x: number,
	y: number,
	alpha: number,
) {
	"worklet";

	faded(canvas, alpha, () => {
		text.p.paint(canvas, x, y);
	});
}

function drawPoster(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	const g = rise(t, T.goal);

	drawText(canvas, s.goal, OX + 2, OY + 64 + (1 - g) * 8, g);

	const u = rise(t, s.beats.unit);

	drawText(canvas, s.unit, s.unitX, s.unitY + (1 - u) * 14, u);

	const d = rise(t, s.beats.dates);

	drawText(canvas, s.dates, OX + 2, s.datesTop + (1 - d) * 14, d);

	const a = rise(t, s.beats.again);

	if (a <= 0.001) {
		return;
	}

	const dy = (1 - a) * 14;

	drawText(
		canvas,
		s.again,
		OX + SAFE_W - s.again.w,
		OY + SAFE_H - 28 - s.again.h + dy,
		a,
	);

	const e = outCubic(phase(t, s.beats.again + 0.45, 0.5));
	const img = s.underlineImage;

	if (e <= 0 || !img) {
		return;
	}

	const f = e * 64;
	const i = Math.min(63, Math.floor(f));
	const edge = lerp(s.lineReveal[i], s.lineReveal[i + 1], f - i) + s.lineCap;
	const u0 = s.underline;
	const paint = Skia.Paint();

	paint.setAlphaf(a);
	canvas.save();

	if (e < 1) {
		canvas.clipRect(
			{ x: u0.x, y: u0.y + dy, width: edge - u0.x, height: u0.h },
			ClipOp.Intersect,
			true,
		);
	}

	canvas.drawImageRectOptions(
		img,
		{ x: 0, y: 0, width: img.width(), height: img.height() },
		{ x: u0.x, y: u0.y + dy, width: u0.w, height: u0.h },
		FilterMode.Linear,
		MipmapMode.None,
		paint,
	);
	canvas.restore();
}

export const streak = defineSlide<Scene>({
	id: "streak",
	name: "Streak",
	ink: ink.black,
	theme: "inverted",
	dur: 10,
	skip(data) {
		const daily = data.steps?.daily ?? [];

		if (!daily.some((v) => v > 0)) {
			return "No step data this year.";
		}

		const s = data.streak;

		if (!(s?.days >= 1) || s.goalDays === 0) {
			return `No day reached ${fmt(s?.goal || 8000)} steps this year.`;
		}

		return false;
	},
	build,
	taps: (s) => [
		...T.words.map((at) => ({ at: at + 0.12, strong: true })),
		{ at: s.at[s.at.length - 1] ?? T.tally },
	],
	draw(canvas, t, s) {
		"worklet";

		const poses = [wordPose(t, s, 0), wordPose(t, s, 1), wordPose(t, s, 2)];
		const cam = camAt(t, s);

		drawBackground(canvas, t, s, poses, cam);
		drawWords(canvas, s, poses);
		drawField(canvas, t, s, cam);
		drawCount(canvas, t, s);
		drawPoster(canvas, t, s);
	},
});
