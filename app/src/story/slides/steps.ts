import {
	BlendMode,
	ClipOp,
	PaintStyle,
	type SkCanvas,
	Skia,
	type SkPath,
	StrokeCap,
	TileMode,
} from "@shopify/react-native-skia";
import { ink } from "@/theme/ink";
import {
	bezier,
	clamp,
	cssEase,
	fmt,
	inOutCubic,
	lerp,
	outCubic,
	outQuart,
	phase,
	settle,
	spring,
} from "../motion";
import { eraser, faded, fill, stroke } from "../paint";
import { drawReveal, makeReveal } from "../reveal";
import { type BuildContext, defineSlide, page, safe, type Tap } from "../slide";
import { sinceOf } from "../span";
import { makeText } from "../text";
import {
	drawLine,
	drawNumber,
	land,
	makeDigits,
	makeLine,
	numberWidth,
} from "../words";
import type { Year } from "../year";

const PX = safe.x;
const PY = safe.top;
const SAFE_W = safe.w;
const STUDY_MEAN = 4961;
const RANK_DAYS = 14;
const FINE = [
	[0.01, 23040],
	[0.05, 19930],
	[0.1, 18570],
];

const CAM = { y: [290, 42], size: [120, 68], unit: [30, 24] };
const CELL = 1.15;
const COL = 0.6;
const COMMA = 0.24;
const BASE = CAM.size[0];

const T = {
	kicker: 0.4,
	lead: 0.55,
	rollIn: 0.75,
	steps: 1.5,
	best: 2.7,
	bestRoll: 2.85,
	bestCam: 0.9,
	cam: 4.7,
	camDur: 1.15,
	roll: 4.8,
	year: 6.4,
	bestCap: 6.65,
	from: 6.8,
	walk: 7.1,
	walkDur: 1.7,
	to: 8.8,
	out: 10.6,
	curve: 11.1,
	ride: 11.7,
	payoff: 12.55,
};
const DUR = 16;

const DIST = { w: 342, top: 70, base: 202, xmax: 8, n: 90 };
const MARK_GAP = 12;
const MARK_W = 104;
const MARK_BOX = 170;
const PAY_GAP = 8;

const ROUTE = "M12 300 C 120 296, 226 326, 214 398 S 236 522, 326 538";
const STRIDE = 24;
const FOOT = 1.9;
const GAIT = 7.5;
const PIN_GAP = 14;
const REST = 0.7;
const PRINT =
	"M-2 -6.4c2.6 0 3.2 2.6 3.2 4.6S.3 1.6-1.4 1.6-3.3-.4-3.3-2.4-2.3-6.4-2-6.4Z" +
	"M-1 3.2c1.5 0 2.3.8 2.3 2.2S.4 7.6-1 7.6-3 6.6-3 5.4-2.4 3.2-1 3.2Z";

const KO_PAD = 12;
const BG_ZOOM = 1.12;

const pdf = (x: number) => (x * x * Math.exp(-x)) / 2;
const curveX = Array.from(
	{ length: DIST.n + 1 },
	(_, i) => (i / DIST.n) * DIST.xmax,
);
const peak = Math.max(...curveX.map(pdf));
const px = (x: number) => (x / DIST.xmax) * DIST.w;
const py = (f: number) => DIST.base - (f / peak) * (DIST.base - DIST.top);

function quantile(q: number) {
	const area = [0];

	for (let i = 1; i < curveX.length; i++) {
		area[i] = area[i - 1] + (pdf(curveX[i]) + pdf(curveX[i - 1])) / 2;
	}

	const goal = q * area[area.length - 1];
	const i = area.findIndex((a) => a >= goal);
	const k = (goal - area[i - 1]) / (area[i] - area[i - 1]);

	return lerp(curveX[i - 1], curveX[i], k);
}

function shareAbove(avg: number) {
	const x = (avg * 3) / STUDY_MEAN;

	return Math.exp(-x) * (1 + x + (x * x) / 2);
}

function rankOf(s: Year["steps"]) {
	const pct = s.topPercent > 0 ? s.topPercent : 100 * shareAbove(s.dailyAvg);
	let tier = Math.max(1, Math.ceil(pct - 1e-9));

	if (tier === 1) {
		const fine = FINE.find(
			([p, need]) => s.dailyAvg >= need && (pct <= p || pct >= 1),
		);

		tier = fine ? fine[0] : 1;
	}

	const days = s.daily ? s.daily.filter((v) => v > 0).length : RANK_DAYS;

	return {
		tier,
		ranked: s.dailyAvg >= STUDY_MEAN && tier < 50 && days >= RANK_DAYS,
	};
}

type Column = {
	stage: number;
	rollIn: number;
	rollInDur: number;
	best: [number, number];
	bestEnd: number;
	roll: [number, number];
	end: number;
};

function plan(total: number, first: number, best: number): Column[] {
	const digits = String(total);
	const n = digits.length;
	const pad = (v: number) => String(v).padStart(n, " ");
	const f = pad(first);
	const b = pad(best);
	let k = 0;

	return [...digits].map((d, j) => {
		const stage = f[j] !== " " ? 0 : b[j] !== " " ? 1 : 2;
		const day1 = stage === 0 ? Number(f[j]) + 10 : 0;
		const atBest =
			best === first || stage === 2
				? day1
				: day1 -
					(day1 % 10) +
					10 * (1 + Math.floor((j * 2) / n)) +
					Number(b[j]);

		return {
			stage,
			rollIn: day1,
			rollInDur: stage === 0 ? 0.45 + 0.12 * k++ : 0,
			best: [day1, atBest],
			bestEnd: T.bestRoll + 0.75 + j * 0.09,
			roll: [
				atBest,
				atBest -
					(atBest % 10) +
					10 * (1 + Math.floor((j * 3) / n)) +
					Number(d),
			],
			end: T.roll + 0.85 + j * 0.13,
		};
	});
}

