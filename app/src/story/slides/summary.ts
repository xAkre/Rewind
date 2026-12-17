import {
	BlendMode,
	ClipOp,
	FilterMode,
	MipmapMode,
	PaintStyle,
	PathOp,
	type SkCanvas,
	type SkImage,
	Skia,
	type SkPaint,
	type SkPath,
	type SkRect,
	StrokeCap,
	StrokeJoin,
	TileMode,
} from "@shopify/react-native-skia";
import { ink, paper, tint } from "@/theme/ink";
import {
	bezier,
	camera,
	cssEase,
	cssEaseInOut,
	fmt,
	lerp,
	outQuart,
	phase,
	settle,
	spring,
} from "../motion";
import { faded, fill, stroke } from "../paint";
import { shownIn } from "../shown";
import { type BuildContext, defineSlide, page, safe } from "../slide";
import { makeFont, makeText, type Text } from "../text";
import { type Digits, drawNumber, makeDigits, numberWidth } from "../words";
import type { Year } from "../year";
import { verdictFor } from "./verdict";

const X = 195;
const Y0 = 154;
const S = 0.95;
const FIGURE = { at: 1.9, dur: 1.9 };
const CALLS = 3.95;
const EVERY = 0.6;
const AT = { open: 0.35, head: 1.45, headDur: 0.9 };
const W = page.w;
const MARGIN = 24;
const TOP = 172;
const BOTTOM = 598;
const MIN_GAP = 58;
const CAP = 110;
const PAGE_H = 700;
const LEVEL = Y0 + S * 503 * 0.4;
const RING = { cx: X, cy: Number((Y0 + (S * 503) / 2).toFixed(1)), r: 166 };
const ART = {
	x: RING.cx - RING.r - 30,
	y: RING.cy - RING.r - 30,
	w: 2 * (RING.r + 30),
	h: 2 * (RING.r + 30),
};
const HEAD = { top: safe.top + 22, size: 26, lift: 312, scale: 2.6 };
const HEAD_MID = HEAD.top + (1.2 * HEAD.size) / 2;
const CAPTION = { top: safe.top + 594, gap: 6, fig: 13 };
const VERDICT = 32;
const HEART =
	"M0 4.2C-6 -.4 -6.2 -6 -2.9 -6.2C-1.3 -6.3 -.3 -5.2 0 -4C.3 -5.2 1.3 -6.3 2.9 -6.2C6.2 -6 6 -.4 0 4.2Z";

type Pt = [number, number, string?];

const HALF: Pt[] = [
	[0, 0],
	[12, 1.5],
	[20, 8],
	[23.5, 19],
	[24.5, 31],
	[23.5, 42],
	[20.5, 51],
	[16, 58, "c"],
	[13, 66],
	[13, 76],
	[18, 82],
	[30, 87],
	[46, 91],
	[57, 96],
	[63, 106],
	[65, 122],
	[65, 145],
	[66, 168],
	[69, 192],
	[73, 216],
	[76, 237],
	[81, 251],
	[84, 267],
	[81, 283],
	[75, 291],
	[69, 288],
	[66, 274],
	[64, 258],
	[62, 240],
	[58, 216],
	[55, 192],
	[53, 170],
	[51, 146],
	[48, 122, "c"],
	[46, 136],
	[43, 158],
	[41, 180],
	[43, 206],
	[49, 230],
	[51, 250],
	[50, 280],
	[45, 318],
	[40, 352],
	[40, 370],
	[42, 396],
	[39, 436],
	[31, 472],
	[31, 486],
	[37, 496],
	[34, 502, "c"],
	[14, 503, "c"],
	[11, 494],
	[12, 476],
	[10, 440],
	[10, 406],
	[13, 366],
	[10, 326],
	[6, 286],
	[2, 262],
	[0, 259],
];

const INNER: Pt[][] = [
	[
		[8, 87],
		[23, 90.5],
		[41, 89],
	],
	[
		[45, 222],
		[34, 234],
		[24, 243],
	],
	[
		[20, 372],
		[27, 377],
		[34, 371],
	],
	[
		[29, 468],
		[31, 476],
	],
];

const CENTRE = ["M-16 58C-11 64 -6 67 0 67.5C6 67 11 64 16 58", "M0 184v5"];

type Key =
	"sleep" | "workouts" | "heart" | "water" | "calories" | "steps" | "active";

type Side = "L" | "R";

type Spot = {
	at: [number, number];
	win: [number, number];
	near: number;
	avoid?: [number, number];
	limb?: [number, number, number, number, number, number];
	max?: number;
};

const SPOT: Record<Key, Spot> = {
	sleep: { at: [17, 30], win: [160, 250], near: 182 },
	workouts: {
		at: [61, 112],
		win: [210, 370],
		near: 260,
		limb: [106, 200, 13, 22, 24, 33],
	},
	heart: { at: [13, 140], win: [250, 380], near: 300 },
	water: { at: [8, 200], win: [300, 470], near: 400, avoid: [322, 368] },
	calories: {
		at: [28, 290],
		win: [360, 540],
		near: 460,
		limb: [262, 400, 38, 48, 50, 59],
	},
	steps: {
		at: [28, 396],
		win: [440, 598],
		near: 525,
		limb: [262, 460, 38, 48, 50, 59],
		max: 23,
	},
	active: { at: [24, 494], win: [575, 598], near: 598 },
};

const DRAWN: Record<Key, { side: Side; y: number; edge: number }> = {
	sleep: { side: "R", y: 172, edge: 250 },
	workouts: { side: "L", y: 246, edge: 116 },
	heart: { side: "R", y: 318, edge: 282 },
	water: { side: "L", y: 400, edge: 108 },
	calories: { side: "L", y: 499, edge: 134 },
	steps: { side: "R", y: 516, edge: 258 },
	active: { side: "L", y: 598, edge: 136 },
};

const INKS: Record<Key, string> = {
	sleep: ink.indigo,
	workouts: ink.forest,
	heart: ink.oxblood,
	water: ink.teal,
	calories: ink.rust,
	steps: ink.sepia,
	active: ink.black,
};

const MOVED: Record<string, string> = {
	running: "run",
	cycling: "ridden",
	biking: "ridden",
	swimming: "swum",
	walking: "walked",
	hiking: "hiked",
	rowing: "rowed",
	paddling: "paddled",
	skiing: "skied",
	skating: "skated",
};

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const positive = (a: number[]) =>
	a.reduce((x, y) => x + Math.max(y || 0, 0), 0);
