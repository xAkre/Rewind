import {
	BlendMode,
	ClipOp,
	FilterMode,
	MipmapMode,
	type SkCanvas,
	Skia,
	TileMode,
} from "@shopify/react-native-skia";
import { ink, tint } from "@/theme/ink";
import {
	camera,
	clamp,
	cssEase,
	inOutCubic,
	lerp,
	outCubic,
	phase,
	settle,
	smooth,
} from "../motion";
import { eraser, faded, fill, stroke } from "../paint";
import { seeded } from "../random";
import { type BuildContext, defineSlide, page, safe } from "../slide";
import { makeText, type Text, type TextStyle } from "../text";
import { makeLine, type Segment } from "../words";
import type { Year } from "../year";

const AMP = 54;
const FIRST = 40;
const MAX_V = 56;
const END = 364;
const SX0 = 4.4;
const SY0 = 2.3;
const FOLLOW = 236;
const Y0 = 619;
const Y1 = 563;
const T_PEN = 0.45;
const T_SPIN = 0.55;
const T0 = 1.15;
const A1 = 3.2;
const ACT = 2.7;
const RAMP = 0.5;
const PULL = 1.3;
const EASE = 0.6;
const HOLD = 2.6;
const BEAT_W = 19;

const HEAD = { y: safe.top + 36, size: 44, lh: 48.4, pad: 3.52 };
const L2Y = HEAD.y + HEAD.lh + HEAD.pad;
const NUM = { x: safe.x - 6, y: safe.top + 168, size: 212 };
const SUB = { bottom: page.h - safe.bottom - 30, size: 21, lh: 27.3 };
const TICK_Y = 589;
const CELL_PAD = 18;
const ROW_GAP = 22;
const PLATE = { x: 284, y: 222, k: 0.56, ox: -40, oy: 16 };
const LEVELS = 24;
const ROLL = [0.55, 0.7, 0.85];
const TURNS = [0, 1, 2];

type Seg = { text: string; em?: boolean };

const SLOTS: Record<string, Seg[]> = {
	avg: [{ text: "on" }, { text: "average", em: true }],
	rest: [{ text: "at" }, { text: "rest", em: true }],
	fast: [{ text: "at its" }, { text: "fastest", em: true }],
	slow: [{ text: "at its" }, { text: "slowest", em: true }],
};

type Kind = "lead" | "fast" | "slow" | "back";

type Act = {
	kind: Kind;
	value: number;
	start: number;
	date: string;
	during: string;
};

function readMonths(data: Year) {
	const raw = (data.heart?.restingMonthly ?? []).map((v) =>
		v == null || !Number.isFinite(v) || v <= 0 ? null : Math.round(v),
	);
	const first = raw.findIndex((v) => v != null);

	if (first < 0) {
		return null;
	}

	let last = raw.length - 1;

	while (last > first && raw[last] == null) {
		last--;
	}

	const vals: number[] = [];
	let filled = false;

	for (let i = first; i <= last; i++) {
		const v = raw[i];

		if (v != null) {
			vals.push(v);
			continue;
		}

		filled = true;

		let j = i + 1;

		while (raw[j] == null) {
			j++;
		}

		const prev = vals[vals.length - 1];

		vals.push(Math.round(lerp(prev, raw[j] as number, 1 / (j - i + 1))));
	}

	return {
		first,
		last,
		vals,
		filled,
		names: data.months.slice(first, last + 1),
	};
}

function leadOf(data: Year) {
	const average = data.heart?.average ?? 0;

	if (average > 0) {
		return { value: Math.round(average), slot: "avg" };
	}

	const year = readMonths(data);

	if (year) {
		return { value: year.vals[year.vals.length - 1], slot: "rest" };
	}

	return null;
}

function plan(data: Year) {
	const lead = leadOf(data) ?? { value: 60, slot: "avg" };
	const h = data.heart;
	const acts: Act[] = [
		{
			kind: "lead",
			value: lead.value,
			start: T_SPIN,
			date: "",
			during: "",
		},
	];
	let at = A1;
	const peak = Math.round(h?.peak?.value ?? 0);
	const low = Math.round(h?.lowest?.value ?? 0);

	if (peak > lead.value) {
		acts.push({
			kind: "fast",
			value: peak,
			start: at,
			date: h.peak.date ?? "",
			during: h.peak.during ?? "",
		});
		at += ACT;
	}

	if (low > 0 && low < lead.value) {
		acts.push({
			kind: "slow",
			value: low,
			start: at,
			date: h.lowest.date ?? "",
			during: h.lowest.during ?? "",
		});
		at += ACT;
	}

	if (acts.length > 1) {
		acts.push({
			kind: "back",
			value: lead.value,
			start: at,
			date: "",
			during: "",
		});
	}

	const pull = acts.length > 1 ? at + 0.3 : A1;
	const stop = pull + PULL - 0.05;

	return {
		lead,
		acts,
		pull,
		stop,
		sub: pull + PULL - 0.35,
		ease: stop - EASE,
	};
}

function tempo(acts: Act[], t: number) {
	let bpm = acts[0].value;

	for (let i = 1; i < acts.length; i++) {
		bpm = lerp(
			bpm,
			acts[i].value,
			smooth(clamp((t - acts[i].start) / RAMP)),
		);
	}

	return bpm;
}

function beatTimes(acts: Act[], until: number) {
	const times = [T0];
	const dt = 0.002;
	let beats = 0;

	for (let t = T0; t < until; t += dt) {
		beats += (tempo(acts, t) / 60) * dt;

		if (beats >= times.length) {
			times.push(t);
		}
	}

	return times;
}

function wave(
	out: [number, number][],
	x0: number,
	x1: number,
	h: number,
	peak: number,
) {
	for (let k = 1; k <= 12; k++) {
		const u = k / 12;
		const v = u < peak ? u / peak / 2 : 0.5 + (u - peak) / (1 - peak) / 2;

		out.push([x0 + (x1 - x0) * u, h * Math.sin(Math.PI * v) ** 2]);
	}
}