function rollPos(a: number, b: number, p: number) {
	"worklet";

	const clunk = 0.22 * Math.sin(Math.PI * clamp((p - 0.8) / 0.2));

	return a + (b - a) * outQuart(p) + (p > 0 && p < 1 ? clunk : 0);
}

type Print = { x: number; y: number; r: number; flip: number; at: number };

function footprints() {
	const route = Skia.Path.MakeFromSVGString(ROUTE) ?? Skia.Path.Make();
	const contour = Skia.ContourMeasureIter(route, false, 1).next();

	if (!contour) {
		return {
			route,
			prints: [] as Print[],
			from: { x: 0, y: 0 },
			to: { x: 0, y: 0 },
		};
	}

	const len = contour.length();
	const n = Math.floor((len - 2 * PIN_GAP) / STRIDE) + 1;
	const pad = (len - (n - 1) * STRIDE) / 2;
	const prints = Array.from({ length: n }, (_, i) => {
		const d = pad + i * STRIDE;
		const [p, tan] = contour.getPosTan(d);
		const a = Math.atan2(tan.y, tan.x);
		const side = i % 2 ? 1 : -1;

		return {
			x: p.x - Math.sin(a) * side * GAIT,
			y: p.y + Math.cos(a) * side * GAIT,
			r: (a * 180) / Math.PI + 90 + side * 7,
			flip: side,
			at: d / len,
		};
	});

	return {
		route,
		prints,
		from: contour.getPosTan(0)[0],
		to: contour.getPosTan(len)[0],
	};
}

const gauss = (x: number, y: number, cx: number, cy: number, s: number) =>
	Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * s * s));

type Pt = [number, number];

function chaikin(pts: Pt[], closed: boolean) {
	const out: Pt[] = closed ? [] : [pts[0]];

	for (let i = 0; i < pts.length - 1; i++) {
		const [ax, ay] = pts[i];
		const [bx, by] = pts[i + 1];

		out.push(
			[ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25],
			[ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75],
		);
	}

	out.push(closed ? out[0] : pts[pts.length - 1]);

	return out;
}

function isolines(
	level: number,
	G: number[][],
	step: number,
	x0: number,
	y0: number,
) {
	const pt = new Map<string, Pt>();
	const adj = new Map<string, string[]>();
	const at = (
		key: string,
		xa: number,
		ya: number,
		va: number,
		xb: number,
		yb: number,
		vb: number,
	) => {
		if (!pt.has(key)) {
			const k = (level - va) / (vb - va);

			pt.set(key, [xa + (xb - xa) * k, ya + (yb - ya) * k]);
		}

		return key;
	};
	const link = (a: string, b: string) => {
		const la = adj.get(a) ?? [];
		const lb = adj.get(b) ?? [];

		la.push(b);
		lb.push(a);
		adj.set(a, la);
		adj.set(b, lb);
	};

	for (let j = 0; j < G.length - 1; j++) {
		for (let i = 0; i < G[0].length - 1; i++) {
			const a = G[j][i];
			const b = G[j][i + 1];
			const c = G[j + 1][i + 1];
			const d = G[j + 1][i];
			const idx =
				(a > level ? 8 : 0) |
				(b > level ? 4 : 0) |
				(c > level ? 2 : 0) |
				(d > level ? 1 : 0);

			if (idx === 0 || idx === 15) {
				continue;
			}

			const X = x0 + i * step;
			const Y = y0 + j * step;
			const eT = () => at(`h${j}_${i}`, X, Y, a, X + step, Y, b);
			const eR = () =>
				at(`v${j}_${i + 1}`, X + step, Y, b, X + step, Y + step, c);
			const eB = () =>
				at(`h${j + 1}_${i}`, X, Y + step, d, X + step, Y + step, c);
			const eL = () => at(`v${j}_${i}`, X, Y, a, X, Y + step, d);
			const up = (a + b + c + d) / 4 > level;

			switch (idx) {
				case 1:
				case 14:
					link(eL(), eB());
					break;
				case 2:
				case 13:
					link(eB(), eR());
					break;
				case 3:
				case 12:
					link(eL(), eR());
					break;
				case 4:
				case 11:
					link(eT(), eR());
					break;
				case 6:
				case 9:
					link(eT(), eB());
					break;
				case 7:
				case 8:
					link(eL(), eT());
					break;
				case 5:
					if (up) {
						link(eL(), eT());
						link(eR(), eB());
					} else {
						link(eT(), eR());
						link(eL(), eB());
					}
					break;
				case 10:
					if (up) {
						link(eT(), eR());
						link(eL(), eB());
					} else {
						link(eL(), eT());
						link(eR(), eB());
					}
					break;
			}
		}
	}

	const seen = new Set<string>();
	const lines: { keys: string[]; closed: boolean }[] = [];
	const walk = (start: string) => {
		const keys = [start];
		let cur = start;
		let prev: string | null = null;

		seen.add(start);

		for (;;) {
			const next = (adj.get(cur) ?? []).find(
				(k) => k !== prev && !seen.has(k),
			);

			if (!next) {
				break;
			}

			keys.push(next);
			seen.add(next);
			prev = cur;
			cur = next;
		}

		return keys;
	};

	for (const [k, v] of adj) {
		if (v.length === 1 && !seen.has(k)) {
			lines.push({ keys: walk(k), closed: false });
		}
	}

	for (const k of adj.keys()) {
		if (!seen.has(k)) {
			lines.push({ keys: walk(k), closed: true });
		}
	}

	return lines
		.map(({ keys, closed }) => {
			const pts = keys.map((k) => pt.get(k) as Pt);

			if (closed) {
				pts.push(pts[0]);
			}

			return chaikin(pts, closed);
		})
		.filter((p) => p.length > 3);
}