const mirror = (pts: Pt[]): Pt[] => pts.map(([x, y, c]) => [-x, y, c]);
const toPage = ([x, y]: [number, number]): [number, number] => [
	X + S * x,
	Y0 + S * y,
];
const plural = (n: number, one: string, many: string) =>
	Math.round(n) === 1 ? one : many;

function smoothD(pts: Pt[]) {
	const f = (n: number) => n.toFixed(1);
	let d = `M${pts[0][0]} ${pts[0][1]}`;
	let run: Pt[] = [pts[0]];
	const flush = () => {
		for (let i = 0; i < run.length - 1; i++) {
			const p0 = run[i - 1] || run[i];
			const p1 = run[i];
			const p2 = run[i + 1];
			const p3 = run[i + 2] || p2;
			const c1 = [
				p1[0] + (p2[0] - p0[0]) / 6,
				p1[1] + (p2[1] - p0[1]) / 6,
			];
			const c2 = [
				p2[0] - (p3[0] - p1[0]) / 6,
				p2[1] - (p3[1] - p1[1]) / 6,
			];

			d += `C${f(c1[0])},${f(c1[1])} ${f(c2[0])},${f(c2[1])} ${p2[0]} ${p2[1]}`;
		}
	};

	for (let i = 1; i < pts.length; i++) {
		run.push(pts[i]);

		if (pts[i][2] === "c") {
			flush();
			run = [pts[i]];
		}
	}

	flush();

	return d;
}

function edgeAt(from: number, to: number, y: number) {
	for (let i = from; i < to; i++) {
		const [x1, y1] = HALF[i];
		const [x2, y2] = HALF[i + 1];

		if ((y - y1) * (y - y2) <= 0 && y1 !== y2) {
			return x1 + ((x2 - x1) * (y - y1)) / (y2 - y1);
		}
	}

	return null;
}

function hatching() {
	let d = "";
	const run = (
		from: number,
		to: number,
		y1: number,
		y2: number,
		step: number,
	) => {
		for (let y = y1; y <= y2; y += step) {
			const x = edgeAt(from, to, y);

			if (x != null) {
				d += `M${(x - 9).toFixed(1)} ${y + 5}L${(x - 2).toFixed(1)} ${y - 2}`;
			}
		}
	};

	run(32, 38, 130, 222, 7);
	run(38, 46, 262, 460, 8);

	return d;
}

function silhouetteD() {
	return `${smoothD(HALF)}${smoothD(mirror(HALF).reverse()).replace(/^M[^C]*/, "")}Z`;
}

const svg = (d: string) => Skia.Path.MakeFromSVGString(d) ?? Skia.Path.Make();

function lengthOf(path: SkPath) {
	const it = Skia.ContourMeasureIter(path, false, 1);
	let total = 0;

	for (let c = it.next(); c; c = it.next()) {
		total += c.length();
	}

	return total;
}

type Item = {
	key: Key;
	value: number;
	cap: string;
	sub: string;
	side: Side;
	y: number;
	edge: number;
};

type Callout = Item & { at: [number, number]; room: number; max: number };

function figures(d: Year): Record<Key, number | null> {
	const shown = shownIn(d);
	const steps = !shown("steps")
		? null
		: d.steps.total > 0
			? d.steps.total
			: positive(d.steps.daily) || null;
	const months = d.heart.restingMonthly.filter(
		(v): v is number => v !== null && v > 0,
	);

	return {
		sleep: !shown("sleep")
			? null
			: d.sleep.hours > 0
				? d.sleep.hours
				: Math.round(positive(d.sleep.nightly)) || null,
		workouts:
			shown("workouts") && d.workouts.sessions > 0
				? d.workouts.sessions
				: null,
		heart: !shown("heart")
			? null
			: d.heart.restingEnd > 0
				? d.heart.restingEnd
				: months.length
					? months[months.length - 1]
					: null,
		water: shown("water") && d.water.litres > 0 ? d.water.litres : null,
		calories: d.energy.totalKcal > 0 ? d.energy.totalKcal : null,
		steps,
		active: steps && d.steps.activeDays > 0 ? d.steps.activeDays : null,
	};
}

function anchorFor(c: Item, y: number): [number, number] {
	const s = SPOT[c.key];
	const dir = c.side === "R" ? 1 : -1;

	if (!s.limb) {
		return [dir * s.at[0], s.at[1]];
	}

	const [from, to, o1, o2, i1, i2] = s.limb;
	const fy = Math.min(to, Math.max(from, (y - Y0) / S));
	const out = edgeAt(o1, o2, fy) ?? 0;
	const inn = edgeAt(i1, i2, fy);

	return [dir * (inn == null ? out - 5 : (out + inn) / 2), fy];
}

let outline: Uint8Array | null = null;

function onOutline(px: number, py: number) {
	if (!outline) {
		const grid = new Uint8Array(W * PAGE_H);

		for (const pts of [HALF, mirror(HALF)]) {
			for (let i = 0; i < pts.length - 1; i++) {
				const [ax, ay] = toPage([pts[i][0], pts[i][1]]);
				const [bx, by] = toPage([pts[i + 1][0], pts[i + 1][1]]);
				const n = Math.ceil(Math.hypot(bx - ax, by - ay) * 2);

				for (let k = 0; k <= n; k++) {
					const cx = Math.round(ax + ((bx - ax) * k) / n);
					const cy = Math.round(ay + ((by - ay) * k) / n);

					for (let dy = -4; dy <= 4; dy++) {
						for (let dx = -4; dx <= 4; dx++) {
							if (
								dx * dx + dy * dy <= 16 &&
								cy + dy >= 0 &&
								cy + dy < PAGE_H
							) {
								const at = (cy + dy) * W + cx + dx;

								if (at >= 0 && at < grid.length) {
									grid[at] = 1;
								}
							}
						}
					}
				}
			}
		}

		outline = grid;
	}

	const x = Math.round(px);
	const y = Math.round(py);

	return x >= 0 && x < W && y >= 0 && y < PAGE_H && outline[y * W + x] === 1;
}

function hugging(c: Item, y: number, edge: number) {
	const dir = c.side === "R" ? 1 : -1;
	const [px, py] = toPage(anchorFor(c, y));
	const tail = edge - dir * 6;
	const knee = dir > 0 ? Math.max(tail - 16, px) : Math.min(tail + 16, px);
	const len = Math.hypot(knee - px, y - py);
	let run = 0;
	let most = 0;

	for (let k = 10; k <= len; k++) {
		if (
			onOutline(px + ((knee - px) * k) / len, py + ((y - py) * k) / len)
		) {
			run++;
			most = Math.max(most, run);
		} else {
			run = 0;
		}
	}

	return most;
}