function trace(centres: number[]) {
	const pts: [number, number][] = [[-8, 0]];

	centres.forEach((c, i) => {
		const before = i > 0 ? c - centres[i - 1] : 1e9;
		const after = i < centres.length - 1 ? centres[i + 1] - c : 1e9;
		const f = Math.min(1, before / BEAT_W, after / BEAT_W);

		pts.push([c - 8 * f, 0]);
		wave(pts, c - 8 * f, c - 4.5 * f, 3.5, 0.5);
		pts.push(
			[c - 1.6 * f, 0],
			[c - 0.8 * f, -4],
			[c, AMP],
			[c + 1.1 * f, -13],
			[c + 2.5 * f, 0],
		);
		pts.push([c + 4 * f, 0]);
		wave(pts, c + 4 * f, c + 9.5 * f, 8, 0.42);
	});
	pts.push([END, 0]);

	return pts;
}

function heartPlate(rand: () => number) {
	type P = [number, number];
	const bez = (p0: P, p1: P, p2: P, p3: P, t: number): P => {
		const u = 1 - t;

		return [
			u * u * u * p0[0] +
				3 * u * u * t * p1[0] +
				3 * u * t * t * p2[0] +
				t * t * t * p3[0],
			u * u * u * p0[1] +
				3 * u * u * t * p1[1] +
				3 * u * t * t * p2[1] +
				t * t * t * p3[1],
		];
	};
	const f = (n: number) => n.toFixed(1);
	const out: { d: string; w: number; fill: boolean }[] = [];
	const add = (d: string, w = 1, isFill = false) => {
		out.push({ d, w, fill: isFill });
	};
	const ell = (cx: number, cy: number, rx: number, ry: number, rot = 0) => {
		const a = (rot * Math.PI) / 180;
		const ex = rx * Math.cos(a);
		const ey = rx * Math.sin(a);

		return `M${f(cx - ex)} ${f(cy - ey)} A${rx} ${ry} ${rot} 1 0 ${f(cx + ex)} ${f(cy + ey)} A${rx} ${ry} ${rot} 1 0 ${f(cx - ex)} ${f(cy - ey)} Z`;
	};
	const vessel = (
		p0: P,
		p1: P,
		p2: P,
		p3: P,
		w0: number,
		w1: number,
		weight = 1.1,
	) => {
		const L: P[] = [];
		const R: P[] = [];

		for (let i = 0; i <= 24; i++) {
			const t = i / 24;
			const p = bez(p0, p1, p2, p3, t);
			const q = bez(p0, p1, p2, p3, Math.min(1, t + 0.01));
			const r0 = bez(p0, p1, p2, p3, Math.max(0, t - 0.01));
			const dx = q[0] - r0[0];
			const dy = q[1] - r0[1];
			const len = Math.hypot(dx, dy) || 1;
			const nx = -dy / len;
			const ny = dx / len;
			const w = (w0 + (w1 - w0) * t) / 2;

			L.push([p[0] + nx * w, p[1] + ny * w]);
			R.push([p[0] - nx * w, p[1] - ny * w]);
		}

		const pts = [...L, ...R.reverse()];

		add(
			`M${pts.map((p) => p.map(f).join(" ")).join(" L")} Z`,
			weight,
			true,
		);

		for (let i = 3; i < 23; i += 1) {
			const a = L[i];
			const b = R[R.length - 1 - i];

			add(
				`M${f(a[0])} ${f(a[1])} L${f(a[0] + (b[0] - a[0]) * 0.28)} ${f(a[1] + (b[1] - a[1]) * 0.28)}`,
				0.45,
			);
		}

		const e = bez(p0, p1, p2, p3, 1);
		const g = bez(p0, p1, p2, p3, 0.98);
		const rot = (Math.atan2(e[1] - g[1], e[0] - g[0]) * 180) / Math.PI + 90;

		add(ell(e[0], e[1], w1 / 2, w1 * 0.17, rot), 0.9, true);
	};

	vessel([128, 40], [126, 24], [122, 8], [120, -8], 15, 13);
	vessel([154, 30], [155, 14], [156, 0], [157, -14], 11, 10);
	vessel([180, 30], [184, 16], [188, 2], [192, -10], 12, 11);
	add(
		"M112 112 C104 70 112 34 150 24 C184 16 212 28 222 60 L196 68 C190 50 174 43 158 49 C142 56 136 78 140 108 Z",
		1.3,
		true,
	);

	for (let s = 0.42; s < 0.95; s += 0.04) {
		const p = bez([140, 108], [136, 78], [142, 56], [158, 49], 1 - s);
		const q = bez([112, 112], [104, 70], [112, 34], [150, 24], 1 - s);

		add(
			`M${f(p[0])} ${f(p[1])} L${f(p[0] + (q[0] - p[0]) * 0.32)} ${f(p[1] + (q[1] - p[1]) * 0.32)}`,
			0.45,
		);
	}

	add(ell(209, 64, 13.5, 4.5, -15), 0.9, true);
	vessel([88, 104], [88, 80], [88, 52], [88, 28], 26, 24);
	vessel([72, 222], [72, 234], [71, 244], [71, 254], 24, 22);
	vessel([162, 122], [162, 104], [164, 88], [166, 70], 40, 34, 1.3);

	const start: P = [78, 100];
	const body: [P, P, P][] = [
		[
			[52, 108],
			[38, 140],
			[42, 178],
		],
		[
			[45, 205],
			[58, 222],
			[76, 232],
		],
		[
			[110, 258],
			[160, 290],
			[204, 304],
		],
		[
			[216, 307],
			[226, 300],
			[230, 288],
		],
		[
			[244, 248],
			[242, 190],
			[224, 150],
		],
		[
			[214, 130],
			[196, 118],
			[176, 116],
		],
		[
			[150, 114],
			[120, 112],
			[104, 104],
		],
		[
			[96, 100],
			[86, 98],
			[78, 100],
		],
	];

	add(
		`M${start.join(" ")}${body.map(([a, b, c]) => ` C${a.join(" ")} ${b.join(" ")} ${c.join(" ")}`).join("")} Z`,
		1.4,
		true,
	);

	const poly: P[] = [start];
	let prev = start;

	for (const [a, b, c] of body) {
		for (let i = 1; i <= 24; i++) {
			poly.push(bez(prev, a, b, c, i / 24));
		}

		prev = c;
	}

	const xs = poly.map((q) => q[0]);
	const ys = poly.map((q) => q[1]);
	const minX = Math.min(...xs);
	const maxX = Math.max(...xs);
	const minY = Math.min(...ys);
	const maxY = Math.max(...ys);
	const inside = (x: number, y: number) => {
		if (x < minX || x > maxX || y < minY || y > maxY) {
			return false;
		}

		let c = false;

		for (let i = 0, j = xs.length - 1; i < xs.length; j = i++) {
			const yi = ys[i];
			const yj = ys[j];

			if (
				yi > y !== yj > y &&
				x < ((xs[j] - xs[i]) * (y - yi)) / (yj - yi) + xs[i]
			) {
				c = !c;
			}
		}

		return c;
	};
	const hatch = (
		angle: number,
		gap: number,
		shade: (x: number, y: number) => number,
		thresh: number,
		w: number,
	) => {
		const a = (angle * Math.PI) / 180;
		const dx = Math.cos(a);
		const dy = Math.sin(a);
		const nx = -dy;
		const ny = dx;

		for (let o = -400; o <= 400; o += gap) {
			const cut = thresh + (rand() - 0.5) * 0.14;
			let seg: number[] | null = null;

			for (let s = -400; s <= 401; s += 1.5) {
				const x = 130 + nx * o + dx * s;
				const y = 160 + ny * o + dy * s;
				const on = s < 400 && shade(x, y) > cut && inside(x, y);

				if (on && !seg) {
					seg = [x, y, x, y];
				} else if (on && seg) {
					seg[2] = x;
					seg[3] = y;
				} else if (seg) {
					if (Math.hypot(seg[2] - seg[0], seg[3] - seg[1]) > 4) {
						add(
							`M${f(seg[0])} ${f(seg[1])} L${f(seg[2])} ${f(seg[3])}`,
							w,
						);
					}

					seg = null;
				}
			}
		}
	};
	const shade = (x: number, y: number) =>
		((x - 60) / 200) * 0.62 + ((y - 110) / 200) * 0.62;

	hatch(64, 3.8, shade, 0.58, 0.5);
	hatch(-26, 4.6, shade, 0.86, 0.45);
	hatch(64, 4.2, (x, y) => (x < 96 ? (y - 150) / 80 : 0), 0.4, 0.45);

	add("M150 124 C150 170 170 242 202 294", 1.2);
	add("M150 124 C170 126 194 128 214 142", 1);
	add("M116 112 C96 140 86 190 94 238", 1.2);

	for (const [t, dx, dy] of [
		[0.22, 24, 10],
		[0.42, -26, 20],
		[0.58, 22, 18],
		[0.76, -20, 12],
	]) {
		const p = bez([150, 124], [150, 170], [170, 242], [202, 294], t);

		add(
			`M${f(p[0])} ${f(p[1])} q${f(dx * 0.5)} ${f(dy * 0.15)} ${dx} ${dy}`,
			0.75,
		);
	}

	for (const [t, dx, dy] of [
		[0.35, 26, 16],
		[0.66, 22, 22],
	]) {
		const p = bez([116, 112], [96, 140], [86, 190], [94, 238], t);

		add(
			`M${f(p[0])} ${f(p[1])} q${f(dx * 0.5)} ${f(dy * 0.1)} ${dx} ${dy}`,
			0.75,
		);
	}

	add(
		"M80 106 C64 94 66 76 86 72 C104 70 116 86 120 102 C108 110 94 112 80 106 Z",
		1.15,
		true,
	);

	for (let i = 0; i < 6; i++) {
		add(
			`M${f(84 + i * 5)} ${f(104 - i * 0.2)} l${f(-1 - i * 0.3)} -6`,
			0.45,
		);
	}

	add(
		"M194 120 C202 102 222 98 232 110 C238 120 232 134 222 140 C212 132 204 126 194 120 Z",
		1.15,
		true,
	);

	for (let i = 0; i < 6; i++) {
		add(`M${f(222 + i * 2)} ${f(136 - i * 4)} l-6 -2`, 0.45);
	}

	return out;
}