function contours() {
	const H = (x: number, y: number) =>
		1.05 * gauss(x, y, 420, 150, 175) +
		0.9 * gauss(x, y, -40, 800, 205) +
		0.42 * gauss(x, y, 300, 600, 92) +
		0.32 * gauss(x, y, 70, 330, 115) +
		0.06 * Math.sin(x / 71 + y / 113) +
		0.05 * Math.sin(x / 43 - y / 67 + 2.1) +
		0.00022 * (page.h - y);
	const step = 6;
	const x0 = -18;
	const y0 = -42;
	const G: number[][] = [];

	for (let y = y0; y <= page.h + 42; y += step) {
		const row: number[] = [];

		for (let x = x0; x <= page.w + 18; x += step) {
			row.push(H(x, y));
		}

		G.push(row);
	}

	const STEP = 0.052;
	const out: { path: SkPath; at: number; index: boolean }[] = [];

	for (let k = 1; k * STEP < 1.3; k++) {
		const lines = isolines(k * STEP, G, step, x0, y0);

		if (!lines.length) {
			continue;
		}

		const b = Skia.PathBuilder.Make();

		for (const line of lines) {
			b.moveTo(line[0][0], line[0][1]);

			for (let i = 1; i < line.length; i++) {
				b.lineTo(line[i][0], line[i][1]);
			}
		}

		out.push({
			path: b.detach(),
			at: out.length * 0.02,
			index: k % 5 === 0,
		});
	}

	return out;
}

const ART = { x: -18, y: -42, w: page.w + 36, h: page.h + 84 };

function artReveal(
	levels: { path: SkPath; at: number; index: boolean }[],
	density: number,
) {
	const thin = stroke("#ffffff", 0.75);
	const thick = stroke("#ffffff", 1.5);
	const span = levels.length ? levels[levels.length - 1].at + 0.01 : 0.01;

	return makeReveal(ART, density, span, (art, map) => {
		for (const level of levels) {
			art.drawPath(level.path, level.index ? thick : thin);
			map.mark(level.path, level.at, level.index ? 1.5 : 0.75);
		}
	});
}

type Scene = ReturnType<typeof build>;