function edgeFor(c: Item) {
	const max = SPOT[c.key].max ?? 30;
	const lines = (t: string) => Math.ceil((t.length * 6.84) / 92);
	const top = c.y - max * 0.58;
	const bottom =
		top +
		max * 1.05 +
		4 +
		12.8 * (lines(c.cap) + (c.sub ? lines(c.sub) : 0));
	const y1 = (top - 4 - Y0) / S;
	const y2 = (bottom + 4 - Y0) / S;
	let ext = 0;

	for (let i = 0; i < HALF.length - 1; i++) {
		const [ax, ay] = HALF[i];
		const [bx, by] = HALF[i + 1];

		for (let t = 0; t <= 1; t += 0.1) {
			const py = ay + (by - ay) * t;

			if (py >= y1 && py <= y2) {
				ext = Math.max(ext, ax + (bx - ax) * t);
			}
		}
	}

	const off = Math.round(S * ext + 18);

	return c.side === "R" ? X + off : X - off;
}

const widthAt = (text: string, size: number) =>
	size *
	[...text].reduce((w, ch) => w + (ch >= "0" && ch <= "9" ? 0.567 : 0.25), 0);

function spread(list: Item[]) {
	const n = list.length;

	if (!n) {
		return [];
	}

	const price = list.map((c) => {
		const s = SPOT[c.key];
		const wide = widthAt(fmt(c.value), s.max ?? 30);
		const at = new Float64Array(BOTTOM + 1);
		const shrink = new Float64Array(BOTTOM + 1);
		const usual = Math.max(
			14,
			hugging(c, s.near, edgeFor({ ...c, y: s.near })),
		);

		for (let y = TOP; y <= BOTTOM; y++) {
			const edge = edgeFor({ ...c, y });
			const room = c.side === "R" ? W - MARGIN - edge : edge - MARGIN;
			const avoid = s.avoid && y > s.avoid[0] && y < s.avoid[1] ? 5 : 0;

			shrink[y] = Math.max(0, 1 - room / wide);
			at[y] =
				Math.max(0, s.win[0] - y, y - s.win[1]) / 50 +
				Math.max(0, hugging(c, y, edge) - usual) / 4 +
				avoid;
		}

		let least = 1;

		for (
			let y = Math.max(TOP, s.win[0]);
			y <= Math.min(BOTTOM, s.win[1]);
			y++
		) {
			least = Math.min(least, shrink[y]);
		}

		for (let y = TOP; y <= BOTTOM; y++) {
			const more = shrink[y] - least;

			at[y] +=
				3 * Math.max(0, more - 0.05) + 40 * Math.max(0, more - 0.1);
		}

		return at;
	});
	const score = (y: number[]) => {
		let lo = Number.POSITIVE_INFINITY;
		let hi = 0;
		let cost = 0;

		for (let i = 1; i < n; i++) {
			const d = y[i] - y[i - 1];

			lo = Math.min(lo, d);
			hi = Math.max(hi, d);
		}

		if (n > 1 && lo < MIN_GAP) {
			cost += 10 + (MIN_GAP - lo) / 4;
		}

		for (let i = 0; i < n; i++) {
			cost += price[i][y[i]];
		}

		return (n > 1 ? hi / Math.max(1, lo) : 1) + cost;
	};
	let best: { y: number[]; rank: number; room: number; off: number } | null =
		null;

	for (const held of [false, true]) {
		for (let g = n > 1 ? BOTTOM - TOP : 0; g >= (n > 1 ? 40 : 0); g -= 2) {
			for (let y0 = TOP - 120; y0 <= BOTTOM; y0 += 2) {
				const y = list.map((c, i) => {
					const [lo, hi] = SPOT[c.key].win;
					const v = y0 + i * g;

					return Math.min(
						BOTTOM,
						Math.max(TOP, held ? Math.min(hi, Math.max(lo, v)) : v),
					);
				});
				let off = 0;
				let lo = Number.POSITIVE_INFINITY;

				for (let i = 0; i < n; i++) {
					off += Math.abs(y[i] - SPOT[list[i].key].near);
				}

				for (let i = 1; i < n; i++) {
					lo = Math.min(lo, y[i] - y[i - 1]);
				}

				const rank = Math.round(score(y) * 20);
				const room = n > 1 ? Math.min(lo, CAP) : 0;

				if (
					!best ||
					rank < best.rank ||
					(rank === best.rank &&
						(room > best.room ||
							(room === best.room && off < best.off)))
				) {
					best = { y, rank, room, off };
				}
			}
		}
	}

	const y = best ? best.y : list.map((c) => SPOT[c.key].near);
	let now = score(y);

	for (let pass = 0, moved = true; moved && pass < 200; pass++) {
		moved = false;

		for (let i = 0; i < n; i++) {
			for (const d of [-4, -2, -1, 1, 2, 4]) {
				const v = y[i] + d;

				if (v < TOP || v > BOTTOM) {
					continue;
				}

				const was = y[i];

				y[i] = v;

				const next = score(y);

				if (next < now - 1e-6) {
					now = next;
					moved = true;
				} else {
					y[i] = was;
				}
			}
		}
	}

	return y;
}

function callouts(d: Year): Callout[] {
	const f = figures(d);
	const top = d.workouts.top[0];
	const moved = top ? MOVED[top.name.split(" ")[0].toLowerCase()] : undefined;
	const list: Item[] = [];
	const add = (key: Key, value: number, cap: string, sub = "") => {
		list.push({ key, value, cap, sub, side: "R", y: 0, edge: 0 });
	};

	if (f.sleep) {
		add("sleep", f.sleep, plural(f.sleep, "hour asleep", "hours asleep"));
	}

	if (f.workouts) {
		add(
			"workouts",
			f.workouts,
			plural(f.workouts, "workout", "workouts"),
			moved && top && (top.km ?? 0) >= 1
				? `${fmt(top.km ?? 0)}\u00a0km ${moved}`
				: "",
		);
	}

	if (f.heart) {
		add("heart", f.heart, "bpm at rest");
	}

	if (f.water) {
		add(
			"water",
			f.water,
			plural(f.water, "litre of water", "litres of water"),
		);
	}

	if (f.calories) {
		add("calories", f.calories, "calories burned");
	}

	if (f.steps) {
		add(
			"steps",
			f.steps,
			plural(f.steps, "step", "steps"),
			d.steps.distanceKm > 0 ? `${fmt(d.steps.distanceKm)}\u00a0km` : "",
		);
	}

	if (f.active) {
		add("active", f.active, plural(f.active, "active day", "active days"));
	}

	if (list.length === 7) {
		for (const c of list) {
			Object.assign(c, DRAWN[c.key]);
		}
	} else {
		const h = Math.max(
			0,
			list.findIndex((c) => c.key === "heart"),
		);

		list.forEach((c, i) => {
			c.side = (i - h) % 2 === 0 ? "R" : "L";
		});

		const ys = spread(list);

		list.forEach((c, i) => {
			c.y = ys[i];
			c.edge = edgeFor(c);
		});
	}

	return list.map((c) => {
		const s = SPOT[c.key];
		const right = c.side === "R";

		return {
			...c,
			at:
				list.length === 7
					? [right ? s.at[0] : -s.at[0], s.at[1]]
					: anchorFor(c, c.y),
			room: right ? W - MARGIN - c.edge : c.edge - MARGIN,
			max: s.max ?? 30,
		};
	});
}

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