function plateArt(density: number) {
	const parts = heartPlate(seeded(4)).map((p) => ({
		...p,
		path: Skia.Path.MakeFromSVGString(p.d) ?? Skia.Path.Make(),
	}));
	let x0 = 1e9;
	let y0 = 1e9;
	let x1 = -1e9;
	let y1 = -1e9;

	for (const p of parts) {
		const b = p.path.computeTightBounds();

		x0 = Math.min(x0, b.x);
		y0 = Math.min(y0, b.y);
		x1 = Math.max(x1, b.x + b.width);
		y1 = Math.max(y1, b.y + b.height);
	}

	const toPage = (x: number, y: number) => [
		PLATE.x + PLATE.k * (x + PLATE.ox),
		PLATE.y + PLATE.k * (y + PLATE.oy),
	];
	const [ax, ay] = toPage(x0, y0);
	const [bx, by] = toPage(x1, y1);
	const box = {
		x: Math.floor(ax - 3),
		y: Math.floor(ay - 3),
		width: Math.ceil(bx - ax + 6),
		height: Math.ceil(by - ay + 6),
	};
	const k = Math.min(3, Math.max(1, density));
	const surface = Skia.Surface.Make(
		Math.ceil(box.width * k),
		Math.ceil(box.height * k),
	);
	const clear = Skia.Paint();

	clear.setAntiAlias(true);
	clear.setBlendMode(BlendMode.Clear);

	if (surface) {
		const canvas = surface.getCanvas();

		canvas.scale(k, k);
		canvas.translate(-box.x, -box.y);
		canvas.translate(PLATE.x, PLATE.y);
		canvas.scale(PLATE.k, PLATE.k);
		canvas.translate(PLATE.ox, PLATE.oy);

		for (const p of parts) {
			if (p.fill) {
				canvas.drawPath(p.path, clear);
			}

			canvas.drawPath(p.path, stroke("#ffffff", p.w * 1.45));
		}

		surface.flush();
	}

	const levels = (strong: boolean) => {
		const group = parts.filter((p) => p.w >= 0.9 === strong);

		return Array.from({ length: LEVELS + 1 }, (_, i) => {
			const b = Skia.PathBuilder.Make();

			if (i === 0) {
				return b.detach();
			}

			for (const p of group) {
				const part =
					i === LEVELS
						? p.path
						: Skia.Path.Trim(p.path, 0, i / LEVELS, false);

				if (part) {
					b.addPath(part);
				}
			}

			return b.detach();
		});
	};

	return {
		image: surface ? surface.makeImageSnapshot() : null,
		box,
		strong: levels(true),
		fine: levels(false),
	};
}