function build({ data, fonts, theme, density }: BuildContext) {
	const s = data.steps;
	const since = sinceOf(data, "steps");
	const only = s.daily?.filter((v) => v > 0).length === 1;
	const { tier, ranked } = rankOf(s);
	const share = tier / 100;
	const xYou = quantile(1 - share);
	const rideDur = Math.max(0.35, (1.1 * xYou) / DIST.xmax);
	const arrive = T.ride + rideDur - 0.15;
	const best = Math.max(s.best.value, s.first.value);
	const rises = best > s.first.value;
	const singular = s.first.value === 1;
	const cols = plan(s.total, s.first.value, best);
	const longDate = (date: string) => {
		const [day, mon] = date.split(" ");

		return `${day} ${data.months.find((m) => m.startsWith(mon)) ?? mon}`;
	};

	const cells: { stage: number; w: number; col: number }[] = [];
	let j = 0;

	for (const ch of fmt(s.total)) {
		if (ch === ",") {
			cells.push({ stage: cols[j - 1].stage, w: COMMA, col: -1 });
		} else {
			cells.push({ stage: cols[j].stage, w: COL, col: j++ });
		}
	}

	const em = [0, 0, 0];

	for (const cell of cells) {
		em[cell.stage] += cell.w;
	}

	const s0 = Math.min(CAM.size[0], SAFE_W / em[0]);
	const size = [
		s0,
		Math.min(s0, SAFE_W / (em[0] + em[1])),
		Math.min(CAM.size[1], SAFE_W / (em[0] + em[1] + em[2])),
	];

	const odo = {
		weight: 340,
		opsz: 144,
		face: "display" as const,
		size: BASE,
		height: CELL,
		color: theme.fg,
	};
	const digits = Array.from({ length: 10 }, (_, d) =>
		makeText(fonts, String(d), odo),
	);
	const comma = makeText(fonts, ",", odo);

	const mono = (text: string, size: number, spacing: number, color: string) =>
		makeText(fonts, text, {
			face: "mono",
			size,
			weight: 500,
			spacing,
			upper: true,
			color,
		});
	const lead = {
		face: "display" as const,
		size: 30,
		weight: 300,
		italic: true,
		height: 1.1,
		color: theme.fg,
	};
	const walkType = {
		face: "display" as const,
		size: 30,
		weight: 400,
		height: 1.1,
		color: theme.fg,
	};
	const small = {
		face: "display" as const,
		size: 24,
		weight: 300,
		italic: true,
		height: 1.2,
		color: theme.fg,
	};

	const k1 = mono(longDate(s.first.date), 12, 0.18, theme.muted);
	const k2 = mono(rises ? longDate(s.best.date) : "", 12, 0.18, theme.muted);
	const l1 = makeLine(fonts, [{ text: "It started with", style: lead }]);
	const l2 = makeLine(fonts, [
		{
			text: rises
				? "Your biggest day:"
				: only
					? "Your only day on record:"
					: since
						? "Never beaten after that:"
						: "Never beaten all year:",
			style: lead,
		},
	]);
	const unit = {
		step: makeText(fonts, "step", lead),
		s: makeText(fonts, "s", lead),
		stop: makeText(fonts, ".", lead),
		year: makeLine(fonts, [
			{ text: since ? `since ${since}` : "this year", style: lead },
		]),
		space:
			makeText(fonts, "x x", lead).w - 2 * makeText(fonts, "x", lead).w,
	};
	const capLabel = mono("Biggest day", 12, 0.14, theme.muted);
	const capValue = mono(
		`${fmt(best)} on ${longDate(rises ? s.best.date : s.first.date)}`,
		12,
		0.14,
		theme.fg,
	);

	const [from, to] = (s.distanceLike || " to ").split(" to ");
	const fromLine = makeLine(
		fonts,
		s.distanceLike ? [{ text: `That's ${from}`, style: walkType }] : [],
		SAFE_W,
	);
	const toLine = makeLine(
		fonts,
		s.distanceLike
			? [
					{ text: `to ${to},`, style: walkType },
					{
						text: "on foot.",
						style: { ...walkType, italic: true, weight: 300 },
						whole: true,
					},
				]
			: [],
		SAFE_W,
	);
	const kmDigits = makeDigits(fonts, {
		face: "display",
		size: 40,
		weight: 300,
		height: 1,
		tabular: true,
		color: theme.fg,
	});
	const kmLabel = mono("km", 12, 0.16, theme.muted);
	const kmBase = kmLabel.p.getLineMetrics()[0]?.baseline ?? kmLabel.h;

	const markDigits = makeDigits(fonts, {
		face: "display",
		size: 30,
		weight: 300,
		height: 1,
		tabular: true,
		color: theme.fg,
	});
	const markLabel = mono("steps a day", 11, 0.16, theme.muted);
	const [payLine, payBig] =
		tier <= 25
			? ["That puts you in the", `top ${tier}%`]
			: ["That puts you ahead of", `${100 - tier}%`];
	const payoff = [
		makeLine(
			fonts,
			[{ text: payLine, style: small, whole: true }],
			SAFE_W,
			0,
		),
		makeLine(
			fonts,
			[
				{
					text: payBig,
					style: {
						face: "display",
						size: 66,
						weight: 400,
						height: 1.05,
						color: theme.fg,
					},
					whole: true,
				},
			],
			SAFE_W,
			1,
		),
		makeLine(
			fonts,
			[{ text: "of walkers.", style: small, whole: true }],
			SAFE_W,
			2,
		),
	];

	const walk = footprints();
	const bellX = curveX.map((x) => px(x));
	const bellY = curveX.map((x) => py(pdf(x)));
	const bellLen = [0];

	for (let i = 1; i < bellX.length; i++) {
		bellLen[i] =
			bellLen[i - 1] +
			Math.hypot(bellX[i] - bellX[i - 1], bellY[i] - bellY[i - 1]);
	}

	const routeErase = eraser(8);

	routeErase.setStyle(PaintStyle.Stroke);
	routeErase.setStrokeWidth(72);
	routeErase.setStrokeCap(StrokeCap.Round);

	const mask = Skia.Paint();

	mask.setBlendMode(BlendMode.DstIn);

	const levels = contours();
	const topW = Math.max(k1.w, k2.w, l1.w, l2.w);
	const kickerH = k1.h;

	return {
		data: { distanceKm: s.distanceKm, dailyAvg: s.dailyAvg },
		ranked,
		rises,
		singular,
		top: ranked ? CAM.y[1] : CAM.y[1] + 13,
		xYou,
		rideDur,
		arrive,
		pay: Math.max(T.payoff, arrive),
		cols,
		cells,
		em,
		size,
		digits,
		comma,
		k1,
		k2,
		kickerH,
		l1,
		l2,
		unit,
		capLabel,
		capValue,
		fromLine,
		toLine,
		kmDigits,
		kmLabel,
		kmBase,
		kmW: numberWidth(kmDigits, fmt(s.distanceKm)),
		markDigits,
		markLabel,
		payoff,
		route: walk.route,
		prints: walk.prints,
		pinFrom: walk.from,
		pinTo: walk.to,
		print: Skia.Path.MakeFromSVGString(PRINT) ?? Skia.Path.Make(),
		bellX,
		bellY,
		bellLen,
		art: artReveal(levels, density),
		kw: {
			top: topW,
			topH: kickerH + 12 + l1.h + 2,
			unit: unit.step.w + unit.s.w + unit.space + unit.year.w,
			cap: capLabel.w + 6 + capValue.w,
			from: fromLine.w,
			km: numberWidth(kmDigits, fmt(s.distanceKm)) + 6 + kmLabel.w,
			to: toLine.w,
			pay: Math.max(payoff[0].w, payoff[1].w, payoff[2].w),
			payH: payoff[0].h + payoff[1].h + PAY_GAP + payoff[2].h,
		},
		paint: {
			fg: fill(theme.fg),
			line: stroke(theme.line, 1),
			bell: stroke(theme.fg, 1.8),
			pole: (() => {
				const p = stroke(theme.fg, 1.2);

				p.setStrokeCap(StrokeCap.Butt);

				return p;
			})(),
			tail: fill(theme.fg),
			ring: stroke(theme.fg, 1.6),
			tint: (() => {
				const p = Skia.Paint();

				p.setColorFilter(
					Skia.ColorFilter.MakeBlend(
						Skia.Color(theme.fg),
						BlendMode.SrcIn,
					),
				);

				return p;
			})(),
			mask,
			erase: eraser(8),
			routeErase,
		},
	};
}