type Box = { x: number; y: number; w: number; h: number };

type Call = {
	right: boolean;
	heart: boolean;
	value: number;
	open: number;
	draw: number;
	rise: number;
	px: number;
	py: number;
	lead: SkPath;
	leadLen: number;
	leadPaint: SkPaint;
	ink: SkPaint;
	edge: number;
	top: number;
	digits: Digits;
	cap: Text;
	sub: Text | null;
	textX: number;
	capY: number;
	subY: number;
	box: Box;
};

type Month = { ch: string; x: number; y: number };

type Base = ReturnType<typeof makeScene>;

type Scene = Base & { final: SkImage | null };

function ringOf(d: Year, calls: Callout[]) {
	const { cx, cy, r } = RING;
	const n = isLeap(d.year) ? 366 : 365;
	const perDay = (a: number[]) =>
		Array.from({ length: n }, (_, i) => Math.max(a[i] || 0, 0));
	const daily = perDay(d.steps.daily);
	const nights = perDay(d.sleep.nightly);
	const lengths = [
		31,
		n === 366 ? 29 : 28,
		31,
		30,
		31,
		30,
		31,
		31,
		30,
		31,
		30,
		31,
	];
	const starts = lengths.map((_, m) => sum(lengths.slice(0, m)));
	const callOf = (key: Key) => calls.findIndex((c) => c.key === key);
	const xy = (i: number, rad: number): [number, number] => {
		const a = (i / n) * 2 * Math.PI - Math.PI / 2;

		return [cx + Math.cos(a) * rad, cy + Math.sin(a) * rad];
	};
	const seg = (i: number, r0: number, r1: number) => {
		const [x0, y0] = xy(i, r0);
		const [x1, y1] = xy(i, r1);

		return `M${x0} ${y0}L${x1} ${y1}`;
	};
	const any = (i: number) => daily[i] > 0 || nights[i] > 0;
	let first = 0;
	let last = n - 1;

	while (first < n - 1 && !any(first)) {
		first++;
	}

	while (last > 0 && !any(last)) {
		last--;
	}

	if (!any(last)) {
		first = 0;
		last = n - 1;
	}

	let days = "";
	let hits = "";
	let peak = "";
	let dot: [number, number] | null = null;
	const steps = callOf("steps");

	if (steps >= 0) {
		const on = daily.filter((v) => v > 0).sort((a, b) => a - b);
		const top = on[Math.floor(on.length * 0.97)] || on[on.length - 1] || 1;
		const goal = d.streak.goal || 8000;
		const tick = (v: number, i: number) =>
			seg(i, r, r + 2.2 + 9.5 * Math.min(1, v / top));

		daily.forEach((v, i) => {
			if (!v) {
				return;
			}

			if (v >= goal) {
				hits += tick(v, i);
			} else {
				days += tick(v, i);
			}
		});

		const best = daily.indexOf(Math.max(...daily));

		if (daily[best] > 0) {
			dot = xy(best + 0.5, r + 16.5);
		}

		const sums = starts.map((s0, m) =>
			sum(daily.slice(s0, s0 + lengths[m])),
		);
		const m = sums.indexOf(Math.max(...sums));

		if (sums[m] > 0) {
			peak = daily
				.slice(starts[m], starts[m] + lengths[m])
				.map((v, k) => (v ? tick(v, starts[m] + k) : ""))
				.join("");
		}
	}

	const bounds = starts.map((s0) => seg(s0, r - 7, r + 14)).join("");

	return {
		n,
		lengths,
		starts,
		days,
		hits,
		peak,
		dot,
		dayOne: xy(first + 0.5, r + 16.5),
		bounds,
		frac: (last + 1) / n,
		steps,
	};
}

function monthsOf(n: number, lengths: number[], boxes: Box[]) {
	const { cx, cy, r } = RING;
	const rad = r + 23;
	const out: Month[] = [];
	let start = 0;

	"JFMAMJJASOND".split("").forEach((ch, m) => {
		const mid = start + lengths[m] / 2;

		start += lengths[m];

		const a = (mid / n) * 2 * Math.PI - Math.PI / 2;
		const x = cx + Math.cos(a) * rad;
		const y = cy + Math.sin(a) * rad;
		const fy = (y - Y0) / S;
		let ext = 0;

		for (let i = 0; i < HALF.length - 1; i++) {
			const [ax, ay] = HALF[i];
			const [bx, by] = HALF[i + 1];

			for (let t = 0; t <= 1; t += 0.1) {
				if (Math.abs(ay + (by - ay) * t - fy) <= 8 / S) {
					ext = Math.max(ext, ax + (bx - ax) * t);
				}
			}
		}

		const hit = boxes.some(
			(b) =>
				x > b.x - 6 - 4 &&
				x < b.x + b.w + 6 + 4 &&
				y > b.y - 6 - 4 &&
				y < b.y + b.h + 16 + 4,
		);

		if (Math.abs(x - X) > S * ext + 14 && !hit) {
			out.push({ ch, x, y });
		}
	});

	return out;
}

function butt(color: string, width: number, alpha: number) {
	const p = stroke(color, width);

	p.setStrokeCap(StrokeCap.Butt);
	p.setAlphaf(alpha);

	return p;
}

function hole(width: number) {
	const p = fill("#000000");

	p.setBlendMode(BlendMode.DstOut);

	if (width > 0) {
		p.setStyle(PaintStyle.Stroke);
		p.setStrokeWidth(width);
		p.setStrokeCap(StrokeCap.Round);
		p.setStrokeJoin(StrokeJoin.Miter);
	}

	return p;
}

function keepOut(silhouette: SkPath) {
	const edge = Skia.Path.Stroke(silhouette, {
		width: 16 / S,
		join: StrokeJoin.Round,
	});
	const both = edge
		? Skia.Path.MakeFromOp(silhouette, edge, PathOp.Union)
		: null;

	return Skia.PathBuilder.Make()
		.addPath(both ?? silhouette, Skia.Matrix().translate(X, Y0).scale(S, S))
		.detach();
}