function longDate(data: Year, date: string) {
	const [day, mon] = date.split(" ");

	if (!day || !mon) {
		return date;
	}

	return `${day} ${data.months.find((m) => m.startsWith(mon)) ?? mon}`;
}

function context(date: string, during: string) {
	const parts = [];

	if (date) {
		parts.push(`on ${date}`);
	}

	if (during) {
		parts.push(`during ${during}`);
	}

	return parts.join(", ");
}

function restingCopy(data: Year): Seg[][] | null {
	const year = readMonths(data);

	if (!year) {
		return null;
	}

	const { vals, names, first, last, filled } = year;
	const start = vals[0];
	const end = vals[vals.length - 1];
	const delta = end - start;
	const lo = Math.min(...vals);
	const hi = Math.max(...vals);
	const from = names[0];
	const to = names[names.length - 1];
	const beats = (n: number) => [
		{ text: String(n), em: true },
		{ text: "beats a minute" },
	];

	if (vals.length === 1) {
		return [
			[
				{ text: "At rest," },
				{ text: String(end), em: true },
				{ text: `in ${to}:` },
			],
			[{ text: "a starting point for next year." }],
		];
	}

	if (delta <= -2) {
		return [
			[{ text: "At rest," }, ...beats(-delta), { text: "slower" }],
			[{ text: `than in ${from}.` }],
		];
	}

	if (delta >= 2) {
		return [
			[{ text: "At rest," }, ...beats(delta), { text: "faster" }],
			[{ text: `than in ${from}.` }],
		];
	}

	if (hi - lo >= 4) {
		const far = vals.reduce(
			(b, v, i) =>
				Math.abs(v - start) > Math.abs(vals[b] - start) ? i : b,
			0,
		);

		return [
			[
				{ text: `At rest, ${vals[far] < start ? "down" : "up"} to` },
				{ text: String(vals[far]), em: true },
				{ text: `in ${names[far]},` },
			],
			[
				{ text: end === start ? "back to" : "then" },
				{ text: String(end), em: true },
				{ text: `by ${to}.` },
			],
		];
	}

	const span = filled
		? `from ${from} to ${to}.`
		: first === 0 && last === 11
			? "in every month of the year."
			: last === 11
				? `in every month since ${from}.`
				: `from ${from} to ${to}.`;

	if (hi === lo) {
		return [
			[{ text: "At rest, a steady" }, { text: String(lo), em: true }],
			[{ text: span }],
		];
	}

	return [
		[
			{ text: "At rest, between" },
			{ text: String(lo), em: true },
			{ text: "and" },
			{ text: String(hi), em: true },
		],
		[{ text: span }],
	];
}

const ENOUGH = { hours: 24, days: 3 };

function beatsCopy(average: number, days: number): Seg[][] {
	const year = days >= 300;
	const total = average * 1440 * (year ? days : 365);
	const millions = total / 1e6;
	const amount =
		millions >= 100
			? Math.round(millions)
			: millions.toFixed(1).replace(".0", "");

	return [
		[
			{ text: "At that pace, about" },
			{ text: `${amount} million`, em: true },
		],
		[{ text: `heartbeats ${year ? "this year." : "in a year."}` }],
	];
}

type Scene = ReturnType<typeof build>;