function drawBackground(canvas: SkCanvas, t: number, s: Scene, v: View) {
	"worklet";

	const z = lerp(BG_ZOOM, 1, v.c);
	const group = Skia.Paint();
	const cx = page.w / 2;
	const cy = page.h / 2;

	group.setAlphaf(0.1);
	canvas.saveLayer(group, {
		x: -40,
		y: -60,
		width: page.w + 80,
		height: page.h + 120,
	});
	canvas.save();
	canvas.translate(cx, cy);
	canvas.scale(z, z);
	canvas.translate(-cx, -cy);

	if (s.art) {
		drawReveal(canvas, s.art, t, 0.35, s.paint.tint);
	}

	canvas.restore();

	const P = KO_PAD;
	const e = s.paint.erase;
	const rect = (x: number, y: number, w: number, h: number, a: number) => {
		if (a <= 0.001 || w <= 0 || h <= 0) {
			return;
		}

		e.setAlphaf(a);
		canvas.drawRect({ x, y, width: w, height: h }, e);
	};

	rect(0, -60, page.w, PY + 60, 1);
	e.setAlphaf(1);
	canvas.drawRRect(
		{ rect: { x: 104, y: 752, width: 182, height: 84 }, rx: 40, ry: 40 },
		e,
	);

	const odoH = v.size * CELL;
	const unitTop = v.odoTop + odoH - 0.05 * v.unitSize;
	const unitH = 1.1 * v.unitSize;

	rect(
		PX - P,
		v.odoTop - 2 - s.kw.topH - v.away * 18 - P,
		s.kw.top + 2 * P,
		s.kw.topH + P,
		1 - v.away,
	);
	rect(
		PX - P,
		v.odoTop + 0.06 * v.size,
		v.odoW + 2 * P,
		odoH - 0.1 * v.size,
		1,
	);
	rect(PX - P, unitTop, (s.kw.unit * v.unitSize) / 30 + 2 * P, unitH, 1);
	rect(PX - P, unitTop + unitH, s.kw.cap + 2 * P, 12 + 15 + P, 1);

	const walkA = phase(t, T.from - 0.5, 0.5) * (1 - v.out);

	if (walkA > 0.001) {
		canvas.save();
		canvas.translate(PX - 28 * v.out, PY + (s.ranked ? 24 : 32));
		rect(-P, 232 - 8, s.kw.from + 2 * P, 50, walkA);
		s.paint.routeErase.setAlphaf(walkA);
		canvas.drawPath(s.route, s.paint.routeErase);
		rect(-P, 436 - 8, s.kw.km + 2 * P, 58, walkA);
		rect(SAFE_W - s.kw.to - P, 556 - 8, s.kw.to + 2 * P, 50, walkA);
		canvas.restore();
	}

	if (s.ranked) {
		rect(PX - P, PY + 235 - 10, SAFE_W + 2 * P, 228, phase(t, T.out, 0.5));
		rect(
			PX - P,
			PY + 508 - 8,
			s.kw.pay + 2 * P,
			s.kw.payH + 16,
			phase(t, s.pay - 0.5, 0.5),
		);
	}

	canvas.restore();
}

type View = {
	c: number;
	size: number;
	sizeBest: number;
	cb: number;
	odoTop: number;
	odoW: number;
	unitSize: number;
	away: number;
	out: number;
	shown: number[];
};

function view(t: number, s: Scene): View {
	"worklet";

	const c = inOutCubic(phase(t, T.cam, T.camDur));
	const cb = inOutCubic(phase(t, T.bestRoll, T.bestCam));
	const sizeBest = lerp(s.size[0], s.size[1], cb);
	const size = lerp(sizeBest, s.size[2], c);
	const yClose = CAM.y[0] + ((CAM.size[0] - sizeBest) * CELL) / 2;
	const opened = (a: number, b: number, now: number, p: number) =>
		a > b ? clamp((a / now - 1) / (a / b - 1)) : p;
	let room1 = s.em[1] * opened(s.size[0], s.size[1], sizeBest, cb);
	let room2 = s.em[2] * opened(s.size[1], s.size[2], size, c);
	const shown: number[] = [];
	let em = 0;

	for (let i = 0; i < s.cells.length; i++) {
		const cell = s.cells[i];
		let k = 1;

		if (cell.stage === 1) {
			k = clamp(room1 / cell.w);
			room1 -= cell.w;
		} else if (cell.stage === 2) {
			k = clamp(room2 / cell.w);
			room2 -= cell.w;
		}

		shown.push(k);
		em += cell.w * k;
	}

	return {
		c,
		size,
		sizeBest,
		cb,
		odoTop: PY + lerp(yClose, s.top, c),
		odoW: em * size,
		unitSize: lerp(CAM.unit[0], CAM.unit[1], c),
		away: phase(t, T.cam, 0.5),
		out: s.ranked ? inOutCubic(phase(t, T.out, 0.5)) : 0,
		shown,
	};
}