function ticksImage(
	days: SkPath,
	hits: SkPath,
	dot: [number, number] | null,
	fg: string,
	density: number,
) {
	const k = Math.min(3, Math.max(1, density));
	const surface = Skia.Surface.Make(
		Math.ceil(ART.w * k),
		Math.ceil(ART.h * k),
	);

	if (!surface) {
		return null;
	}

	const canvas = surface.getCanvas();
	const ball = fill(fg);

	ball.setAlphaf(0.45);
	canvas.scale(k, k);
	canvas.translate(-ART.x, -ART.y);
	canvas.drawPath(days, butt(fg, 0.7, 0.17));
	canvas.drawPath(hits, butt(fg, 0.8, 0.34));

	if (dot) {
		canvas.drawCircle(dot[0], dot[1], 1.4, ball);
	}

	surface.flush();

	return surface.makeImageSnapshot();
}

function makeScene({ data, fonts, theme, density }: BuildContext) {
	const list = callouts(data);
	const ring = ringOf(data, list);
	const n = list.length;
	const capT = CALLS + n * EVERY + 0.15;

	const numStyle = (size: number, color: string) => ({
		face: "display" as const,
		size,
		weight: 500,
		spacing: -0.02,
		height: 1.05,
		tabular: true,
		color,
	});
	const capStyle = (
		color: string,
		right: boolean,
		width: number,
		alpha: number,
	) => ({
		face: "mono" as const,
		size: 9.5,
		weight: 400,
		spacing: 0.12,
		height: 1.35,
		upper: true,
		color: tint(color, alpha),
		align: right ? ("left" as const) : ("right" as const),
		width,
	});
	const wraps = (text: string, style: ReturnType<typeof capStyle>) =>
		makeText(fonts, text, { ...style, width: undefined }).w > style.width;

	const calls: Call[] = list.map((c, i) => {
		const right = c.side === "R";
		const dir = right ? 1 : -1;
		const [px, py] = toPage(c.at);
		const tail = c.edge - dir * 6;
		const knee =
			dir > 0 ? Math.max(tail - 16, px) : Math.min(tail + 16, px);
		const len = Math.hypot(knee - px, c.y - py) + Math.abs(tail - knee);
		const draw = Math.min(0.9, Math.max(0.3, len / 170));
		const lead = Skia.PathBuilder.Make()
			.moveTo(px, py)
			.lineTo(knee, c.y)
			.lineTo(tail, c.y)
			.detach();
		const color = INKS[c.key];
		const text = fmt(c.value);
		let size = c.max;

		for (let k = 0; k < 3; k++) {
			const w = makeText(fonts, text, numStyle(size, color)).w;

			if (w <= c.room) {
				break;
			}

			size = Math.floor(size * (c.room / w) * 4) / 4;
		}

		const digits = makeDigits(fonts, numStyle(size, color));
		const nW = numberWidth(digits, text);
		const width = Math.min(92, c.room);
		const capS = capStyle(color, right, width, 0.72);
		const subS = capStyle(color, right, width, 0.576);
		const cap = makeText(fonts, c.cap, capS);
		const sub = c.sub ? makeText(fonts, c.sub, subS) : null;
		const capW = wraps(c.cap, capS) ? width : cap.w;
		const subW = sub ? (wraps(c.sub, subS) ? width : sub.w) : 0;
		const top = c.y - size * 0.58;
		const capY = top + 1.05 * size + 4;
		const h = 1.05 * size + 4 + cap.h + (sub ? sub.h : 0);
		const w = Math.max(nW, capW, subW);
		const leadPaint = stroke(color, 0.8);

		leadPaint.setStrokeCap(StrokeCap.Butt);
		leadPaint.setAlphaf(0.85);

		return {
			right,
			heart: c.key === "heart",
			value: c.value,
			open: CALLS + i * EVERY,
			draw,
			rise: Math.max(0.3, draw * 0.55),
			px,
			py,
			lead,
			leadLen: len,
			leadPaint,
			ink: fill(color),
			edge: c.edge,
			top,
			digits,
			cap,
			sub,
			textX: right ? c.edge : c.edge - width,
			capY,
			subY: capY + cap.h,
			box: { x: right ? c.edge : c.edge - w, y: top, w, h },
		};
	});

	const months = monthsOf(
		ring.n,
		ring.lengths,
		calls.map((c) => c.box),
	);

	const head400 = {
		face: "display" as const,
		size: HEAD.size,
		weight: 400,
		spacing: -0.01,
		height: 1.2,
		color: theme.fg,
	};
	const your = makeText(fonts, "Your", {
		...head400,
		weight: 300,
		italic: true,
		color: theme.muted,
	});
	const space =
		makeText(fonts, "x x", head400).w - 2 * makeText(fonts, "x", head400).w;
	const yearDigits = Array.from({ length: 10 }, (_, k) =>
		makeText(fonts, String(k), {
			...head400,
			weight: 600,
			tabular: true,
		}),
	);
	const yearStr = String(data.year);
	const year = [...yearStr].map(Number);
	const cols = year.map((v) => yearDigits[v].w);
	const colX = cols.map((_, i) => sum(cols.slice(0, i)));
	const yearW = sum(cols);
	const total = your.w + space + yearW;
	const yourX = safe.x + (safe.w - total) / 2;
	const yearX = yourX + your.w + space;
	const rowH = 1.2 * HEAD.size;

	const fig = makeText(fonts, `Fig. ${data.year}`, {
		face: "mono",
		size: 10,
		weight: 400,
		spacing: 0.2,
		upper: true,
		height: 1.3,
		color: theme.muted,
		align: "center",
		width: safe.w,
	});
	const figW = makeText(fonts, `Fig. ${data.year}`, {
		face: "mono",
		size: 10,
		weight: 400,
		spacing: 0.2,
		upper: true,
		height: 1.3,
		color: theme.muted,
	}).w;
	const type = verdictFor(data).type;
	const vStyle = (size: number, text: string) =>
		makeText(fonts, text, {
			face: "display",
			size,
			weight: 500,
			italic: true,
			spacing: -0.015,
			height: 1.05,
			color: ink.oxblood,
			align: "center",
			width: safe.w,
		});
	const oneLine = (size: number, text: string) =>
		makeText(fonts, text, {
			face: "display",
			size,
			weight: 500,
			italic: true,
			spacing: -0.015,
			height: 1.05,
			color: ink.oxblood,
		}).w;
	let vSize = VERDICT;
	let vText = type;
	const vw0 = oneLine(VERDICT, type);

	if (vw0 > safe.w) {
		vSize = Math.max(22, Math.floor(VERDICT * (safe.w / vw0) * 4) / 4);
	}

	let spanW = oneLine(vSize, type);

	if (spanW > safe.w) {
		const words = type.split(" ");
		let bestCut = 1;
		let bestW = Number.POSITIVE_INFINITY;

		for (let k = 1; k < words.length; k++) {
			const w = Math.max(
				oneLine(vSize, words.slice(0, k).join(" ")),
				oneLine(vSize, words.slice(k).join(" ")),
			);

			if (w < bestW) {
				bestW = w;
				bestCut = k;
			}
		}

		vText = `${words.slice(0, bestCut).join(" ")}\n${words.slice(bestCut).join(" ")}`;
		spanW = bestW;
	}

	const verdict = vStyle(vSize, vText);
	const vTop = CAPTION.top + CAPTION.fig + CAPTION.gap;
	const vH = verdict.h + 0.1 * vSize;
	const vw = Math.max(spanW, figW);

	const silhouette = svg(silhouetteD());
	const right = svg(smoothD(HALF));
	const left = svg(smoothD(mirror(HALF)));
	const inner = svg(
		INNER.map((p) => smoothD(p) + smoothD(mirror(p))).join(""),
	);
	const centre = CENTRE.map(svg);
	const figureHole = keepOut(silhouette);
	const pageSilhouette = Skia.PathBuilder.Make()
		.addPath(silhouette, Skia.Matrix().translate(X, Y0).scale(S, S))
		.detach();

	const waterOn = list.findIndex((c) => c.key === "water");
	const lines = Skia.PathBuilder.Make();

	for (let k = 0; 0.6 + 3.6 * k <= LEVEL + 3 + S * 320; k++) {
		const y = 0.6 + 3.6 * k;

		if (y >= LEVEL + 3) {
			lines.moveTo(100, y).lineTo(290, y);
		}
	}

	const wave = svg(
		`M0 ${LEVEL}Q50 ${LEVEL - 2.5} 100 ${LEVEL}T200 ${LEVEL}T300 ${LEVEL}T400 ${LEVEL}`,
	);

	const yearMask = Skia.Paint();

	yearMask.setBlendMode(BlendMode.DstIn);
	yearMask.setShader(
		Skia.Shader.MakeLinearGradient(
			{ x: 0, y: HEAD.top },
			{ x: 0, y: HEAD.top + rowH },
			[
				Skia.Color("transparent"),
				Skia.Color("transparent"),
				Skia.Color("black"),
				Skia.Color("black"),
				Skia.Color("transparent"),
				Skia.Color("transparent"),
			],
			[0, 0.08 / 1.2, 0.3 / 1.2, 0.94 / 1.2, 1.14 / 1.2, 1],
			TileMode.Clamp,
		),
	);

	const monthFont = makeFont(fonts, "mono", 5.5, 500);
	const metrics = monthFont.getMetrics();
	const central = (-metrics.ascent - metrics.descent) / 2;

	const tickDays = svg(ring.days);
	const tickHits = svg(ring.hits);
	const peak = ring.peak ? svg(ring.peak) : null;

	const hh = {
		x: W / 2 - (your.w + yearW + 8) / 2 - 4,
		y: HEAD.top - 2,
		w: your.w + yearW + 16,
		h: rowH + 18,
	};
	const vh = {
		x: W / 2 - vw / 2 - 12,
		y: CAPTION.top - 4,
		w: vw + 24,
		h: CAPTION.fig + CAPTION.gap + vH + 8,
	};

	const handPaint = butt(theme.fg, 0.7, 0.5);
	const settled = Math.max(
		1.03,
		FIGURE.at + FIGURE.dur,
		capT,
		...calls.map((c) => c.open + Math.max(0.25, c.draw)),
		ring.steps >= 0 ? CALLS + ring.steps * EVERY + 1 : 0,
	);

	return {
		calls,
		capT,
		months: months.map((m) => ({
			ch: m.ch,
			x: m.x - monthFont.measureText(m.ch).width / 2,
			y: m.y + central,
		})),
		monthFont,
		frac: ring.frac,
		end: ring.frac * 360,
		dayOne: ring.dayOne,
		bounds: svg(ring.bounds),
		ticks: ticksImage(tickDays, tickHits, ring.dot, theme.fg, density),
		peak,
		peakAt: ring.steps >= 0 ? CALLS + ring.steps * EVERY : 0,
		hh,
		vh,
		vFoot: vTop + 18,
		settled,
		keepOut: figureHole,
		pageSilhouette,
		right,
		rightLen: lengthOf(right),
		left,
		leftLen: lengthOf(left),
		inner,
		innerLen: lengthOf(inner),
		centre,
		centreLen: centre.map(lengthOf),
		hatch: svg(hatching()),
		heartPath: svg(HEART),
		water: waterOn >= 0,
		waterAt: waterOn >= 0 ? CALLS + waterOn * EVERY : 0,
		lines: lines.detach(),
		wave,
		your,
		yourX,
		yearX,
		yearW,
		cols,
		colX,
		yearDigits,
		year,
		yearRest: Math.max(
			AT.head + AT.headDur,
			AT.open + 0.12 + (yearStr.length - 1) * 0.09 + 1.05,
		),
		fig,
		verdict,
		vTop,
		vH,
		paint: {
			layer: Skia.Paint(),
			image: Skia.Paint(),
			yearMask,
			bounds: butt(theme.fg, 0.5, 0.24),
			month: fill(theme.fg),
			one: (() => {
				const p = stroke(theme.fg, 0.6);

				p.setAlphaf(0.45);

				return p;
			})(),
			peak: butt(theme.fg, 0.8, 0.3),
			hand: handPaint,
			handDot: fill(theme.fg),
			hole: hole(0),
			leadHole: hole(14),
			contour: stroke(theme.fg, 1.35),
			inner: (() => {
				const p = stroke(theme.fg, 0.8);

				p.setAlphaf(0.55);

				return p;
			})(),
			hatch: stroke(theme.fg, 0.6),
			wash: (() => {
				const p = fill(ink.teal);

				p.setAlphaf(0.05);

				return p;
			})(),
			lines: butt(ink.teal, 0.55, 0.26),
			wave: butt(ink.teal, 1, 0.7),
			paper: fill(paper.base),
		},
	};
}