function build({ data, fonts, theme, density }: BuildContext) {
	const p = plan(data);
	const { acts } = p;
	const times = beatTimes(acts, p.ease - 0.15);
	const v = Math.min(MAX_V, (END - FIRST) / (p.ease - T0 + EASE / 2));
	const first = END - v * (p.ease - T0 + EASE / 2);
	const centres = times.map((t) => first + v * (t - T0));
	const pts = trace(centres);
	const px = pts.map((q) => q[0]);
	const py = pts.map((q) => q[1]);

	const heading: TextStyle = {
		face: "display",
		size: HEAD.size,
		weight: 400,
		spacing: -0.015,
		height: 1.1,
		color: theme.fg,
	};
	const phrase = (segs: Seg[]) =>
		makeLine(
			fonts,
			segs.map(
				(g): Segment => ({
					text: g.text,
					style: g.em ? { ...heading, italic: true } : heading,
				}),
			),
		);
	const slotOf = (a: Act) =>
		SLOTS[a.kind === "lead" || a.kind === "back" ? p.lead.slot : a.kind];
	const slots = acts.map((a) => phrase(slotOf(a)));
	const kept = acts.map((a, i) => {
		if (!i) {
			return 0;
		}

		const was = slotOf(acts[i - 1]);
		const now = slotOf(a);
		let n = 0;

		while (
			n < was.length &&
			n < now.length &&
			was[n].text === now[n].text &&
			!!was[n].em === !!now[n].em
		) {
			n++;
		}

		return now
			.slice(0, n)
			.reduce((k, g) => k + g.text.split(" ").length, 0);
	});

	const odo: TextStyle = {
		face: "display",
		size: NUM.size,
		weight: 300,
		spacing: -0.02,
		height: 1,
		tabular: true,
		color: theme.fg,
	};
	const digits = Array.from({ length: 10 }, (_, d) =>
		makeText(fonts, String(d), odo),
	);
	const colW = Math.max(...digits.map((d) => d.w));
	const numBase = digits[0].p.getLineMetrics()[0]?.baseline ?? NUM.size * 0.8;
	const fit3 = Math.min(1, (safe.x + safe.w - NUM.x) / (3 * colW));

	const digitsOf = (n: number) => [
		Math.floor(n / 100) % 10,
		Math.floor(n / 10) % 10,
		n % 10,
	];
	const roll = {
		start: [] as number[],
		from: [[], [], []] as number[][],
		to: [[], [], []] as number[][],
		dur: [[], [], []] as number[][],
		show: [] as number[],
	};
	const lead = digitsOf(acts[0].value);
	const pos = [lead[0] + 20, lead[1] + 20, lead[2] + 40];

	acts.forEach((a, i) => {
		roll.show.push(a.value >= 100 ? 1 : 0);

		if (i === 0) {
			roll.start.push(T_SPIN);
			[10, 10, 20].forEach((back, c) => {
				roll.from[c].push(pos[c] - back);
				roll.to[c].push(pos[c]);
				roll.dur[c].push((c === 2 ? T0 + 0.03 : T0 - 0.1) - T_SPIN);
			});

			return;
		}

		const was = digitsOf(acts[i - 1].value);
		const now = digitsOf(a.value);
		const up = a.value > acts[i - 1].value;

		roll.start.push(a.start + 0.05);

		for (let c = 0; c < 3; c++) {
			const step = up
				? ((now[c] - was[c] + 10) % 10) + 10 * TURNS[c]
				: -(((was[c] - now[c] + 10) % 10) + 10 * TURNS[c]);

			roll.from[c].push(pos[c]);
			pos[c] += step;
			roll.to[c].push(pos[c]);
			roll.dur[c].push(ROLL[c]);
		}
	});

	const mono = (text: string, size: number, color: string, spacing = 0.14) =>
		makeText(fonts, text, {
			face: "mono",
			size,
			weight: 500,
			spacing,
			upper: true,
			color,
			height: 1.5,
		});
	const unit = mono("bpm", 12, theme.muted);
	const space =
		mono("x x", 12, theme.muted).w - 2 * mono("x", 12, theme.muted).w;
	const room = safe.w - unit.w - space;
	const notes = acts.map((a) => {
		if (a.kind !== "fast" && a.kind !== "slow") {
			return null;
		}

		const long = context(longDate(data, a.date), a.during);

		if (!long) {
			return null;
		}

		const full = mono(long, 12, theme.fg);

		if (full.w <= room) {
			return full;
		}

		const short = mono(context(a.date, a.during), 12, theme.fg);

		if (short.w <= room) {
			return short;
		}

		return mono(context(a.date, a.during), (12 * room) / short.w, theme.fg);
	});

	const ticks: { value: Text; date: Text | null; x: number }[] = [];

	acts.forEach((a, i) => {
		if (a.kind !== "fast" && a.kind !== "slow") {
			return;
		}

		const from = first + v * (a.start + RAMP - T0);
		const to = first + v * ((acts[i + 1]?.start ?? p.ease) - T0);

		ticks.push({
			value: mono(String(a.value), 11, theme.fg),
			date: a.date ? mono(a.date, 11, theme.muted) : null,
			x: (from + to) / 2,
		});
	});

	const tickW = (k: number) =>
		Math.max(ticks[k].value.w, ticks[k].date?.w ?? 0);

	if (ticks.length === 2) {
		const gap = 14;
		const need = (tickW(0) + tickW(1)) / 2 + gap;
		const have = ticks[1].x - ticks[0].x;

		if (have < need) {
			ticks[0].x -= (need - have) / 2;
			ticks[1].x += (need - have) / 2;
		}
	}

	for (let k = 0; k < ticks.length; k++) {
		const half = tickW(k) / 2;

		ticks[k].x = Math.max(
			safe.x + half,
			Math.min(safe.x + safe.w - half, ticks[k].x),
		);
	}

	const days = Math.max(1, Math.round(data.heart?.days ?? 365));
	const rest = readMonths(data);
	const calm = rest ? rest.vals[rest.vals.length - 1] : p.lead.value;
	const copy =
		restingCopy(data) ??
		(p.lead.slot === "avg" ? beatsCopy(p.lead.value, days) : []);
	const body: TextStyle = {
		face: "text",
		size: SUB.size,
		weight: 400,
		height: 1.3,
		color: theme.fg,
	};
	const em: TextStyle = {
		face: "display",
		size: SUB.size * 1.12,
		weight: 400,
		italic: true,
		height: 1.3 / 1.12,
		color: theme.fg,
	};
	const sub = copy.map((line) =>
		makeLine(
			fonts,
			line.map((g) => ({ text: g.text, style: g.em ? em : body })),
			safe.w,
		),
	);
	const subPitch = SUB.lh + 0.08 * SUB.size;
	const subTop = SUB.bottom - sub.length * subPitch;

	const art = plateArt(density);
	const final = Skia.PathBuilder.Make().moveTo(px[0], Y1 - py[0]);

	for (let i = 1; i < px.length; i++) {
		final.lineTo(px[i], Y1 - py[i]);
	}

	const bloom = Skia.Paint();

	bloom.setShader(
		Skia.Shader.MakeRadialGradient(
			{ x: 0, y: 0 },
			220,
			[Skia.Color(tint(theme.fg, 0.13)), Skia.Color(tint(theme.fg, 0))],
			null,
			TileMode.Clamp,
		),
	);

	const line = stroke(theme.fg, 2.4);
	const tinted = Skia.Paint();

	tinted.setColorFilter(
		Skia.ColorFilter.MakeBlend(Skia.Color(theme.fg), BlendMode.SrcIn),
	);

	const inked = Skia.Paint();

	inked.setColorFilter(
		Skia.ColorFilter.MakeBlend(Skia.Color(theme.fg), BlendMode.SrcIn),
	);
	inked.setBlendMode(BlendMode.SrcIn);

	const drum = Skia.Paint();
	const cellH = numBase + CELL_PAD;

	drum.setBlendMode(BlendMode.DstIn);
	drum.setShader(
		Skia.Shader.MakeLinearGradient(
			{ x: 0, y: NUM.y },
			{ x: 0, y: NUM.y + cellH },
			[
				Skia.Color("transparent"),
				Skia.Color("black"),
				Skia.Color("black"),
				Skia.Color("transparent"),
			],
			[0, (0.16 * NUM.size) / cellH, (numBase + 2) / cellH, 1],
			TileMode.Clamp,
		),
	);

	return {
		acts: acts.map((a) => ({ start: a.start, value: a.value })),
		pull: p.pull,
		stop: p.stop,
		ease: p.ease,
		subAt: p.sub,
		ping: p.stop + 0.2,
		period: 60 / calm,
		dur: p.sub + HOLD,
		v,
		first,
		xE: first + v * (p.ease - T0),
		times,
		px,
		py,
		final: final.detach(),
		line1: makeText(fonts, "Your heart", heading),
		slots,
		kept,
		digits,
		colW,
		numBase,
		fit3,
		roll,
		unit,
		space,
		notes,
		rowY: NUM.y + numBase + ROW_GAP,
		cellBottom: NUM.y + numBase + CELL_PAD,
		ticks,
		sub,
		subTop,
		subPitch,
		art,
		paint: {
			fg: fill(theme.fg),
			line,
			ring: stroke(theme.fg, 1.2),
			bloom,
			tint: tinted,
			inked,
			drum,
			minor: stroke(theme.fg, 0.6),
			major: stroke(theme.fg, 0.8),
			strong: stroke("#ffffff", 2.2 / PLATE.k),
			fine: stroke("#ffffff", 1.3 / PLATE.k),
			erase: eraser(10),
		},
	};
}