function drawOdometer(canvas: SkCanvas, t: number, s: Scene, v: View) {
	"worklet";

	const k = v.size / BASE;
	const cellH = CELL * v.size;
	const top = v.odoTop;
	const xs: number[] = [];
	let x = PX;

	for (let i = 0; i < s.cells.length; i++) {
		xs.push(x);
		x += s.cells[i].w * v.shown[i] * v.size;
	}

	const alphaOf = (i: number) =>
		s.cells[i].stage ? outCubic(v.shown[i]) : phase(t, T.rollIn, 0.3);

	canvas.saveLayer(undefined, {
		x: PX - 4,
		y: top,
		width: v.odoW + 8,
		height: cellH,
	});

	for (let i = 0; i < s.cells.length; i++) {
		const cell = s.cells[i];

		if (cell.col < 0) {
			continue;
		}

		const w = cell.w * v.shown[i] * v.size;
		const a = alphaOf(i);

		if (w <= 0.01 || a <= 0.001) {
			continue;
		}

		const col = s.cols[cell.col];
		let pos = 0;

		if (t >= T.roll) {
			pos = rollPos(
				col.roll[0],
				col.roll[1],
				phase(t, T.roll, col.end - T.roll),
			);
		} else if (t >= T.bestRoll) {
			pos =
				col.best[0] === col.best[1]
					? col.best[1]
					: rollPos(
							col.best[0],
							col.best[1],
							phase(t, T.bestRoll, col.bestEnd - T.bestRoll),
						);
		} else if (col.stage === 0) {
			pos = rollPos(0, col.rollIn, phase(t, T.rollIn, col.rollInDur));
		}

		const m = ((pos % 10) + 10) % 10;
		const d0 = Math.floor(m);
		const frac = m - d0;

		faded(canvas, a, () => {
			canvas.save();
			canvas.clipRect(
				{ x: xs[i], y: top, width: w, height: cellH },
				ClipOp.Intersect,
				true,
			);

			for (let n = 0; n < 2; n++) {
				const g = s.digits[(d0 + n) % 10];
				const y = top + (n - frac) * cellH;

				canvas.save();
				canvas.translate(xs[i] + (w - g.w * k) / 2, y);
				canvas.scale(k, k);
				g.p.paint(canvas, 0, 0);
				canvas.restore();
			}

			canvas.restore();
		});
	}

	s.paint.mask.setShader(
		Skia.Shader.MakeLinearGradient(
			{ x: 0, y: top },
			{ x: 0, y: top + cellH },
			[
				Skia.Color("transparent"),
				Skia.Color("black"),
				Skia.Color("black"),
				Skia.Color("transparent"),
			],
			[0, 0.2 / CELL, 0.95 / CELL, 1],
			TileMode.Clamp,
		),
	);
	canvas.drawRect(
		{ x: PX - 4, y: top, width: v.odoW + 8, height: cellH },
		s.paint.mask,
	);
	canvas.restore();

	for (let i = 0; i < s.cells.length; i++) {
		const cell = s.cells[i];

		if (cell.col >= 0) {
			continue;
		}

		const w = cell.w * v.shown[i] * v.size;
		const a = alphaOf(i);

		if (w <= 0.01 || a <= 0.001) {
			continue;
		}

		faded(canvas, a, () => {
			canvas.save();
			canvas.clipRect(
				{ x: xs[i], y: top, width: w, height: cellH },
				ClipOp.Intersect,
				true,
			);
			canvas.translate(xs[i] + (w - s.comma.w * k) / 2, top);
			canvas.scale(k, k);
			s.comma.p.paint(canvas, 0, 0);
			canvas.restore();
		});
	}
}