function build(ctx: BuildContext): Scene {
	const base = makeScene(ctx);

	return { ...base, final: finalImage(base, ctx.density) };
}

function finalImage(s: Base, density: number) {
	const k = Math.min(3, Math.max(1, density));
	const surface = Skia.Surface.Make(
		Math.ceil(ART.w * k),
		Math.ceil(ART.h * k),
	);

	if (!surface) {
		return null;
	}

	const canvas = surface.getCanvas();

	canvas.scale(k, k);
	canvas.translate(-ART.x, -ART.y);
	drawRing(canvas, 1000, s);
	surface.flush();

	return surface.makeImageSnapshot();
}

const ART_RECT: SkRect = { x: ART.x, y: ART.y, width: ART.w, height: ART.h };

function dashed(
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

function drawRing(canvas: SkCanvas, t: number, s: Base) {
	"worklet";

	const { cx, cy, r } = RING;
	const P = s.paint;

	canvas.saveLayer(undefined, ART_RECT);

	const dial = cssEase(phase(t, 0.05, 0.5));

	if (dial > 0) {
		P.bounds.setAlphaf(0.24 * dial);
		canvas.drawPath(s.bounds, P.bounds);
		P.month.setAlphaf(0.4 * dial);

		for (let i = 0; i < s.months.length; i++) {
			const m = s.months[i];

			canvas.drawText(m.ch, m.x, m.y, P.month, s.monthFont);
		}
	}

	const sweep = s.frac * bezier(0.45, 0.05, 0.35, 1, phase(t, 0.33, 0.7));

	if (sweep > 0) {
		canvas.save();

		if (sweep < 0.9999) {
			const R = r + 30;
			const wedge = Skia.PathBuilder.Make()
				.moveTo(cx, cy)
				.arcToOval(
					{ x: cx - R, y: cy - R, width: 2 * R, height: 2 * R },
					-90,
					360 * sweep,
					false,
				)
				.close()
				.detach();

			canvas.clipPath(wedge, ClipOp.Intersect, true);
		}

		if (s.ticks) {
			const grow =
				(r + 21) *
				lerp(
					(r + 2.3) / (r + 21),
					1,
					camera(phase(t, FIGURE.at, FIGURE.dur)),
				);

			canvas.save();
			canvas.clipRRect(
				{
					rect: {
						x: cx - grow,
						y: cy - grow,
						width: 2 * grow,
						height: 2 * grow,
					},
					rx: grow,
					ry: grow,
				},
				ClipOp.Intersect,
				true,
			);
			canvas.drawImageRectOptions(
				s.ticks,
				{
					x: 0,
					y: 0,
					width: s.ticks.width(),
					height: s.ticks.height(),
				},
				ART_RECT,
				FilterMode.Linear,
				MipmapMode.None,
				null,
			);
			canvas.restore();
		}

		canvas.drawCircle(s.dayOne[0], s.dayOne[1], 1.7, P.one);
		canvas.restore();
	}

	if (s.peak) {
		const a = cssEase(phase(t, s.peakAt + 0.2, 0.8));

		if (a > 0) {
			P.peak.setAlphaf(0.3 * a);
			canvas.drawPath(s.peak, P.peak);
		}
	}

	const hand = cssEase(phase(t, 0, 0.25));

	if (hand > 0) {
		const angle =
			s.end * (1 - bezier(0.5, 0, 0.4, 1, phase(t, 0.03, 0.3))) +
			s.end * bezier(0.45, 0.05, 0.35, 1, phase(t, 0.33, 0.7));

		canvas.save();
		canvas.rotate(angle, cx, cy);
		P.hand.setAlphaf(0.5 * hand);
		canvas.drawLine(cx, cy - r + 9, cx, cy - r - 19, P.hand);
		P.handDot.setAlphaf(0.5 * hand);
		canvas.drawCircle(cx, cy - r - 21, 1.5, P.handDot);
		canvas.restore();
	}

	canvas.drawPath(s.keepOut, P.hole);

	const c = camera(phase(t, AT.head, AT.headDur));
	const k = lerp(HEAD.scale, 1, c);

	canvas.save();
	canvas.translate(X, HEAD_MID + HEAD.lift * (1 - c));
	canvas.scale(k, k);
	canvas.translate(-X, -HEAD_MID);
	canvas.drawRect(
		{ x: s.hh.x, y: s.hh.y, width: s.hh.w, height: s.hh.h },
		P.hole,
	);
	canvas.restore();

	for (let i = 0; i < s.calls.length; i++) {
		const call = s.calls[i];

		if (t < call.open) {
			continue;
		}

		const a = cssEase(phase(t, call.open, 0.25));
		const b = call.box;

		P.hole.setAlphaf(a);
		canvas.drawRect(
			{ x: b.x - 8, y: b.y - 8, width: b.w + 16, height: b.h + 22 },
			P.hole,
		);
		P.hole.setAlphaf(1);
		dashed(
			canvas,
			call.lead,
			call.leadLen,
			settle(phase(t, call.open, call.draw)),
			P.leadHole,
		);
	}

	const part = settle(phase(t, s.capT - 0.35, 0.35));

	if (part > 0) {
		canvas.save();
		canvas.translate(X, 0);
		canvas.scale(part, 1);
		canvas.translate(-X, 0);
		canvas.drawRect(
			{ x: s.vh.x, y: s.vh.y, width: s.vh.w, height: s.vh.h },
			P.hole,
		);
		canvas.restore();
	}

	canvas.restore();
}

function drawBackground(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	if (s.final && t >= s.settled) {
		canvas.drawImageRectOptions(
			s.final,
			{ x: 0, y: 0, width: s.final.width(), height: s.final.height() },
			ART_RECT,
			FilterMode.Linear,
			MipmapMode.None,
			null,
		);

		return;
	}

	drawRing(canvas, t, s);
}

function drawWater(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	if (!s.water) {
		return;
	}

	const p = settle(phase(t, s.waterAt + 0.2, 1.6));

	if (p <= 0) {
		return;
	}

	canvas.save();
	canvas.clipPath(s.pageSilhouette, ClipOp.Intersect, true);
	canvas.translate(0, 300 * (1 - p));
	canvas.drawRect(
		{ x: 0, y: LEVEL, width: W, height: S * 320 },
		s.paint.wash,
	);
	canvas.drawPath(s.lines, s.paint.lines);
	canvas.drawPath(s.wave, s.paint.wave);
	canvas.restore();
}

function drawFigure(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	const body = camera(phase(t, FIGURE.at, FIGURE.dur));

	if (body <= 0) {
		return;
	}

	const P = s.paint;

	canvas.save();
	canvas.translate(X, Y0);
	canvas.scale(S, S);

	const hatch = cssEase(phase(t, FIGURE.at + 1.5, 1));

	if (hatch > 0) {
		P.hatch.setAlphaf(0.32 * hatch);
		canvas.drawPath(s.hatch, P.hatch);
	}

	dashed(canvas, s.right, s.rightLen, body, P.contour);
	dashed(canvas, s.left, s.leftLen, body, P.contour);

	const inner = settle(phase(t, FIGURE.at + 1.2, 0.9));

	dashed(canvas, s.inner, s.innerLen, inner, P.inner);

	for (let i = 0; i < s.centre.length; i++) {
		dashed(canvas, s.centre[i], s.centreLen[i], inner, P.inner);
	}

	canvas.restore();
}

function beat(t: number, start: number) {
	"worklet";

	const u = ((t - start) % 1.1) / 1.1;

	if (u < 0.12) {
		return lerp(1, 1.28, cssEaseInOut(u / 0.12));
	}

	if (u < 0.26) {
		return lerp(1.28, 1.12, cssEaseInOut((u - 0.12) / 0.14));
	}

	if (u < 0.4) {
		return lerp(1.12, 1, cssEaseInOut((u - 0.26) / 0.14));
	}

	return 1;
}

function drawCalls(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	for (let i = 0; i < s.calls.length; i++) {
		const c = s.calls[i];

		if (t < c.open) {
			continue;
		}

		dashed(
			canvas,
			c.lead,
			c.leadLen,
			settle(phase(t, c.open + 0.08, c.draw)),
			c.leadPaint,
		);

		const pop = spring(phase(t, c.open, 0.45));
		const k = c.heart && t >= c.open + 0.6 ? beat(t, c.open + 0.6) : pop;

		if (k <= 0) {
			continue;
		}

		if (c.heart) {
			canvas.save();
			canvas.translate(c.px, c.py);
			canvas.scale(k, k);
			canvas.drawPath(s.heartPath, c.ink);
			canvas.restore();
			continue;
		}

		canvas.drawCircle(c.px, c.py, 3.1 * k, s.paint.paper);
		canvas.drawCircle(c.px, c.py, 2.4 * k, c.ink);
	}
}

function drawLabels(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	for (let i = 0; i < s.calls.length; i++) {
		const c = s.calls[i];
		const p = settle(phase(t, c.open + c.rise, 0.7));

		if (p <= 0) {
			continue;
		}

		const dy = 14 * (1 - p);
		const str = fmt(c.value * outQuart(phase(t, c.open + 0.3, 1.1)));
		const b = c.box;

		faded(
			canvas,
			p,
			() => {
				drawNumber(
					canvas,
					c.digits,
					str,
					c.right ? c.edge : c.edge - numberWidth(c.digits, str),
					c.top + dy,
				);
				c.cap.p.paint(canvas, c.textX, c.capY + dy);

				if (c.sub) {
					c.sub.p.paint(canvas, c.textX, c.subY + dy);
				}
			},
			{ x: b.x - 8, y: b.y + dy - 8, width: b.w + 16, height: b.h + 16 },
		);
	}
}

function drawHead(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	if (t < AT.open) {
		return;
	}

	const c = camera(phase(t, AT.head, AT.headDur));
	const k = lerp(HEAD.scale, 1, c);
	const rowH = 1.2 * HEAD.size;

	canvas.save();
	canvas.translate(X, HEAD_MID + HEAD.lift * (1 - c));
	canvas.scale(k, k);
	canvas.translate(-X, -HEAD_MID);

	const rise = settle(phase(t, AT.open, 0.8));

	faded(
		canvas,
		rise,
		() => {
			s.your.p.paint(canvas, s.yourX, HEAD.top + 14 * (1 - rise));
		},
		{
			x: s.yourX - 8,
			y: HEAD.top - 8,
			width: s.your.w + 16,
			height: rowH + 30,
		},
	);

	const fade = cssEase(phase(t, AT.open + 0.12, 0.3));

	if (fade <= 0) {
		canvas.restore();

		return;
	}

	if (t >= s.yearRest) {
		for (let i = 0; i < s.year.length; i++) {
			s.yearDigits[s.year[i]].p.paint(
				canvas,
				s.yearX + s.colX[i],
				HEAD.top,
			);
		}

		canvas.restore();

		return;
	}

	const rect = {
		x: s.yearX - 2,
		y: HEAD.top,
		width: s.yearW + 4,
		height: rowH,
	};

	s.paint.layer.setAlphaf(fade);
	canvas.saveLayer(s.paint.layer, rect);

	for (let i = 0; i < s.year.length; i++) {
		const n = 10 + s.year[i];
		const pos =
			n *
			bezier(0.2, 0.7, 0.2, 1, phase(t, AT.open + 0.12 + i * 0.09, 1.05));
		const k0 = Math.floor(pos);
		const frac = pos - k0;
		const x = s.yearX + s.colX[i];
		const w = s.cols[i];

		canvas.save();
		canvas.clipRect(
			{ x, y: HEAD.top, width: w, height: rowH },
			ClipOp.Intersect,
			true,
		);

		for (let j = 0; j < 2 && k0 + j <= n; j++) {
			const g = s.yearDigits[(k0 + j) % 10];

			g.p.paint(canvas, x + (w - g.w) / 2, HEAD.top + (j - frac) * rowH);
		}

		canvas.restore();
	}

	canvas.drawRect(rect, s.paint.yearMask);
	canvas.restore();
	canvas.restore();
}

function drawCaption(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	const fig = cssEase(phase(t, s.capT, 0.6));

	faded(
		canvas,
		fig,
		() => {
			s.fig.p.paint(canvas, safe.x, CAPTION.top);
		},
		{
			x: safe.x,
			y: CAPTION.top - 4,
			width: safe.w,
			height: CAPTION.fig + 8,
		},
	);

	const up = settle(phase(t, s.capT + 0.15, 0.9));

	if (up <= 0) {
		return;
	}

	canvas.save();
	canvas.clipRect(
		{ x: 0, y: s.vTop, width: W, height: s.vH },
		ClipOp.Intersect,
		true,
	);
	s.verdict.p.paint(canvas, safe.x, s.vTop + 1.1 * s.verdict.h * (1 - up));
	canvas.restore();
}

export const summary = defineSlide<Scene>({
	id: "summary",
	name: "Summary",
	ink: ink.black,
	theme: "paper",
	dur: 12,
	build,
	taps: (s) => [
		...s.calls.map((call) => ({ at: call.open + call.draw })),
		{ at: s.capT },
	],
	draw(canvas, t, s) {
		"worklet";

		drawBackground(canvas, t, s);
		drawWater(canvas, t, s);
		drawFigure(canvas, t, s);
		drawCalls(canvas, t, s);
		drawLabels(canvas, t, s);
		drawHead(canvas, t, s);
		drawCaption(canvas, t, s);
	},
});