function softplus(x: number, k: number) {
	"worklet";

	return x > 8 * k ? x : k * Math.log1p(Math.exp(x / k));
}

function penAt(t: number, s: Scene) {
	"worklet";

	if (t < s.ease) {
		return s.first + s.v * (t - T0);
	}

	const tau = Math.min(t, s.stop) - s.ease;

	return s.xE + s.v * tau - (s.v * tau * tau) / (2 * EASE);
}

function vertexAt(s: Scene, x: number) {
	"worklet";

	let lo = 0;
	let hi = s.px.length - 1;

	while (lo < hi) {
		const mid = (lo + hi + 1) >> 1;

		if (s.px[mid] <= x) {
			lo = mid;
		} else {
			hi = mid - 1;
		}
	}

	return lo;
}

function heightAt(s: Scene, x: number) {
	"worklet";

	const i = vertexAt(s, x);

	if (i >= s.px.length - 1) {
		return s.py[s.py.length - 1];
	}

	return lerp(s.py[i], s.py[i + 1], (x - s.px[i]) / (s.px[i + 1] - s.px[i]));
}

function sinceBeat(s: Scene, t: number) {
	"worklet";

	let since = 1e9;

	for (let i = 0; i < s.times.length; i++) {
		if (t >= s.times[i]) {
			since = t - s.times[i];
		}
	}

	return since;
}

type View = {
	pen: number;
	p: number;
	sx: number;
	sy: number;
	tx: number;
	ty: number;
	still: boolean;
};

function view(t: number, s: Scene): View {
	"worklet";

	const pen = penAt(t, s);
	const p = inOutCubic(phase(t, s.pull, PULL));
	const sx = SX0 ** (1 - p);
	const sy = SY0 ** (1 - p);
	const follow = pen * sx - softplus(pen * sx - FOLLOW, 36);
	const x = lerp(follow, pen, p);

	return {
		pen,
		p,
		sx,
		sy,
		tx: x - pen * sx,
		ty: lerp(Y0, Y1, p),
		still: t >= s.dur - 0.001,
	};
}

function hundreds(t: number, s: Scene) {
	"worklet";

	let shown = s.roll.show[0];

	for (let i = 1; i < s.roll.start.length; i++) {
		shown = lerp(
			shown,
			s.roll.show[i],
			outCubic(phase(t, s.roll.start[i], 0.6)),
		);
	}

	return shown;
}

function back(c: number, p: number) {
	"worklet";

	return 1 + (c + 1) * (p - 1) ** 3 + c * (p - 1) ** 2;
}

function columnAt(t: number, s: Scene, c: number) {
	"worklet";

	const r = s.roll;
	let i = 0;

	while (i + 1 < r.start.length && t >= r.start[i + 1]) {
		i++;
	}

	const p = clamp((t - r.start[i]) / r.dur[c][i]);

	return {
		pos: lerp(r.from[c][i], r.to[c][i], back(0.5, p)),
		moving: p > 0 && p < 1,
	};
}

function drawPaper(canvas: SkCanvas, t: number, s: Scene, v: View) {
	"worklet";

	const a = cssEase(phase(t, 0.05, 0.5));

	if (a <= 0) {
		return;
	}

	const top = Math.max(452, v.ty - 110 * v.sy);
	const bottom = v.ty + 3 * v.sy;
	const fadeTo = bottom + 20 * v.sy;
	const G = 4.5 * v.sx;
	const shader = Skia.Shader.MakeLinearGradient(
		{ x: 0, y: top },
		{ x: 0, y: fadeTo },
		[
			Skia.Color("transparent"),
			Skia.Color("white"),
			Skia.Color("white"),
			Skia.Color("transparent"),
		],
		[0, 32 / (fadeTo - top), (bottom - top) / (fadeTo - top), 1],
		TileMode.Clamp,
	);
	const minor = Skia.PathBuilder.Make();
	const major = Skia.PathBuilder.Make();
	const k0 = Math.max(-6, Math.ceil(-v.tx / G));
	const k1 = Math.min(91, Math.floor((page.w - v.tx) / G));

	for (let k = k0; k <= k1; k++) {
		const x = v.tx + k * G;
		const b = k % 5 ? minor : major;

		b.moveTo(x, top);
		b.lineTo(x, fadeTo);
	}

	const j0 = Math.max(-31, Math.ceil((top - v.ty) / G));
	const j1 = Math.min(22, Math.floor((fadeTo - v.ty) / G));
	const left = v.tx - 27 * v.sx;
	const right = v.tx + 412 * v.sx;

	for (let j = j0; j <= j1; j++) {
		const y = v.ty + j * G;
		const b = j % 5 ? minor : major;

		b.moveTo(Math.max(-2, left), y);
		b.lineTo(Math.min(page.w + 2, right), y);
	}

	const mi = s.paint.minor;
	const ma = s.paint.major;

	mi.setShader(shader);
	ma.setShader(shader);
	mi.setAlphaf(0.05 * a);
	ma.setAlphaf(0.1 * a);
	canvas.drawPath(minor.detach(), mi);
	canvas.drawPath(major.detach(), ma);
}