function drawHero(canvas: SkCanvas, t: number, s: Scene, v: View) {
	"worklet";

	const swap = phase(t, T.best, 0.3);
	const leadTop = v.odoTop - 2 - s.l1.h - 18 * v.away;
	const kickerTop = leadTop - 12 - s.kickerH;
	const kicker = cssEase(phase(t, T.kicker, 0.7)) * (1 - v.away);

	if (kicker > 0) {
		faded(canvas, kicker * (s.rises ? 1 - swap : 1), () => {
			s.k1.p.paint(canvas, PX, kickerTop);
		});

		if (s.rises) {
			faded(canvas, kicker * phase(t, T.best + 0.3, 0.35), () => {
				s.k2.p.paint(canvas, PX, kickerTop);
			});
		}
	}

	drawLine(
		canvas,
		s.l1,
		PX,
		leadTop - 10 * swap,
		t,
		T.lead,
		(1 - swap) * (1 - v.away),
	);
	drawLine(canvas, s.l2, PX, leadTop, t, T.best + 0.3, 1 - v.away);

	drawOdometer(canvas, t, s, v);

	const unitTop = v.odoTop + CELL * v.size - 0.05 * v.unitSize;
	const ku = v.unitSize / CAM.unit[0];
	const plural = s.singular && s.rises ? T.best : T.cam;
	const floating = s.singular && t < plural + 0.4;
	let stop = 1 - phase(t, T.cam, 0.3);

	if (s.singular && s.rises) {
		stop *=
			t < T.best + 0.4
				? 1 - phase(t, T.best, 0.3)
				: phase(t, T.best + 0.4, 0.3);
	}

	const sA = s.singular ? phase(t, plural + 0.1, 0.3) : 1;
	const u = s.unit;
	const stepsW = u.step.w + (floating ? 0 : u.s.w);
	const p = phase(t, T.steps, land.dur);

	canvas.save();
	canvas.translate(PX, unitTop);
	canvas.scale(ku, ku);

	if (p > 0) {
		const lp = settle(p);
		const dy = land.rise * CAM.unit[0] * (1 - lp);
		const landed = lp >= 0.999;

		if (!landed) {
			const paint = Skia.Paint();
			const blur = land.blur * (1 - lp);

			paint.setAlphaf(lp);

			if (blur > 0.05) {
				paint.setImageFilter(
					Skia.ImageFilter.MakeBlur(blur, blur, TileMode.Decal, null),
				);
			}

			canvas.saveLayer(paint, {
				x: -20,
				y: dy - 20,
				width: stepsW + u.stop.w + 40,
				height: u.step.h + 40,
			});
		}

		u.step.p.paint(canvas, 0, dy);
		faded(canvas, sA, () => {
			u.s.p.paint(canvas, u.step.w, dy);
		});
		faded(canvas, stop, () => {
			u.stop.p.paint(canvas, stepsW, dy);
		});

		if (!landed) {
			canvas.restore();
		}
	}

	drawLine(canvas, u.year, stepsW + u.space, 0, t, T.year);
	canvas.restore();

	const capTop = unitTop + 1.1 * v.unitSize + 12;
	const cap = cssEase(phase(t, T.bestCap, 0.8));

	if (cap > 0) {
		faded(canvas, cap, () => {
			s.capLabel.p.paint(canvas, PX, capTop);
			s.capValue.p.paint(canvas, PX + s.capLabel.w + 6, capTop);
		});
	}
}

function drawWalk(canvas: SkCanvas, t: number, s: Scene, v: View) {
	"worklet";

	const wx = PX - 28 * v.out;
	const wy = PY + (s.ranked ? 24 : 32);
	const w = phase(t, T.walk, T.walkDur);

	faded(canvas, 1 - v.out, () => {
		const fg = s.paint.fg;

		for (let i = 0; i < s.prints.length; i++) {
			const g = s.prints[i];
			const age = t - (T.walk + g.at * T.walkDur);

			if (age < 0) {
				continue;
			}

			const k = clamp(age / 0.16);
			const sc = FOOT * lerp(1.8, 1, outCubic(k));
			const op =
				age < 0.16 ? k : lerp(1, REST, clamp((age - 0.16) / 0.6));

			fg.setAlphaf(op);
			canvas.save();
			canvas.translate(wx + g.x, wy + g.y);
			canvas.rotate(g.r, 0, 0);
			canvas.scale(sc * g.flip, sc);
			canvas.drawPath(s.print, fg);
			canvas.restore();
		}

		fg.setAlphaf(1);

		const pin = (
			on: number,
			x: number,
			y: number,
			r: number,
			solid: boolean,
		) => {
			if (t < on) {
				return;
			}

			const e = spring(phase(t, on, 0.6));
			const sc = lerp(0.2, 1, e);
			const paint = solid ? fg : s.paint.ring;

			paint.setAlphaf(clamp(e));
			canvas.save();
			canvas.translate(wx + x, wy + y);
			canvas.scale(sc, sc);
			canvas.drawCircle(0, 0, r, paint);
			canvas.restore();
			paint.setAlphaf(1);
		};

		if (t >= T.to) {
			const q = phase(t, T.to, 1.4);

			if (q < 1) {
				const e = bezier(0.2, 0.6, 0.3, 1, q);
				const sc = lerp(1, 5, e);
				const ring = s.paint.ring;

				ring.setStrokeWidth(1.2);
				ring.setAlphaf(lerp(0.9, 0, e));
				canvas.save();
				canvas.translate(wx + s.pinTo.x, wy + s.pinTo.y);
				canvas.scale(sc, sc);
				canvas.drawCircle(0, 0, 6, ring);
				canvas.restore();
				ring.setStrokeWidth(1.6);
				ring.setAlphaf(1);
			}
		}

		pin(T.walk - 0.15, s.pinFrom.x, s.pinFrom.y, 5.5, false);
		pin(T.to, s.pinTo.x, s.pinTo.y, 6, true);

		drawLine(canvas, s.fromLine, wx, wy + 232, t, T.from);

		const km = cssEase(phase(t, T.walk, 0.6));

		if (t >= T.walk && km > 0) {
			faded(canvas, km, () => {
				const str = fmt(s.data.distanceKm * w);

				drawNumber(
					canvas,
					s.kmDigits,
					str,
					wx + s.kmW - numberWidth(s.kmDigits, str),
					wy + 436,
				);
				s.kmLabel.p.paint(
					canvas,
					wx + s.kmW + 6,
					wy + 436 + s.kmDigits.base - s.kmBase,
				);
			});
		}

		drawLine(canvas, s.toLine, wx + SAFE_W - s.toLine.w, wy + 556, t, T.to);
	});
}