function drawPlate(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	const art = s.art;

	if (!art.image) {
		return;
	}

	const strong = settle(phase(t, 0.05, 0.95));
	const fine = settle(phase(t, 0.25, 1.15));
	const drawing = fine < 1;
	const shown = hundreds(t, s);
	const cover = shown > 0.001;
	const rect = {
		x: art.box.x,
		y: art.box.y,
		width: art.box.width,
		height: art.box.height,
	};

	if (strong <= 0) {
		return;
	}

	if (!drawing && !cover) {
		s.paint.tint.setAlphaf(0.08);
		canvas.drawImageRectOptions(
			art.image,
			{
				x: 0,
				y: 0,
				width: art.image.width(),
				height: art.image.height(),
			},
			rect,
			FilterMode.Linear,
			MipmapMode.None,
			s.paint.tint,
		);

		return;
	}

	const group = Skia.Paint();

	group.setAlphaf(0.08);
	canvas.saveLayer(group, rect);

	if (drawing) {
		canvas.save();
		canvas.translate(PLATE.x, PLATE.y);
		canvas.scale(PLATE.k, PLATE.k);
		canvas.translate(PLATE.ox, PLATE.oy);
		canvas.drawPath(
			art.strong[Math.round(strong * LEVELS)],
			s.paint.strong,
		);
		canvas.drawPath(art.fine[Math.round(fine * LEVELS)], s.paint.fine);
		canvas.restore();
	}

	const paint = drawing ? s.paint.inked : s.paint.tint;

	paint.setAlphaf(1);
	canvas.drawImageRectOptions(
		art.image,
		{ x: 0, y: 0, width: art.image.width(), height: art.image.height() },
		rect,
		FilterMode.Linear,
		MipmapMode.None,
		paint,
	);

	if (cover) {
		const k = lerp(1, s.fit3, shown);
		const e = s.paint.erase;
		const top = NUM.y + s.numBase * (1 - k);

		e.setAlphaf(shown);
		canvas.drawRect(
			{
				x: NUM.x - 10,
				y: top - 6,
				width: (2 + shown) * s.colW * k + 26,
				height: s.cellBottom - top + 12,
			},
			e,
		);
	}

	canvas.restore();
}

function drawTrace(canvas: SkCanvas, t: number, s: Scene, v: View) {
	"worklet";

	const a = clamp((t - T_PEN) / 0.2);

	if (a <= 0) {
		return;
	}

	const sx = v.sx;
	const sy = v.sy;
	const tx = v.tx;
	const ty = v.ty;
	const pen = v.pen;
	const px = tx + pen * sx;
	const py = ty - heightAt(s, pen) * sy;
	const since = sinceBeat(s, t);
	const pulse = since > 100 || v.still ? 0 : Math.exp(-since / 0.16);
	const ping = t >= s.ping && !v.still ? ((t - s.ping) / s.period) % 1 : 1;
	const glow = pulse * 0.9 + (1 - ping) * 0.25;

	if (glow > 0.003) {
		s.paint.bloom.setAlphaf(Math.min(1, glow));
		canvas.save();
		canvas.translate(px, py + 20);
		canvas.drawCircle(0, 0, 220, s.paint.bloom);
		canvas.restore();
	}

	const line = s.paint.line;

	line.setAlphaf(a);

	if (v.p >= 1 && t >= s.stop) {
		canvas.drawPath(s.final, line);
	} else {
		const b = Skia.PathBuilder.Make();
		const from = Math.max(s.px[0], (-12 - tx) / sx);
		let i = vertexAt(s, from);

		b.moveTo(tx + s.px[i] * sx, ty - s.py[i] * sy);

		for (i += 1; i < s.px.length && s.px[i] <= pen; i++) {
			b.lineTo(tx + s.px[i] * sx, ty - s.py[i] * sy);
		}

		b.lineTo(px, py);
		canvas.drawPath(b.detach(), line);
	}

	if (ping < 1) {
		const ring = s.paint.ring;

		ring.setAlphaf((1 - ping) * 0.55);
		canvas.drawCircle(px, py, 4.5 + 20 * outCubic(ping), ring);
	}

	const fg = s.paint.fg;

	fg.setAlphaf(a);
	canvas.drawCircle(px, py, 4.5, fg);
	fg.setAlphaf(1);
}

function drawHeading(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	const h = HEAD.lh + HEAD.pad;
	const r1 = settle(clamp((t - 0.4) / 1));

	if (r1 > 0) {
		canvas.save();
		canvas.clipRect(
			{ x: 0, y: HEAD.y, width: page.w, height: h },
			ClipOp.Intersect,
			true,
		);
		s.line1.p.paint(canvas, safe.x, HEAD.y + 1.05 * HEAD.lh * (1 - r1));
		canvas.restore();
	}

	canvas.save();
	canvas.clipRect(
		{ x: 0, y: L2Y, width: page.w, height: h },
		ClipOp.Intersect,
		true,
	);

	for (let i = 0; i < s.slots.length; i++) {
		const start = s.acts[i].start;
		const next = i + 1 < s.acts.length ? s.acts[i + 1].start : 1e9;
		const keepIn = s.kept[i];
		const keepOut = i + 1 < s.kept.length ? s.kept[i + 1] : 0;
		const out = camera(phase(t, next, 0.55));
		const line = s.slots[i];

		if (i > 0 && t < start) {
			continue;
		}

		for (let k = 0; k < line.words.length; k++) {
			const w = line.words[k];
			const stays = k < keepOut;

			if (stays && t >= next) {
				continue;
			}

			const gone = stays ? 0 : out;

			if (gone >= 1) {
				continue;
			}

			let rise = 0;

			if (i === 0) {
				rise = 1.05 * (1 - settle(clamp((t - 0.52) / 1)));
			} else if (k >= keepIn) {
				const p = settle(
					clamp((t - start - 0.2 - 0.16 * (k - keepIn)) / 0.9),
				);

				if (p <= 0) {
					continue;
				}

				rise = 1.1 * (1 - p);
			}

			const x = safe.x + w.x;
			const y = L2Y + line.base - w.base + HEAD.lh * rise - h * gone;

			faded(
				canvas,
				1 - gone,
				() => {
					w.t.p.paint(canvas, x, y);
				},
				{ x: x - 8, y: y - 8, width: w.t.w + 16, height: w.t.h + 16 },
			);
		}
	}

	canvas.restore();
}

function drawNumber(canvas: SkCanvas, t: number, s: Scene, v: View) {
	"worklet";

	const a = cssEase(phase(t, T_SPIN, 0.8));

	if (a <= 0) {
		return;
	}

	const shown = hundreds(t, s);
	const k = lerp(1, s.fit3, shown);
	const since = sinceBeat(s, t);
	const pulse = since > 100 || v.still ? 0 : Math.exp(-since / 0.16);
	const scale = k * (1 + 0.018 * pulse);
	const cols = [columnAt(t, s, 0), columnAt(t, s, 1), columnAt(t, s, 2)];
	const widths = [s.colW * shown, s.colW, s.colW];
	const moving = cols[0].moving || cols[1].moving || cols[2].moving || a < 1;
	const bottom = NUM.y + s.numBase;
	const total = s.colW * (2 + shown);
	const cellH = s.cellBottom - NUM.y;
	const bounds = {
		x: NUM.x - 4,
		y: NUM.y,
		width: total + 8,
		height: cellH,
	};

	canvas.save();
	canvas.translate(NUM.x, bottom);
	canvas.scale(scale, scale);
	canvas.translate(-NUM.x, -bottom);

	if (moving) {
		const p = Skia.Paint();

		p.setAlphaf(a);
		canvas.saveLayer(p, bounds);
	}

	let x = NUM.x;

	for (let c = 0; c < 3; c++) {
		const w = widths[c];

		if (w <= 0.5) {
			x += w;
			continue;
		}

		const m = ((cols[c].pos % 10) + 10) % 10;
		const d0 = Math.floor(m);
		const frac = m - d0;
		const alpha = c === 0 ? outCubic(shown) : 1;

		faded(canvas, alpha, () => {
			canvas.save();
			canvas.clipRect(
				{ x, y: NUM.y, width: w, height: cellH },
				ClipOp.Intersect,
				true,
			);

			for (let n = 0; n < 2; n++) {
				if (n === 1 && frac < 0.001) {
					continue;
				}

				const g = s.digits[(d0 + n) % 10];

				g.p.paint(
					canvas,
					x + (w - g.w) / 2,
					NUM.y + (n - frac) * NUM.size,
				);
			}

			canvas.restore();
		});

		x += w;
	}

	if (moving) {
		canvas.drawRect(bounds, s.paint.drum);
		canvas.restore();
	}

	canvas.restore();
}

function drawRow(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	const a = cssEase(phase(t, T0 + 0.15, 0.8));

	if (a <= 0) {
		return;
	}

	faded(canvas, a, () => {
		s.unit.p.paint(canvas, safe.x, s.rowY);
	});

	const x = safe.x + s.unit.w + s.space;

	for (let i = 0; i < s.notes.length; i++) {
		const note = s.notes[i];

		if (!note) {
			continue;
		}

		const start = s.acts[i].start + 0.35;
		const next = s.acts[i + 1]?.start ?? 1e9;
		const inn = cssEase(phase(t, start, 0.6));
		const out = cssEase(phase(t, next, 0.35));
		const alpha = inn * (1 - out);

		if (alpha <= 0.001) {
			continue;
		}

		faded(canvas, alpha, () => {
			note.p.paint(canvas, x, s.rowY + 6 * (1 - inn) - 4 * out);
		});
	}
}

function drawTicks(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	const a = cssEase(phase(t, s.subAt, 0.8));

	if (a <= 0) {
		return;
	}

	faded(canvas, a, () => {
		for (let i = 0; i < s.ticks.length; i++) {
			const tick = s.ticks[i];

			tick.value.p.paint(canvas, tick.x - tick.value.w / 2, TICK_Y);

			if (tick.date) {
				tick.date.p.paint(
					canvas,
					tick.x - tick.date.w / 2,
					TICK_Y + tick.value.h - 2,
				);
			}
		}
	});
}

function drawSub(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	for (let i = 0; i < s.sub.length; i++) {
		const r = settle(clamp((t - s.subAt - 0.12 * i) / 1));

		if (r <= 0) {
			continue;
		}

		const line = s.sub[i];
		const y = s.subTop + i * s.subPitch;

		canvas.save();
		canvas.clipRect(
			{ x: 0, y, width: page.w, height: s.subPitch },
			ClipOp.Intersect,
			true,
		);

		for (let k = 0; k < line.words.length; k++) {
			const w = line.words[k];

			w.t.p.paint(
				canvas,
				safe.x + w.x,
				y + line.base - w.base + 1.05 * line.h * (1 - r),
			);
		}

		canvas.restore();
	}
}

export const heart = defineSlide<Scene>({
	id: "heart",
	name: "Heart",
	ink: ink.oxblood,
	theme: "inverted",
	dur: (data) => plan(data).sub + HOLD,
	skip: (data) => {
		if (!leadOf(data)) {
			return "No heart rate recorded this year.";
		}

		const { hours, seen } = data.heart;

		if (
			hours !== undefined &&
			(hours < ENOUGH.hours || (seen ?? 0) < ENOUGH.days)
		) {
			return "Too few heart readings for a fair picture.";
		}

		return false;
	},
	build,
	taps: (s) => [
		{ at: T0, strong: true },
		...s.acts.slice(1).map((act) => ({ at: act.start })),
	],
	draw(canvas, t, s) {
		"worklet";

		const v = view(t, s);

		drawPaper(canvas, t, s, v);
		drawPlate(canvas, t, s);
		drawTrace(canvas, t, s, v);
		drawHeading(canvas, t, s);
		drawNumber(canvas, t, s, v);
		drawRow(canvas, t, s);
		drawTicks(canvas, t, s);
		drawSub(canvas, t, s);
	},
});