function drawRank(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	const ox = PX;
	const oy = PY + 235;
	const fg = s.paint.fg;
	const pdfAt = (x: number) => (x * x * Math.exp(-x)) / 2;
	const atX = (x: number) => ox + (x / DIST.xmax) * DIST.w;
	const atY = (x: number) =>
		oy + DIST.base - (pdfAt(x) / peak) * (DIST.base - DIST.top);

	const fillP = inOutCubic(
		phase(t, s.arrive, Math.max(0.2, (1 - s.xYou / DIST.xmax) / 0.6)),
	);

	if (fillP > 0) {
		const x1 = lerp(s.xYou, DIST.xmax, fillP);
		const b = Skia.PathBuilder.Make();

		b.moveTo(atX(s.xYou), oy + DIST.base);
		b.lineTo(atX(s.xYou), atY(s.xYou));

		for (let i = 0; i < s.bellX.length; i++) {
			const x = (i / DIST.n) * DIST.xmax;

			if (x > s.xYou && x < x1) {
				b.lineTo(ox + s.bellX[i], oy + s.bellY[i]);
			}
		}

		b.lineTo(atX(x1), atY(x1));
		b.lineTo(atX(x1), oy + DIST.base);
		b.close();
		s.paint.tail.setAlphaf(0.18);
		canvas.drawPath(b.detach(), s.paint.tail);
	}

	const axis = DIST.w * outCubic(phase(t, T.curve, 0.6));

	if (axis > 0) {
		canvas.drawLine(
			ox,
			oy + DIST.base,
			ox + axis,
			oy + DIST.base,
			s.paint.line,
		);
	}

	const draw = inOutCubic(phase(t, T.curve, 0.9));

	if (draw > 0) {
		const total = s.bellLen[s.bellLen.length - 1];
		const goal = draw * total;
		const b = Skia.PathBuilder.Make();

		b.moveTo(ox + s.bellX[0], oy + s.bellY[0]);

		for (let i = 1; i < s.bellX.length; i++) {
			if (s.bellLen[i] <= goal) {
				b.lineTo(ox + s.bellX[i], oy + s.bellY[i]);
				continue;
			}

			const k =
				(goal - s.bellLen[i - 1]) / (s.bellLen[i] - s.bellLen[i - 1]);

			b.lineTo(
				ox + lerp(s.bellX[i - 1], s.bellX[i], k),
				oy + lerp(s.bellY[i - 1], s.bellY[i], k),
			);
			break;
		}

		canvas.drawPath(b.detach(), s.paint.bell);
	}

	const pole = outCubic(phase(t, s.arrive, 0.45));

	if (pole > 0) {
		const x = atX(s.xYou);

		canvas.drawLine(
			x,
			oy + DIST.base,
			x,
			oy + lerp(DIST.base, 6, pole),
			s.paint.pole,
		);
	}

	const ride = outCubic(phase(t, T.ride, s.rideDur));
	const x = s.xYou * ride;
	const you = phase(t, T.ride, 0.15);

	if (you > 0) {
		fg.setAlphaf(you);
		canvas.drawCircle(atX(x), atY(x), 5, fg);
		fg.setAlphaf(1);
	}

	const mark = phase(t, T.ride, 0.25);

	if (mark > 0) {
		const flip = (s.xYou / DIST.xmax) * DIST.w + MARK_GAP + MARK_W > SAFE_W;
		const mx = flip
			? Math.max(0, (x / DIST.xmax) * DIST.w - MARK_GAP - MARK_BOX)
			: (x / DIST.xmax) * DIST.w + MARK_GAP;
		const str = fmt(s.data.dailyAvg * ride);
		const nw = numberWidth(s.markDigits, str);

		faded(canvas, mark, () => {
			drawNumber(
				canvas,
				s.markDigits,
				str,
				ox + mx + (flip ? MARK_BOX - nw : 0),
				oy,
			);
			s.markLabel.p.paint(
				canvas,
				ox + mx + (flip ? MARK_BOX - s.markLabel.w : 0),
				oy + 30 + 6,
			);
		});
	}

	const how = { ...land, dur: 0.65 };
	let y = PY + 508;

	for (let i = 0; i < s.payoff.length; i++) {
		drawLine(canvas, s.payoff[i], PX, y, t, s.pay, 1, how);
		y += s.payoff[i].h + (i === 1 ? PAY_GAP : 0);
	}
}

export const steps = defineSlide<Scene>({
	id: "steps",
	name: "Steps",
	ink: ink.sepia,
	theme: "inverted",
	dur: (data) => (rankOf(data.steps).ranked ? DUR : T.to + 3.3),
	skip: (data) =>
		data.steps.total > 0 || data.steps.daily.some((v) => v > 0)
			? false
			: "No steps recorded this year.",
	build,
	taps: (s) => {
		const list: Tap[] = [
			{ at: T.rollIn + Math.max(...s.cols.map((c) => c.rollInDur)) },
		];

		if (s.rises) {
			list.push({ at: Math.max(...s.cols.map((c) => c.bestEnd)) });
		}

		list.push(
			{ at: Math.max(...s.cols.map((c) => c.end)), strong: true },
			{ at: T.to },
		);

		if (s.ranked) {
			list.push({ at: s.pay + 0.3, strong: true });
		}

		return list;
	},
	draw(canvas, t, s) {
		"worklet";

		const v = view(t, s);

		drawBackground(canvas, t, s, v);
		drawHero(canvas, t, s, v);
		drawWalk(canvas, t, s, v);

		if (s.ranked) {
			drawRank(canvas, t, s);
		}
	},
});
