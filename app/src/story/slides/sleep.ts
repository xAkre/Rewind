import {
	AlphaType,
	BlendMode,
	ClipOp,
	ColorType,
	createPicture,
	FilterMode,
	MipmapMode,
	PaintStyle,
	type SkCanvas,
	type SkImage,
	Skia,
	type SkPaint,
	type SkPicture,
	StrokeCap,
	TileMode,
} from "@shopify/react-native-skia";
import { hoursOf } from "@/data/figures";
import { ink } from "@/theme/ink";
import {
	bezier,
	camera as cameraEase,
	clamp,
	cssEase,
	fmt,
	inOutCubic,
	lerp,
	outBack,
	outCubic,
	outQuart,
	settle,
	spring,
} from "../motion";
import { eraser, faded, fill, stroke } from "../paint";
import { seeded } from "../random";
import { skips } from "../shown";
import { type BuildContext, defineSlide, page, safe } from "../slide";
import { makeText, type Text, type TextStyle } from "../text";
import { makeLine } from "../words";
import type { Year } from "../year";

const W = page.w;
const H = page.h;
const CX = W / 2;
const D = { cx: 187, cy: 323, R: 116, rIn: 54, rOut: 104 };
const TAU = Math.PI * 2;
const SHORT_NIGHT = 6;
const LABEL_W = 46;
const LABEL_H = 13;
const MARGIN = 24;

const T = {
	first: 0.45,
	firstDur: 1.4,
	pull: 1.95,
	pullDur: 2.0,
	ring: 2.05,
	ringDur: 1.7,
	rest: 2.1,
	restDur: 1.75,
	arc: 0.4,
	hands: 3.75,
	handsDur: 0.9,
	spot: 4.45,
	spotOut: 7.75,
	short: 4.95,
	shortDur: 0.6,
	total: 8.3,
};

const B = {
	b1: 0.4,
	b2: 1.95,
	b3: 4.2,
	x1: T.spot + 0.15,
	x2: T.short + 0.35,
	x3: 6.45,
	x4: T.spotOut,
	b5: T.total + 0.95,
	b6: T.total + 1.35,
	b6n: T.total + 1.6,
	b7: T.total + 1.7,
};

const SKY = { in: 0.05, inDur: 0.9, settle: 4.4 };
const CHART_K = 4.4;
const NOTE = { h: 30, gap: 6, drop: 4, dx: 22, dy: 28, slack: 12 };
const CAP = safe.top + 403;
const CAP3 = safe.top + 412;
const TOTAL = safe.top + 401;
const CELL = 112;
const UNIT_TOP = TOTAL + CELL + 6;
const DAYS_TOP = UNIT_TOP + 34 + 34;
const NIGHT_TOP = DAYS_TOP + 28;
const FADE = { top: [58, 78], low: [452, 470] };
const BAND = D.R + 4;
const CHUNK = 24;
const PAGE = { x: 0, y: 0, width: W, height: H };
const lead = (size: number, spacing: number) => -(size * spacing) / 2;
const NUDGE = {
	eyebrow: lead(12, 0.16),
	tag: lead(24, -0.01),
	small: lead(10, 0.14),
	time: lead(13, 0.1),
	digit: lead(CELL, -0.035),
	unit: lead(34, -0.01),
};
const MON = [
	"Jan",
	"Feb",
	"Mar",
	"Apr",
	"May",
	"Jun",
	"Jul",
	"Aug",
	"Sep",
	"Oct",
	"Nov",
	"Dec",
];

type Star = [number, number, number];

const CONSTELLATIONS: [Star[], string][] = [
	[
		[
			[2.53, 89.26, 2.0],
			[17.54, 86.59, 4.4],
			[16.77, 82.04, 4.2],
			[15.73, 77.79, 4.3],
			[16.29, 75.76, 5.0],
			[14.85, 74.16, 2.1],
			[15.35, 71.83, 3.0],
		],
		"0-1 1-2 2-3 3-4 4-6 6-5 5-3",
	],
	[
		[
			[11.06, 61.75, 1.8],
			[11.03, 56.38, 2.4],
			[11.9, 53.69, 2.4],
			[12.26, 57.03, 3.3],
			[12.9, 55.96, 1.8],
			[13.4, 54.93, 2.2],
			[13.79, 49.31, 1.9],
			[8.5, 60.72, 3.4],
			[9.85, 59.04, 3.8],
			[9.55, 51.68, 3.2],
			[8.99, 48.04, 3.1],
			[9.06, 47.16, 3.6],
			[10.28, 42.91, 3.4],
			[10.37, 41.5, 3.1],
			[11.16, 44.5, 3.0],
			[11.77, 47.78, 3.7],
			[11.31, 33.09, 3.5],
			[11.3, 31.53, 3.8],
		],
		"6-5 5-4 4-3 3-0 0-1 1-2 2-3 0-8 8-7 8-9 9-10 10-11 1-14 14-13 13-12 2-15 15-16 16-17",
	],
	[
		[
			[0.15, 59.15, 2.3],
			[0.68, 56.54, 2.2],
			[0.95, 60.72, 2.2],
			[1.43, 60.24, 2.7],
			[1.91, 63.67, 3.4],
		],
		"0-1 1-2 2-3 3-4",
	],
	[
		[
			[21.31, 62.59, 2.5],
			[21.48, 70.56, 3.2],
			[23.66, 77.63, 3.2],
			[22.83, 66.2, 3.5],
			[22.18, 58.2, 3.4],
		],
		"0-1 1-2 2-3 3-4 4-0 1-3",
	],
	[
		[
			[11.52, 69.33, 3.8],
			[12.56, 69.79, 3.9],
			[14.07, 64.38, 3.7],
			[15.42, 58.97, 3.3],
			[16.03, 58.57, 4.0],
			[16.4, 61.51, 2.7],
			[17.15, 65.71, 3.2],
			[19.21, 67.66, 3.1],
			[17.89, 56.87, 3.8],
			[17.54, 55.18, 4.6],
			[17.51, 52.3, 2.8],
			[17.94, 51.49, 2.2],
		],
		"0-1 1-2 2-3 3-4 4-5 5-6 6-7 7-8 8-9 9-10 10-11 11-8",
	],
	[
		[
			[20.69, 45.28, 1.3],
			[20.37, 40.26, 2.2],
			[19.94, 35.08, 3.9],
			[19.51, 27.96, 3.1],
			[19.75, 45.13, 2.9],
			[20.77, 33.97, 2.5],
			[21.22, 30.23, 3.2],
		],
		"0-1 1-2 2-3 4-1 1-5 5-6",
	],
	[
		[
			[18.62, 38.78, 0.0],
			[18.74, 39.67, 4.7],
			[18.75, 37.61, 4.3],
			[18.91, 36.9, 4.3],
			[18.98, 32.69, 3.2],
			[18.83, 33.36, 3.5],
		],
		"0-1 0-2 2-3 3-4 4-5 5-2",
	],
	[
		[
			[16.69, 31.6, 2.8],
			[16.71, 38.92, 3.5],
			[17.25, 36.81, 3.2],
			[17.0, 30.93, 3.9],
			[16.5, 21.49, 2.8],
			[17.25, 24.84, 3.1],
			[17.24, 14.39, 3.1],
			[16.57, 42.44, 4.2],
			[16.33, 46.31, 3.9],
			[17.66, 46.01, 3.8],
		],
		"0-1 1-2 2-3 3-0 0-4 3-5 5-6 1-7 7-8 2-9",
	],
	[
		[
			[15.55, 31.36, 4.1],
			[15.46, 29.11, 3.7],
			[15.58, 26.71, 2.2],
			[15.71, 26.3, 3.8],
			[15.83, 26.07, 4.6],
			[15.96, 26.88, 4.1],
			[16.02, 29.85, 4.9],
		],
		"0-1 1-2 2-3 3-4 4-5 5-6",
	],
	[
		[
			[14.26, 19.18, 0.0],
			[13.91, 18.4, 2.7],
			[14.75, 27.07, 2.4],
			[15.26, 33.31, 3.5],
			[15.03, 40.39, 3.5],
			[14.53, 38.31, 3.0],
			[14.53, 30.37, 3.6],
		],
		"0-2 2-3 3-4 4-5 5-6 6-0 0-1",
	],
	[
		[
			[10.14, 11.97, 1.4],
			[10.12, 16.76, 3.5],
			[10.33, 19.84, 2.0],
			[10.28, 23.42, 3.4],
			[9.88, 26.01, 3.9],
			[9.76, 23.77, 3.0],
			[11.24, 20.52, 2.6],
			[11.82, 14.57, 2.1],
			[11.24, 15.43, 3.3],
		],
		"0-1 1-2 2-3 3-4 4-5 2-6 6-7 7-8 8-0 6-8",
	],
	[
		[
			[7.58, 31.89, 1.6],
			[7.76, 28.03, 1.1],
			[6.73, 25.13, 3.0],
			[6.38, 22.51, 2.9],
			[6.25, 22.51, 3.3],
			[7.34, 21.98, 3.5],
			[7.07, 20.57, 3.9],
			[6.63, 16.4, 1.9],
		],
		"0-1 0-2 2-3 3-4 1-5 5-6 6-7",
	],
	[
		[
			[5.28, 46.0, 0.1],
			[6.0, 44.95, 1.9],
			[6.0, 37.21, 2.6],
			[5.44, 28.61, 1.7],
			[4.95, 33.17, 2.7],
			[5.03, 43.82, 3.0],
		],
		"0-1 1-2 2-3 3-4 4-5 5-0",
	],
	[
		[
			[3.41, 49.86, 1.8],
			[3.14, 40.96, 2.1],
			[3.08, 53.51, 2.9],
			[3.72, 47.79, 3.0],
			[3.96, 40.01, 2.9],
			[3.9, 31.88, 2.9],
			[2.84, 55.9, 3.8],
			[3.09, 38.84, 3.4],
			[3.16, 44.86, 3.8],
		],
		"6-2 2-0 0-3 3-4 4-5 0-8 8-1 1-7",
	],
	[
		[
			[0.14, 29.09, 2.1],
			[0.66, 30.86, 3.3],
			[1.16, 35.62, 2.1],
			[2.07, 42.33, 2.2],
			[0.95, 38.5, 3.9],
			[0.83, 41.08, 4.5],
		],
		"0-1 1-2 2-3 2-4 4-5",
	],
	[
		[
			[23.08, 15.21, 2.5],
			[23.06, 28.08, 2.4],
			[0.14, 29.09, 2.1],
			[0.22, 15.18, 2.8],
			[22.69, 10.83, 3.4],
			[22.17, 6.2, 3.5],
			[21.74, 9.88, 2.4],
			[22.72, 30.22, 2.9],
		],
		"0-1 1-2 2-3 3-0 0-4 4-5 5-6 1-7",
	],
	[
		[
			[1.88, 29.58, 3.4],
			[2.16, 34.99, 3.0],
			[2.29, 33.85, 4.0],
		],
		"0-1 1-2 2-0",
	],
	[
		[
			[2.12, 23.46, 2.0],
			[1.91, 20.81, 2.6],
			[1.89, 19.29, 3.9],
		],
		"0-1 1-2",
	],
	[
		[
			[4.6, 16.51, 0.9],
			[4.48, 15.87, 3.4],
			[4.33, 15.63, 3.7],
			[4.38, 17.54, 3.8],
			[4.48, 19.18, 3.5],
			[5.44, 28.61, 1.7],
			[5.63, 21.14, 3.0],
			[4.01, 12.49, 3.4],
		],
		"7-2 2-3 3-4 4-5 2-1 1-0 0-6",
	],
	[
		[
			[3.79, 24.1, 2.9],
			[3.75, 24.37, 3.7],
			[3.77, 24.47, 3.9],
			[3.82, 24.05, 3.6],
			[3.76, 24.11, 4.2],
			[3.75, 24.29, 4.3],
		],
		"",
	],
	[
		[
			[5.92, 7.41, 0.5],
			[5.42, 6.35, 1.6],
			[5.59, 9.93, 3.4],
			[5.53, -0.3, 2.2],
			[5.6, -1.2, 1.7],
			[5.68, -1.94, 1.8],
			[5.8, -9.67, 2.1],
			[5.24, -8.2, 0.1],
		],
		"0-2 2-1 0-1 0-5 1-3 3-4 4-5 5-6 3-7",
	],
	[
		[
			[6.75, -16.72, -1.5],
			[6.38, -17.96, 2.0],
			[7.14, -26.39, 1.8],
			[6.98, -28.97, 1.5],
			[7.4, -29.3, 2.4],
		],
		"1-0 0-2 2-3 2-4",
	],
	[
		[
			[7.66, 5.22, 0.4],
			[7.45, 8.29, 2.9],
		],
		"0-1",
	],
	[
		[
			[19.85, 8.87, 0.8],
			[19.77, 10.61, 2.7],
			[19.92, 6.41, 3.7],
			[19.09, 13.86, 3.0],
			[19.42, 3.11, 3.4],
			[19.1, -4.88, 3.4],
			[20.19, -0.82, 3.2],
		],
		"1-0 0-2 1-3 0-4 4-5 2-6",
	],
	[
		[
			[20.63, 15.91, 3.8],
			[20.63, 14.6, 3.6],
			[20.78, 16.12, 3.9],
			[20.73, 15.07, 4.4],
		],
		"0-1 1-3 3-2 2-0",
	],
	[
		[
			[13.42, -11.16, 1.0],
			[12.69, -1.45, 2.7],
			[13.04, 10.96, 2.8],
			[12.93, 3.4, 3.4],
			[13.58, -0.6, 3.4],
			[11.84, 1.76, 3.6],
			[12.33, -0.67, 3.9],
		],
		"5-6 6-1 1-3 3-2 1-0 3-4 4-0",
	],
	[
		[
			[12.26, -17.54, 2.6],
			[12.5, -16.52, 2.9],
			[12.5, -23.4, 2.7],
			[12.14, -24.73, 3.0],
		],
		"0-1 1-2 2-3 3-0",
	],
	[
		[
			[14.85, -16.04, 2.8],
			[15.28, -9.38, 2.6],
			[15.59, -14.79, 3.9],
		],
		"0-1 1-2 2-0",
	],
	[
		[
			[16.49, -26.43, 1.0],
			[16.35, -25.59, 2.9],
			[16.6, -28.22, 2.8],
			[16.01, -22.62, 2.3],
			[16.09, -19.81, 2.6],
			[15.98, -26.11, 2.9],
			[16.84, -34.29, 2.3],
		],
		"4-3 3-5 3-1 1-0 0-2 2-6",
	],
	[
		[
			[18.4, -34.38, 1.8],
			[18.35, -29.83, 2.7],
			[18.47, -25.42, 2.8],
			[18.92, -26.3, 2.0],
			[18.76, -26.99, 3.2],
			[19.12, -27.67, 3.3],
			[19.04, -29.88, 2.6],
			[18.1, -30.42, 3.0],
		],
		"7-1 1-0 0-6 6-4 4-1 4-2 2-1 4-3 3-5 5-6",
	],
	[
		[
			[17.58, 12.56, 2.1],
			[17.72, 4.57, 2.8],
			[17.17, -15.72, 2.4],
			[16.62, -10.57, 2.6],
			[16.24, -3.69, 2.7],
			[16.31, -4.69, 3.2],
			[16.96, 9.38, 3.2],
		],
		"0-1 1-2 2-3 3-5 5-4 4-6 6-0",
	],
	[
		[
			[22.96, -29.62, 1.2],
			[9.46, -8.66, 2.0],
		],
		"",
	],
];

const angle = (h: number) => (h / 24) * TAU;

const plural = (n: number, one: string, many = `${one}s`) =>
	`${fmt(n)} ${n === 1 ? one : many}`;

function hm(h: number) {
	const m = Math.round(h * 60);

	return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}

function typeOf(bed: number, wake: number) {
	let w = wake;

	while (w <= bed) {
		w += 24;
	}

	const mid = ((bed + w) / 2) % 24;

	return mid < 2.5 ? "Early Bird" : mid < 4 ? "Happy Medium" : "Night Owl";
}

function monthAt(data: Year, day: number) {
	let m = data.monthStart.length - 1;

	while (m > 0 && day < data.monthStart[m]) {
		m--;
	}

	return m;
}

function dateOf(data: Year, day: number, names = MON) {
	const m = monthAt(data, day);

	return `${day - data.monthStart[m] + 1} ${names[m]}`;
}

type Night = {
	day: number;
	len: number;
	a0: number;
	a1: number;
	r: number;
	s: number;
	d: number;
};

type Pt = [number, number];
type Box = [number, number, number, number];

function model(sleep: Year["sleep"]) {
	const rand = seeded(511);
	const clockBed = hoursOf(sleep.bedtime);
	const bed = clockBed < 12 ? clockBed + 24 : clockBed;
	const late = bed >= 24;
	const tracked: { day: number; len: number }[] = [];

	sleep.nightly.forEach((len, day) => {
		if (len > 0) {
			tracked.push({ day, len });
		}
	});

	const n = tracked.length;
	const offs = tracked.map(({ day }) => {
		const dow = (4 + day) % 7;

		return (
			(dow === 6 || dow === 0 ? 0.15 : 0) +
			(rand() + rand() + rand() - 1.5) * 0.12
		);
	});
	const mean = offs.reduce((a, b) => a + b, 0) / n;
	const lens = tracked.map((t) => t.len);
	const iLong = lens.indexOf(Math.max(...lens));
	const iShort = lens.indexOf(Math.min(...lens));
	const nights: Night[] = tracked.map(({ day, len }, i) => {
		let b = bed + offs[i] - mean;

		if (i === 0 && day === 0) {
			b = Math.max(bed + 1, 24 + 40 / 60);
		} else if (i === iShort) {
			b = bed + 1.6;
		}

		return {
			day,
			len,
			a0: angle(b),
			a1: angle(b + len),
			r: lerp(D.rIn, D.rOut, n > 1 ? i / (n - 1) : 0),
			s:
				i === 0
					? T.first
					: T.rest +
						T.restDur * inOutCubic((i - 1) / Math.max(1, n - 2)),
			d: i === 0 ? T.firstDur : T.arc,
		};
	});

	const aBed = angle(bed) - TAU;
	const aWake = angle(hoursOf(sleep.wake));
	const tip = (a: number, r: number): Pt => [
		D.cx + Math.sin(a) * r,
		D.cy - Math.cos(a) * r,
	];
	const [bx, by] = tip(aBed, D.R + 7);
	const [wx, wy] = tip(aWake, D.R + 15);
	const bx0 = late ? bx + 10 : bx - 10 - LABEL_W;
	const t0 = by - LABEL_H / 2;
	const target: Pt = late ? [bx0 + 12, t0 - 8] : [bx0 + LABEL_W - 6, t0 - 8];
	const targetFlip: Pt = late
		? [bx0 + 12, t0 - 8]
		: [bx0 + LABEL_W - 10, t0 - 8];

	const n0 = nights[0];
	const xs: number[] = [];
	const ys: number[] = [];

	for (let k = 0; k <= 48; k++) {
		const a = lerp(n0.a0, n0.a1, k / 48);

		xs.push(Math.sin(a) * n0.r);
		ys.push(-Math.cos(a) * n0.r);
	}

	return {
		bed,
		late,
		nights,
		iLong,
		iShort,
		bandA0: Math.min(...nights.map((x) => x.a0)),
		bandA1: Math.max(...nights.map((x) => x.a1)),
		aBed,
		aWake,
		bedAt: [bx, by] as Pt,
		wakeAt: [wx, wy] as Pt,
		target,
		targetFlip,
		cam0: {
			z: 3,
			fx: (Math.min(...xs) + Math.max(...xs)) / 2,
			fy: (Math.min(...ys) + Math.max(...ys)) / 2,
			ax: 195,
			ay: 262,
		},
	};
}

type Model = ReturnType<typeof model>;

function placeNote(w: number, m: Model) {
	const { h, gap, drop, dx, dy, slack } = NOTE;
	const c = Math.cos((7 * Math.PI) / 180);
	const s = Math.sin((7 * Math.PI) / 180);
	const corner = (flip: boolean): Pt => {
		const x = flip ? -w / 2 : w / 2;

		return [x * c + (h / 2) * s, -x * s + (h / 2) * c];
	};
	const place = (flip: boolean) => {
		const E = flip ? m.targetFlip : m.target;
		const side = flip ? -1 : 1;
		const [ox, oy] = corner(flip);
		const S = [E[0] - side * dx, E[1] - dy];

		return {
			flip,
			E,
			x: S[0] - side * gap - ox - w / 2,
			y: S[1] - drop - oy - h / 2,
		};
	};
	let p = place(false);

	if (p.x < MARGIN - slack) {
		p = place(true);
	}

	const x = Math.max(MARGIN, Math.min(W - MARGIN - w, p.x));
	const [ox, oy] = corner(p.flip);
	const S: Pt = [
		x + w / 2 + ox + (p.flip ? -gap : gap),
		p.y + h / 2 + oy + drop,
	];

	return { x, y: p.y, flip: p.flip, S, E: p.E };
}

function arrowPath([x0, y0]: Pt, [x1, y1]: Pt, flip: boolean) {
	const L = Math.hypot(x1 - x0, y1 - y0);
	const dir = flip ? -1 : 1;
	const a0 = (30 * Math.PI) / 180;
	const a1 = (72 * Math.PI) / 180;
	const c1 = [
		x0 + dir * Math.cos(a0) * 0.45 * L,
		y0 + Math.sin(a0) * 0.45 * L,
	];
	const c2 = [
		x1 - dir * Math.cos(a1) * 0.45 * L,
		y1 - Math.sin(a1) * 0.45 * L,
	];
	const u = Math.atan2(y1 - c2[1], x1 - c2[0]) + Math.PI;
	const barb = (da: number) => [
		x1 + 7.5 * Math.cos(u + da),
		y1 + 7.5 * Math.sin(u + da),
	];
	const f = (p: number[]) => p.map((v) => v.toFixed(1)).join(" ");

	return `M${f([x0, y0])} C ${f(c1)}, ${f(c2)}, ${f([x1, y1])} L ${f(barb(-0.66))} L ${f([x1, y1])} L ${f(barb(0.66))}`;
}

function chart(day: number, bedH: number) {
	const at = new Map<string, number>();
	const list: { r: number; a: number; mag: number; ph: number }[] = [];
	const lines: [number, number][] = [];
	const add = (ra: number, dec: number, mag: number) => {
		const key = `${ra},${dec}`;

		if (!at.has(key)) {
			at.set(key, list.length);
			list.push({
				r: (90 - dec) * CHART_K,
				a: (ra * TAU) / 24,
				mag,
				ph: list.length * 2.39,
			});
		}

		return at.get(key) as number;
	};

	for (const [stars, links] of CONSTELLATIONS) {
		const idx = stars.map(([ra, dec, mag]) => add(ra, dec, mag));

		for (const l of links.split(" ").filter(Boolean)) {
			const [p, q] = l.split("-").map(Number);

			lines.push([idx[p], idx[q]]);
		}
	}

	const r = seeded(905);
	const s35 = Math.sin((-35 * Math.PI) / 180);

	for (let k = 0; k < 150; k++) {
		add(
			r() * 24,
			(Math.asin(lerp(s35, 1, r())) * 180) / Math.PI,
			4.6 + r() * 0.9,
		);
	}

	const jd = 2461041.5 + (day - 1) + bedH / 24;
	const lst =
		(((18.697374558 + 24.06570982441908 * (jd - 2451545)) % 24) + 24) % 24;

	return { list, lines, lst };
}

const starSize = (mag: number) =>
	Math.min(2.6, Math.max(0.55, 2.2 - 0.4 * mag));
const starAlpha = (mag: number) =>
	Math.min(0.34, Math.max(0.1, 0.3 - 0.045 * mag));

function arcPaint(width: number, round: boolean, color: string) {
	const p = stroke(color, width);

	p.setStrokeCap(round ? StrokeCap.Round : StrokeCap.Butt);

	return p;
}

function drawBand(
	canvas: SkCanvas,
	nights: Night[],
	from: number,
	to: number,
	heroes: number[],
	dim: number,
	color: string,
) {
	const thin = arcPaint(1.15, false, color);
	const bold = arcPaint(1.8, true, color);

	thin.setAlphaf(0.21 * (1 - 0.65 * dim));
	bold.setAlphaf(0.75);

	for (let i = from; i < to; i++) {
		const n = nights[i];
		const hero = heroes.includes(i);

		canvas.drawArc(
			{ x: -n.r, y: -n.r, width: 2 * n.r, height: 2 * n.r },
			((n.a0 - Math.PI / 2) * 180) / Math.PI,
			((n.a1 - n.a0) * 180) / Math.PI,
			false,
			hero ? bold : thin,
		);
	}
}

function drawFace(canvas: SkCanvas, color: string) {
	const ring = arcPaint(1, false, color);

	ring.setAlphaf(0.3);
	canvas.drawCircle(0, 0, D.R, ring);

	for (let h = 0; h < 24; h++) {
		const a = angle(h);
		const major = h % 6 === 0;
		const len = major ? 9 : 4;
		const tick = arcPaint(major ? 1.4 : 1, false, color);
		const sx = Math.sin(a);
		const sy = -Math.cos(a);

		tick.setAlphaf(major ? 0.7 : 0.4);
		canvas.drawLine(
			sx * (D.R - len),
			sy * (D.R - len),
			sx * D.R,
			sy * D.R,
			tick,
		);
	}
}

function bandImage(
	nights: Night[],
	heroes: number[],
	dim: number,
	color: string,
	k: number,
) {
	const surface = Skia.Surface.Make(
		Math.ceil(2 * BAND * k),
		Math.ceil(2 * BAND * k),
	);

	if (!surface) {
		return null;
	}

	const canvas = surface.getCanvas();

	canvas.scale(k, k);
	canvas.translate(BAND, BAND);
	drawFace(canvas, color);
	drawBand(canvas, nights, 0, nights.length, heroes, dim, color);
	surface.flush();

	return surface.makeImageSnapshot();
}

type Hole = { box: Box; pad: number };

function maskImage(holes: Hole[], color: string, face: boolean) {
	const surface = Skia.Surface.Make(W, H);

	if (!surface) {
		return null;
	}

	const canvas = surface.getCanvas();
	const cut = eraser(5);

	canvas.drawRect(PAGE, fill(color));

	for (const { box, pad } of holes) {
		const [x0, y0, x1, y1] = box;

		if (!(x1 > x0) || !(y1 > y0)) {
			continue;
		}

		canvas.drawRRect(
			{
				rect: {
					x: x0 - pad,
					y: y0 - pad,
					width: x1 - x0 + 2 * pad,
					height: y1 - y0 + 2 * pad,
				},
				rx: 10,
				ry: 10,
			},
			cut,
		);
	}

	if (face) {
		const r0 = D.R + 8;
		const r1 = r0 + 16;
		const disc = Skia.Paint();

		disc.setBlendMode(BlendMode.DstOut);
		disc.setShader(
			Skia.Shader.MakeRadialGradient(
				{ x: D.cx, y: D.cy },
				r1,
				[Skia.Color("black"), Skia.Color("transparent")],
				[r0 / r1, 1],
				TileMode.Clamp,
			),
		);
		canvas.drawCircle(D.cx, D.cy, r1, disc);
	}

	surface.flush();

	return surface.makeImageSnapshot();
}

function alphaAt(image: SkImage | null) {
	const pixels = image?.readPixels(0, 0, {
		width: W,
		height: H,
		colorType: ColorType.RGBA_8888,
		alphaType: AlphaType.Premul,
	});

	return (x: number, y: number) => {
		if (!pixels) {
			return 1;
		}

		const px = Math.max(0, Math.min(W - 1, Math.round(x)));
		const py = Math.max(0, Math.min(H - 1, Math.round(y)));
		const v = pixels[(py * W + px) * 4 + 3];

		return pixels instanceof Uint8Array ? v / 255 : v;
	};
}

function maskPaint(image: SkImage | null, style: "fill" | "stroke") {
	const p = Skia.Paint();

	p.setAntiAlias(true);

	if (style === "stroke") {
		p.setStyle(PaintStyle.Stroke);
		p.setStrokeCap(StrokeCap.Round);
	}

	if (image) {
		p.setShader(
			image.makeShaderOptions(
				TileMode.Decal,
				TileMode.Decal,
				FilterMode.Linear,
				MipmapMode.None,
			),
		);
	}

	return p;
}

function rays(x: number, y: number, rad: number, grow: number) {
	"worklet";

	let d = "";

	for (let k = 0; k < 4; k++) {
		const a = (k * Math.PI) / 4 + Math.PI / 8;
		const c = Math.cos(a);
		const s = Math.sin(a);
		const l = rad + (k % 2 ? 2 : 4) * grow;

		d += `M${(x - c * l).toFixed(2)} ${(y - s * l).toFixed(2)}L${(x + c * l).toFixed(2)} ${(y + s * l).toFixed(2)}`;
	}

	return Skia.Path.MakeFromSVGString(d);
}

type Word = { t: Text; x: number; w: number };
type Cap = { words: Word[]; top: number; size: number; dx: number };

function cap(
	fonts: BuildContext["fonts"],
	text: string,
	style: TextStyle,
	top: number,
): Cap {
	const line = makeLine(fonts, [{ text, style }]);
	const x0 = CX - line.w / 2;

	return {
		words: line.words.map((w) => ({ t: w.t, x: x0 + w.x, w: w.t.w })),
		top,
		size: style.size,
		dx: lead(style.size, style.spacing ?? 0),
	};
}

function capBoxes(c: Cap): Hole[] {
	const pad = 0.04 * c.size;

	return c.words.map((w) => ({
		box: [w.x - pad, c.top, w.x + w.w + pad, c.top + 1.27 * c.size],
		pad: 12,
	}));
}

function rotatedBox(x: number, y: number, w: number, h: number, deg: number) {
	const a = (deg * Math.PI) / 180;
	const cx = x + w / 2;
	const cy = y + h / 2;
	const pts = [
		[-w / 2, -h / 2],
		[w / 2, -h / 2],
		[w / 2, h / 2],
		[-w / 2, h / 2],
	].map(([u, v]) => [
		cx + u * Math.cos(a) - v * Math.sin(a),
		cy + u * Math.sin(a) + v * Math.cos(a),
	]);
	const xs = pts.map((p) => p[0]);
	const ys = pts.map((p) => p[1]);

	return [
		Math.min(...xs),
		Math.min(...ys),
		Math.max(...xs),
		Math.max(...ys),
	] as Box;
}

function build({ data, fonts, theme, density }: BuildContext) {
	const sleep = data.sleep;
	const type =
		sleep.type || typeOf(hoursOf(sleep.bedtime), hoursOf(sleep.wake));
	const m = model(sleep);
	const nights = m.nights;
	const n = nights.length;
	const first = nights[0];
	const k = Math.min(3, Math.max(1, density));
	const heroes = [0, m.iLong];
	const yearDays = data.daysInMonth.reduce((a, b) => a + b, 0);

	const mono = (text: string, size: number, spacing: number, color: string) =>
		makeText(fonts, text, {
			face: "mono",
			size,
			weight: 500,
			spacing,
			upper: true,
			color,
			height: 1,
		});
	const line = (size: number): TextStyle => ({
		face: "display",
		size,
		weight: 400,
		italic: true,
		spacing: -0.01,
		height: 1.15,
		color: theme.fg,
	});

	const started = `It started on ${dateOf(data, first.day, data.months)}.`;
	const cap1 = cap(
		fonts,
		started,
		line(started.length > 24 ? 28 : 32),
		CAP + 12 + 14,
	);
	const cap2 = cap(
		fonts,
		`Then ${plural(n - 1, "more night", "more nights")}.`,
		line(32),
		CAP + 12 + 14,
	);
	const eyebrow = mono(`Night one · ${hm(first.len)}`, 12, 0.16, theme.muted);

	const extreme = (given: { value: string; date: string }, i: number) =>
		given?.value && given?.date
			? given
			: { value: hm(nights[i].len), date: dateOf(data, nights[i].day) };
	const longest = extreme(sleep.longest, m.iLong);
	const shortest = extreme(sleep.shortest, m.iShort) as {
		value: string;
		date: string;
		hours?: number;
	};
	const shortH = shortest.hours ?? nights[m.iShort].len;
	const [q, punch] =
		shortH < SHORT_NIGHT
			? [`That ${shortest.value} night?`, "We won’t ask."]
			: ["Your shortest night?", `Still ${shortest.value}.`];
	const capQ = cap(fonts, q, line(32), CAP3);
	const capP = cap(fonts, punch, line(40), CAP3 + 1.27 * 32 + 4);

	const tag = (value: string, label: string, right: boolean) => {
		const b = makeText(fonts, value, {
			face: "display",
			size: 24,
			weight: 500,
			italic: true,
			spacing: -0.01,
			height: 1,
			color: theme.fg,
		});
		const small = mono(label, 10, 0.14, theme.muted);
		const w = Math.max(b.w, small.w);
		const x0 = right ? W / 2 - 16 - w : W / 2 + 16;

		return {
			b,
			small,
			bx: right ? x0 + w - b.w : x0,
			sx: right ? x0 + w - small.w : x0,
			box: [x0, 132, x0 + w, 132 + 24 + 5 + 10] as Box,
		};
	};
	const tagLong = tag(longest.value, `Longest · ${longest.date}`, true);
	const tagShort = tag(shortest.value, `Shortest · ${shortest.date}`, false);

	const time = (text: string) =>
		makeText(fonts, text, {
			face: "mono",
			size: 13,
			weight: 500,
			spacing: 0.1,
			height: 1,
			color: theme.fg,
		});
	const bedText = time(sleep.bedtime);
	const wakeText = time(sleep.wake);
	const bedX = m.late ? m.bedAt[0] + 10 : m.bedAt[0] - 10 - bedText.w;
	const bedY = m.bedAt[1] - LABEL_H / 2;
	const wakeX = m.wakeAt[0] + 3;
	const wakeY = m.wakeAt[1] - 0.3 * LABEL_H;

	const hours =
		sleep.hours > 0
			? sleep.hours
			: Math.round(nights.reduce((a, b) => a + b.len, 0));
	const full =
		sleep.hours > 0 && sleep.fullDays != null
			? sleep.fullDays
			: Math.floor(hours / 24);
	const digitStyle: TextStyle = {
		face: "display",
		size: CELL,
		weight: 380,
		spacing: -0.035,
		tabular: true,
		height: 1,
		color: theme.fg,
	};
	const glyphs = Array.from({ length: 10 }, (_, d) =>
		makeText(fonts, String(d), digitStyle),
	);
	const comma = makeText(fonts, ",", digitStyle);
	const cellW = Math.max(...glyphs.map((g) => g.w));
	const str = fmt(hours);
	const cols: { x: number; stop: number; col: number; w: number }[] = [];
	let numW = 0;
	let j = 0;

	for (const ch of str) {
		if (ch === ",") {
			cols.push({ x: numW, stop: 0, col: -1, w: comma.w });
			numW += comma.w;
		} else {
			cols.push({ x: numW, stop: j * 10 + Number(ch), col: j, w: cellW });
			numW += cellW;
			j++;
		}
	}

	const numX = CX - numW / 2;

	for (const c of cols) {
		c.x += numX;
	}

	const unit = makeText(fonts, "hours asleep.", {
		face: "display",
		size: 34,
		weight: 400,
		italic: true,
		spacing: -0.01,
		height: 1,
		color: theme.fg,
	});

	const plain: TextStyle = {
		face: "text",
		size: 20,
		weight: 400,
		height: 1.3,
		color: theme.muted,
	};
	const bold: TextStyle = {
		face: "display",
		size: 21,
		weight: 500,
		italic: true,
		height: 1.3,
		color: theme.fg,
	};
	const space =
		makeText(fonts, "x x", plain).w - 2 * makeText(fonts, "x", plain).w;
	const avg = sleep.avgNight ?? "";
	const end = avg ? "," : ".";
	const tail = n < 0.9 * yearDays ? `in ${plural(n, "night")}${end}` : end;
	const pieces = [
		{ t: makeText(fonts, "That's", plain), gap: space },
		{
			t: makeText(fonts, plural(full, "full day", "full days"), bold),
			gap: tail === end ? 0 : space,
		},
		{ t: makeText(fonts, tail, plain), gap: 0 },
	];
	const nightPieces = avg
		? [
				{ t: makeText(fonts, "about", plain), gap: space },
				{ t: makeText(fonts, avg, bold), gap: space },
				{ t: makeText(fonts, "a night.", plain), gap: 0 },
			]
		: [];
	const baseOf = (t: Text) => t.p.getLineMetrics()[0]?.baseline ?? t.h;
	const daysBase = Math.max(...pieces.map((p) => baseOf(p.t)));
	const daysW = pieces.reduce((a, p) => a + p.t.w + p.gap, 0);
	let dx = CX - daysW / 2;
	const days = pieces.map((p) => {
		const at = { t: p.t, x: dx, y: DAYS_TOP + daysBase - baseOf(p.t) };

		dx += p.t.w + p.gap;

		return at;
	});
	const nightW = nightPieces.reduce((a, p) => a + p.t.w + p.gap, 0);
	let nx = CX - nightW / 2;
	const perNight = nightPieces.map((p) => {
		const at = { t: p.t, x: nx, y: NIGHT_TOP + daysBase - baseOf(p.t) };

		nx += p.t.w + p.gap;

		return at;
	});

	const word = makeText(fonts, type.toLowerCase(), {
		face: "hand",
		size: 30,
		weight: 700,
		height: 1,
		color: theme.fg,
	});
	const note = placeNote(Math.round(word.w), m);
	const arrow =
		Skia.Path.MakeFromSVGString(arrowPath(note.S, note.E, note.flip)) ??
		Skia.Path.Make();
	const arrowLen = (() => {
		const it = Skia.ContourMeasureIter(arrow, false, 1);
		let len = 0;

		for (let c = it.next(); c; c = it.next()) {
			len += c.length();
		}

		return len;
	})();
	const ab = arrow.computeTightBounds();

	const ticks = Array.from({ length: n }, (_, i) => {
		const day = nights[Math.min(n - 1, Math.max(1, i))].day;
		const mm = monthAt(data, day);

		return { day: day - data.monthStart[mm], mon: mm };
	});
	const dayTexts = Array.from({ length: 31 }, (_, i) =>
		mono(String(i + 1), 12, 0.16, theme.muted),
	);
	const monTexts = MON.map((s) => mono(s, 12, 0.16, theme.muted));
	const tickSpace =
		mono("1 J", 12, 0.16, theme.muted).w -
		mono("1", 12, 0.16, theme.muted).w -
		mono("J", 12, 0.16, theme.muted).w;

	const holes: Hole[] = [
		...[cap1, cap2, capQ, capP].flatMap(capBoxes),
		{ box: [numX, TOTAL, numX + numW, TOTAL + CELL], pad: 12 },
		{ box: tagLong.box, pad: 12 },
		{ box: tagShort.box, pad: 12 },
		{ box: [bedX, bedY, bedX + bedText.w, bedY + LABEL_H], pad: 12 },
		{ box: [wakeX, wakeY, wakeX + wakeText.w, wakeY + LABEL_H], pad: 12 },
		{ box: rotatedBox(note.x, note.y, word.w, NOTE.h, -7), pad: 12 },
		{
			box: [
				CX - unit.w / 2,
				UNIT_TOP - 0.1485 * 34,
				CX + unit.w / 2,
				UNIT_TOP + 1.0956 * 34,
			],
			pad: 12,
		},
		{
			box: [CX - daysW / 2, DAYS_TOP, CX + daysW / 2, DAYS_TOP + 25.2],
			pad: 12,
		},
		...(nightW
			? [
					{
						box: [
							CX - nightW / 2,
							NIGHT_TOP,
							CX + nightW / 2,
							NIGHT_TOP + 25.2,
						] as Hole["box"],
						pad: 12,
					},
				]
			: []),
		{
			box: [
				CX - Math.max(eyebrow.w, 150) / 2,
				CAP,
				CX + Math.max(eyebrow.w, 150) / 2,
				CAP + 12,
			],
			pad: 12,
		},
		{ box: [CX - 75, CAP, CX + 75, CAP + 12], pad: 12 },
		{ box: [ab.x, ab.y, ab.x + ab.width, ab.y + ab.height], pad: 12 },
		{ box: [-20, -20, W + 20, 64], pad: 0 },
		{ box: [92, 724, 298, 880], pad: 0 },
	];

	const sky = chart(nights[m.iLong].day, m.bed);
	const keep = maskImage(holes, theme.fg, false);
	const rest = maskImage(holes, theme.fg, true);
	const restAlpha = alphaAt(rest);
	const restRot = (sky.lst * TAU) / 24;
	const restX = sky.list.map((s) => D.cx + Math.sin(s.a - restRot) * s.r);
	const restY = sky.list.map((s) => D.cy - Math.cos(s.a - restRot) * s.r);
	const restOn: number[] = [];

	for (let i = 0; i < sky.list.length; i++) {
		const x = restX[i];
		const y = restY[i];

		if (x < -4 || x > W + 4 || y < -4 || y > H + 4) {
			continue;
		}

		if (restAlpha(x, y) > 0.004) {
			restOn.push(i);
		}
	}

	const restLines = Skia.PathBuilder.Make();

	for (const [p, q] of sky.lines) {
		const x0 = restX[p];
		const y0 = restY[p];
		const x1 = restX[q];
		const y1 = restY[q];
		const L = Math.hypot(x1 - x0, y1 - y0);
		const g0 = (starSize(sky.list[p].mag) + 3) / L;
		const g1 = (starSize(sky.list[q].mag) + 3) / L;

		if (g0 + g1 >= 1) {
			continue;
		}

		restLines.moveTo(lerp(x0, x1, g0), lerp(y0, y1, g0));
		restLines.lineTo(lerp(x1, x0, g1), lerp(y1, y0, g1));
	}

	const restRays = sky.list.map((s, i) =>
		s.mag < 1.5 ? rays(restX[i], restY[i], starSize(s.mag), 1) : null,
	);

	const chunks: { pic: SkPicture; from: number; to: number; dry: number }[] =
		[];

	for (let c = 1; c < n; c += CHUNK) {
		const to = Math.min(n, c + CHUNK);

		chunks.push({
			pic: createPicture((canvas) => {
				drawBand(canvas, nights, c, to, heroes, 0, theme.fg);
			}),
			from: c,
			to,
			dry: nights[to - 1].s + T.arc + 0.6,
		});
	}

	const tDry = Math.max(...nights.map((x) => x.s + x.d + 0.6));

	const cut = Skia.Paint();

	cut.setAntiAlias(true);
	cut.setBlendMode(BlendMode.DstOut);
	cut.setStyle(PaintStyle.Stroke);
	cut.setStrokeCap(StrokeCap.Round);

	const fadeOut = (y0: number, y1: number, top: boolean) => {
		const p = Skia.Paint();

		p.setBlendMode(BlendMode.DstOut);
		p.setShader(
			Skia.Shader.MakeLinearGradient(
				{ x: 0, y: y0 },
				{ x: 0, y: y1 },
				top
					? [Skia.Color("black"), Skia.Color("transparent")]
					: [Skia.Color("transparent"), Skia.Color("black")],
				null,
				TileMode.Clamp,
			),
		);

		return p;
	};
	const keepIn = Skia.Paint();

	keepIn.setBlendMode(BlendMode.DstIn);

	const restLine = maskPaint(rest, "stroke");

	restLine.setStrokeWidth(0.8);
	restLine.setAlphaf(0.1);

	const restRay = maskPaint(rest, "stroke");

	restRay.setStrokeWidth(0.6);

	const lineP = stroke(theme.fg, 0.8);
	const rayP = stroke(theme.fg, 0.6);
	const plus = Skia.Paint();

	plus.setBlendMode(BlendMode.Plus);

	return {
		n,
		a0: nights.map((x) => x.a0),
		a1: nights.map((x) => x.a1),
		r: nights.map((x) => x.r),
		s: nights.map((x) => x.s),
		d: nights.map((x) => x.d),
		iLong: m.iLong,
		iShort: m.iShort,
		bandA0: m.bandA0,
		bandA1: m.bandA1,
		aBed: m.aBed,
		aWake: m.aWake,
		cam0: m.cam0,
		tDry,
		chunks,
		dry: bandImage(nights, heroes, 0, theme.fg, k),
		dim: bandImage(nights, heroes, 1, theme.fg, k),
		sky: {
			r: sky.list.map((s) => s.r),
			a: sky.list.map((s) => s.a),
			size: sky.list.map((s) => starSize(s.mag)),
			alpha: sky.list.map((s) => starAlpha(s.mag)),
			ph: sky.list.map((s) => s.ph),
			bright: sky.list.map((s) => s.mag < 1.5),
			lp: sky.lines.map((l) => l[0]),
			lq: sky.lines.map((l) => l[1]),
			lst: sky.lst,
			restX,
			restY,
			restOn,
			restRays,
			restLines: restLines.detach(),
		},
		keep,
		eyebrow,
		ticks,
		dayTexts,
		monTexts,
		tickSpace,
		cap1,
		cap2,
		capQ,
		capP,
		tagLong,
		tagShort,
		bedText,
		bedX,
		bedY,
		wakeText,
		wakeX,
		wakeY,
		glyphs,
		comma,
		cols,
		numX,
		numW,
		unit,
		days,
		daysW,
		perNight,
		nightW,
		note: { t: word, x: note.x, y: note.y, w: word.w },
		arrow,
		arrowLen,
		arrowBox: ab,
		paint: {
			ring: arcPaint(1, false, theme.fg),
			tick: arcPaint(1, false, theme.fg),
			night: arcPaint(1.15, false, theme.fg),
			hero: arcPaint(1.8, true, theme.fg),
			extreme: arcPaint(2.6, true, theme.fg),
			knock: stroke(theme.bg, 5),
			hand: stroke(theme.fg, 1.5),
			dot: fill(theme.fg),
			hub: fill(theme.bg),
			star: fill(theme.fg),
			lines: lineP,
			ray: rayP,
			cut,
			face: (() => {
				const p = Skia.Paint();

				p.setAntiAlias(true);
				p.setBlendMode(BlendMode.DstOut);

				return p;
			})(),
			keepIn,
			top: fadeOut(FADE.top[0], FADE.top[1], true),
			low: fadeOut(FADE.low[0], FADE.low[1], false),
			restLine,
			restStar: maskPaint(rest, "fill"),
			restRay,
			plus,
			mask: (() => {
				const p = Skia.Paint();

				p.setBlendMode(BlendMode.DstIn);

				return p;
			})(),
			arrow: stroke(theme.fg, 1.6),
		},
	};
}

type Scene = ReturnType<typeof build>;

type Cam = { z: number; ox: number; oy: number };

function cameraAt(t: number, s: Scene): Cam {
	"worklet";

	const k = inOutCubic(clamp((t - T.pull) / T.pullDur));
	const z = s.cam0.z ** (1 - k);
	const fx = lerp(s.cam0.fx, 0, k);
	const fy = lerp(s.cam0.fy, 0, k);
	const ax = lerp(s.cam0.ax, D.cx, k);
	const ay = lerp(s.cam0.ay, D.cy, k);

	return { z, ox: ax - z * fx, oy: ay - z * fy };
}

function spotAt(t: number) {
	"worklet";

	return (
		inOutCubic(clamp((t - T.spot) / 0.5)) -
		inOutCubic(clamp((t - T.spotOut) / 0.6))
	);
}

function arc(
	canvas: SkCanvas,
	r: number,
	a: number,
	b: number,
	paint: SkPaint,
) {
	"worklet";

	canvas.drawArc(
		{ x: -r, y: -r, width: 2 * r, height: 2 * r },
		((a - Math.PI / 2) * 180) / Math.PI,
		((b - a) * 180) / Math.PI,
		false,
		paint,
	);
}

function drawChart(canvas: SkCanvas, t: number, s: Scene, cam: Cam) {
	"worklet";

	const sky = s.sky;
	const fade = 1 - (1 - clamp((t - SKY.in) / SKY.inDur)) ** 2;
	const turn = inOutCubic(clamp(t / SKY.settle));
	const rot = ((sky.lst - 1.2 * (1 - turn)) * TAU) / 24;
	const grow = 1 + 0.35 * (cam.z - 1);
	const xs: number[] = [];
	const ys: number[] = [];

	for (let i = 0; i < sky.r.length; i++) {
		const a = sky.a[i] - rot;

		xs.push(cam.ox + cam.z * Math.sin(a) * sky.r[i]);
		ys.push(cam.oy - cam.z * Math.cos(a) * sky.r[i]);
	}

	let d = "";

	for (let k = 0; k < sky.lp.length; k++) {
		const p = sky.lp[k];
		const q = sky.lq[k];
		const x0 = xs[p];
		const y0 = ys[p];
		const x1 = xs[q];
		const y1 = ys[q];

		if (
			Math.max(x0, x1) < -10 ||
			Math.min(x0, x1) > W + 10 ||
			Math.max(y0, y1) < -10 ||
			Math.min(y0, y1) > H + 10
		) {
			continue;
		}

		const L = Math.hypot(x1 - x0, y1 - y0);
		const g0 = (grow * sky.size[p] + 3) / L;
		const g1 = (grow * sky.size[q] + 3) / L;

		if (g0 + g1 >= 1) {
			continue;
		}

		d += `M${lerp(x0, x1, g0).toFixed(2)} ${lerp(y0, y1, g0).toFixed(2)}L${lerp(x1, x0, g1).toFixed(2)} ${lerp(y1, y0, g1).toFixed(2)}`;
	}

	const lines = d ? Skia.Path.MakeFromSVGString(d) : null;

	if (lines) {
		s.paint.lines.setStrokeWidth(0.8 * (1 + 0.2 * (cam.z - 1)));
		s.paint.lines.setAlphaf(0.1 * fade);
		canvas.drawPath(lines, s.paint.lines);
	}

	const star = s.paint.star;
	const ray = s.paint.ray;

	ray.setStrokeWidth(0.6 * grow);

	for (let i = 0; i < xs.length; i++) {
		const x = xs[i];
		const y = ys[i];

		if (x < -4 || x > W + 4 || y < -4 || y > H + 4) {
			continue;
		}

		const rad = grow * sky.size[i];
		const tw = 0.85 + 0.15 * Math.sin(t * 1.3 + sky.ph[i]);
		const a = fade * tw * sky.alpha[i];

		star.setAlphaf(a);
		canvas.drawCircle(x, y, rad, star);

		if (sky.bright[i]) {
			const path = rays(x, y, rad, grow);

			if (path) {
				ray.setAlphaf(a);
				canvas.drawPath(path, ray);
			}
		}
	}
}

function cutDial(canvas: SkCanvas, t: number, s: Scene, cam: Cam) {
	"worklet";

	const px = 1 / cam.z;
	const p0 = clamp((t - s.s[0]) / s.d[0]);
	let i = 0;

	while (i + 1 < s.n && s.s[i + 1] <= t + 0.1) {
		i++;
	}

	const band = i > 0 ? clamp((t - T.rest + 0.1) / 0.3) : 0;
	const face = inOutCubic(clamp((t - T.ring) / T.ringDur));
	const cut = s.paint.cut;
	const soft = (r: number, a: number, b: number, half: number, k: number) => {
		const steps = [16, 0.3, 11, 0.35, 6, 0.5, 2, 1];

		for (let j = 0; j < steps.length; j += 2) {
			cut.setAlphaf(steps[j + 1] * k);
			cut.setStrokeWidth(2 * (half + steps[j] * px));
			arc(canvas, r, a, b, cut);
		}
	};

	canvas.save();
	canvas.translate(cam.ox, cam.oy);
	canvas.scale(cam.z, cam.z);

	if (p0 > 0 && face < 1) {
		soft(
			s.r[0],
			s.a0[0],
			s.a0[0] + (s.a1[0] - s.a0[0]) * outCubic(p0),
			1.5,
			1,
		);
	}

	if (band > 0 && face < 1) {
		soft(
			(D.rIn + s.r[i]) / 2,
			s.bandA0,
			s.bandA1,
			(s.r[i] - D.rIn) / 2 + 1,
			band,
		);
	}

	if (face > 0) {
		const r0 = D.R + 8;
		const r1 = r0 + 16 * px;
		const p = s.paint.face;

		p.setShader(
			Skia.Shader.MakeRadialGradient(
				{ x: 0, y: 0 },
				r1,
				[Skia.Color("black"), Skia.Color("transparent")],
				[r0 / r1, 1],
				TileMode.Clamp,
			),
		);
		p.setAlphaf(face);
		canvas.drawCircle(0, 0, r1, p);
	}

	canvas.restore();
}

function drawRestSky(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	const sky = s.sky;

	canvas.drawPath(sky.restLines, s.paint.restLine);

	const star = s.paint.restStar;
	const ray = s.paint.restRay;

	for (let k = 0; k < sky.restOn.length; k++) {
		const i = sky.restOn[k];
		const a = (0.85 + 0.15 * Math.sin(t * 1.3 + sky.ph[i])) * sky.alpha[i];

		star.setAlphaf(a);
		canvas.drawCircle(sky.restX[i], sky.restY[i], sky.size[i], star);

		const path = sky.restRays[i];

		if (path) {
			ray.setAlphaf(a);
			canvas.drawPath(path, ray);
		}
	}
}

function drawSky(canvas: SkCanvas, t: number, s: Scene, cam: Cam) {
	"worklet";

	if (t <= SKY.in) {
		return;
	}

	if (t >= SKY.settle) {
		drawRestSky(canvas, t, s);

		return;
	}

	canvas.saveLayer(undefined, PAGE);
	drawChart(canvas, t, s, cam);

	if (s.keep) {
		canvas.drawImageRectOptions(
			s.keep,
			{ x: 0, y: 0, width: W, height: H },
			PAGE,
			FilterMode.Linear,
			MipmapMode.None,
			s.paint.keepIn,
		);
	}

	cutDial(canvas, t, s, cam);
	canvas.restore();
}

function drawNights(canvas: SkCanvas, t: number, s: Scene, spot: number) {
	"worklet";

	let next = 1;

	if (spot <= 0) {
		for (let c = 0; c < s.chunks.length; c++) {
			const chunk = s.chunks[c];

			if (t < chunk.dry) {
				break;
			}

			canvas.drawPicture(chunk.pic);
			next = chunk.to;
		}
	}

	const night = s.paint.night;
	const hero = s.paint.hero;

	for (let i = s.n - 1; i >= 0; i--) {
		if (i > 0 && i < next) {
			continue;
		}

		const p = clamp((t - s.s[i]) / s.d[i]);

		if (p <= 0) {
			continue;
		}

		const fresh = 1 - clamp((t - s.s[i] - s.d[i]) / 0.6);
		const big = i === 0 || i === s.iLong;
		const paint = big ? hero : night;

		paint.setAlphaf(
			big
				? lerp(0.75, 1, fresh)
				: lerp(0.21, 0.9, fresh) * (1 - 0.65 * spot),
		);
		arc(
			canvas,
			s.r[i],
			s.a0[i],
			s.a0[i] + (s.a1[i] - s.a0[i]) * outCubic(p),
			paint,
		);
	}
}

function drawFaceLive(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	const rp = inOutCubic(clamp((t - T.ring) / T.ringDur));

	if (rp <= 0) {
		return;
	}

	const ring = s.paint.ring;
	const tick = s.paint.tick;

	ring.setAlphaf(0.3);
	arc(canvas, D.R, 0, rp * TAU, ring);

	for (let h = 0; h < 24; h++) {
		const a = (h / 24) * TAU;
		const seen = clamp((rp * TAU - a) / 0.5);

		if (seen <= 0) {
			continue;
		}

		const major = h % 6 === 0;
		const len = major ? 9 : 4;
		const sx = Math.sin(a);
		const sy = -Math.cos(a);

		tick.setAlphaf(seen * (major ? 0.7 : 0.4));
		tick.setStrokeWidth(major ? 1.4 : 1);
		canvas.drawLine(
			sx * (D.R - len),
			sy * (D.R - len),
			sx * D.R,
			sy * D.R,
			tick,
		);
	}
}

function drawBandImage(canvas: SkCanvas, s: Scene, spot: number) {
	"worklet";

	const dst = {
		x: D.cx - BAND,
		y: D.cy - BAND,
		width: 2 * BAND,
		height: 2 * BAND,
	};
	const put = (img: SkImage | null, paint: SkPaint | null) => {
		if (!img) {
			return;
		}

		canvas.drawImageRectOptions(
			img,
			{ x: 0, y: 0, width: img.width(), height: img.height() },
			dst,
			FilterMode.Linear,
			MipmapMode.None,
			paint,
		);
	};

	if (spot <= 0.001) {
		put(s.dry, null);

		return;
	}

	if (spot >= 0.999) {
		put(s.dim, null);

		return;
	}

	const a = Skia.Paint();

	a.setAlphaf(1 - spot);
	s.paint.plus.setAlphaf(spot);
	canvas.saveLayer(undefined, dst);
	put(s.dry, a);
	put(s.dim, s.paint.plus);
	canvas.restore();
}

function drawExtremes(canvas: SkCanvas, t: number, s: Scene, spot: number) {
	"worklet";

	const sp = clamp((t - T.short) / T.shortDur);
	const back = 1 - inOutCubic(clamp((t - T.spotOut) / 0.6));

	if (!(spot > 0 || (sp > 0 && back > 0))) {
		return;
	}

	const p = s.paint.extreme;
	const L = s.iLong;
	const S = s.iShort;

	if (spot > 0) {
		p.setAlphaf(spot);
		p.setStrokeWidth(2.6);
		arc(canvas, s.r[L], s.a0[L], s.a1[L], p);
	}

	if (sp > 0 && back > 0) {
		p.setAlphaf(lerp(0.85, 1, spot) * back);
		p.setStrokeWidth(lerp(1.8, 3.2, spot));
		arc(
			canvas,
			s.r[S],
			s.a0[S],
			s.a0[S] + (s.a1[S] - s.a0[S]) * outCubic(sp),
			p,
		);
	}
}

function drawHands(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	const hp = clamp((t - T.hands) / T.handsDur);

	if (hp <= 0) {
		return;
	}

	const e = outBack(hp);
	const grow = outCubic(clamp(hp / 0.45));
	const L = (D.R + 7) * grow;

	for (let k = 0; k < 2; k++) {
		const a = lerp(0, k === 0 ? s.aBed : s.aWake, e);
		const x = Math.sin(a) * L;
		const y = -Math.cos(a) * L;

		canvas.drawLine(0, 0, x, y, s.paint.knock);
		canvas.drawLine(0, 0, x, y, s.paint.hand);
		canvas.drawCircle(x, y, 2.6 * grow, s.paint.dot);
	}

	canvas.drawCircle(0, 0, 4.5, s.paint.hub);
	canvas.drawCircle(0, 0, 4.5, s.paint.hand);
}

function drawDial(canvas: SkCanvas, t: number, s: Scene, cam: Cam) {
	"worklet";

	if (t < T.first) {
		return;
	}

	const spot = spotAt(t);
	const ext = t < T.rest ? D.rIn + 3 : t < T.ring ? D.rOut + 3 : D.R + 11;
	const masked =
		cam.oy - cam.z * ext < FADE.top[1] ||
		cam.oy + cam.z * ext > FADE.low[0];

	if (masked) {
		canvas.saveLayer(undefined, PAGE);
	}

	if (t >= s.tDry) {
		drawBandImage(canvas, s, spot);
	}

	canvas.save();
	canvas.translate(cam.ox, cam.oy);
	canvas.scale(cam.z, cam.z);

	if (t < s.tDry) {
		drawFaceLive(canvas, t, s);
		drawNights(canvas, t, s, spot);
	}

	drawExtremes(canvas, t, s, spot);
	drawHands(canvas, t, s);
	canvas.restore();

	if (masked) {
		canvas.drawRect(
			{ x: -W, y: -H, width: 3 * W, height: H + FADE.top[1] },
			s.paint.top,
		);
		canvas.drawRect(
			{ x: -W, y: FADE.low[0], width: 3 * W, height: 2 * H },
			s.paint.low,
		);
		canvas.restore();
	}
}

function drawCap(
	canvas: SkCanvas,
	c: Cap,
	t: number,
	start: number,
	dur: number,
	stagger: number,
	bouncy: boolean,
	out: number,
) {
	"worklet";

	const lh = 1.15 * c.size;
	const boxH = 1.27 * c.size;
	const pad = 0.04 * c.size;

	for (let i = 0; i < c.words.length; i++) {
		const w = c.words[i];
		const p = clamp((t - start - i * stagger) / dur);

		if (p <= 0) {
			continue;
		}

		let dy = 1.35 * lh * (1 - (bouncy ? spring(p) : settle(p)));

		if (t >= out) {
			const q = clamp((t - out - i * 0.03) / 0.45);

			if (q >= 1) {
				continue;
			}

			dy = -1.4 * lh * cameraEase(q);
		}

		if (dy >= boxH) {
			continue;
		}

		canvas.save();
		canvas.clipRect(
			{ x: w.x - pad, y: c.top, width: w.w + 2 * pad, height: boxH },
			ClipOp.Intersect,
			true,
		);
		w.t.p.paint(canvas, w.x + c.dx, c.top + dy);
		canvas.restore();
	}
}

function drawEyebrows(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	const in1 = settle(clamp((t - B.b1) / 0.6));
	const a1 = in1 * (1 - cssEase(clamp((t - B.b2) / 0.3)));

	if (a1 > 0) {
		const y = CAP + (t < B.b2 ? 6 * (1 - in1) : 0);

		faded(
			canvas,
			a1,
			() => {
				s.eyebrow.p.paint(
					canvas,
					CX - s.eyebrow.w / 2 + NUDGE.eyebrow,
					y,
				);
			},
			{ x: 0, y: CAP - 4, width: W, height: 24 },
		);
	}

	const in2 = settle(clamp((t - B.b2 - 0.2) / 0.5));
	const a2 = in2 * (1 - cssEase(clamp((t - B.b3) / 0.3)));

	if (a2 <= 0) {
		return;
	}

	let done = 0;

	while (done < s.n && s.s[done] <= t) {
		done++;
	}

	const tick = s.ticks[Math.max(0, done - 1)];
	const dt = s.dayTexts[tick.day];
	const mt = s.monTexts[tick.mon];
	const x = CX - (dt.w + s.tickSpace + mt.w) / 2 + NUDGE.eyebrow;
	const y = CAP + (t < B.b3 ? 6 * (1 - in2) : 0);

	faded(
		canvas,
		a2,
		() => {
			dt.p.paint(canvas, x, y);
			mt.p.paint(canvas, x + dt.w + s.tickSpace, y);
		},
		{ x: 0, y: CAP - 4, width: W, height: 24 },
	);
}

function drawLabels(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	const bed = cssEase(clamp((t - B.b3) / 0.6));
	const wake = cssEase(clamp((t - B.b3 - 0.1) / 0.6));

	if (bed > 0) {
		faded(
			canvas,
			bed,
			() => {
				s.bedText.p.paint(canvas, s.bedX + NUDGE.time, s.bedY);
			},
			{
				x: s.bedX - 4,
				y: s.bedY - 4,
				width: s.bedText.w + 8,
				height: 21,
			},
		);
	}

	if (wake > 0) {
		faded(
			canvas,
			wake,
			() => {
				s.wakeText.p.paint(canvas, s.wakeX + NUDGE.time, s.wakeY);
			},
			{
				x: s.wakeX - 4,
				y: s.wakeY - 4,
				width: s.wakeText.w + 8,
				height: 21,
			},
		);
	}

	const out = 1 - cssEase(clamp((t - B.x4) / 0.5));
	const tags = [s.tagLong, s.tagShort];
	const starts = [B.x1, B.x2];

	for (let k = 0; k < 2; k++) {
		const g = tags[k];
		const a = t >= B.x4 ? out : cssEase(clamp((t - starts[k]) / 0.5));

		if (a <= 0) {
			continue;
		}

		faded(
			canvas,
			a,
			() => {
				g.b.p.paint(canvas, g.bx + NUDGE.tag, 132);
				g.small.p.paint(canvas, g.sx + NUDGE.small, 161);
			},
			{
				x: g.box[0] - 4,
				y: 126,
				width: g.box[2] - g.box[0] + 8,
				height: 52,
			},
		);
	}
}

function drawTotal(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	if (t < T.total) {
		return;
	}

	const a = cssEase(clamp((t - T.total) / 0.4));
	const top = TOTAL + 6 * (1 - a);
	const pos: number[] = [];
	let rolling = false;

	for (let i = 0; i < s.cols.length; i++) {
		const c = s.cols[i];

		if (c.col < 0) {
			pos.push(0);
			continue;
		}

		const p = clamp((t - T.total) / (1.1 + c.col * 0.18));

		if (p < 1) {
			rolling = true;
		}

		pos.push(c.stop * outQuart(p));
	}

	const layer = rolling || a < 0.999;
	const bounds = {
		x: s.numX - 4,
		y: top - 20,
		width: s.numW + 8,
		height: CELL + 40,
	};

	if (layer) {
		const p = Skia.Paint();

		p.setAlphaf(a);
		canvas.saveLayer(p, bounds);
	}

	for (let i = 0; i < s.cols.length; i++) {
		const c = s.cols[i];

		if (c.col < 0) {
			s.comma.p.paint(
				canvas,
				c.x + (c.w - s.comma.w) / 2 + NUDGE.digit,
				top,
			);
			continue;
		}

		const k0 = Math.floor(pos[i]);
		const frac = pos[i] - k0;

		canvas.save();
		canvas.clipRect(
			{ x: c.x, y: top, width: c.w, height: CELL },
			ClipOp.Intersect,
			true,
		);

		for (let k = 0; k < (frac > 0.0001 ? 2 : 1); k++) {
			const g = s.glyphs[(k0 + k) % 10];

			g.p.paint(
				canvas,
				c.x + (c.w - g.w) / 2 + NUDGE.digit,
				top + (k - frac) * CELL,
			);
		}

		canvas.restore();
	}

	if (rolling) {
		s.paint.mask.setShader(
			Skia.Shader.MakeLinearGradient(
				{ x: 0, y: top },
				{ x: 0, y: top + CELL },
				[
					Skia.Color("transparent"),
					Skia.Color("black"),
					Skia.Color("black"),
					Skia.Color("transparent"),
				],
				[0, 0.13, 0.9, 1],
				TileMode.Clamp,
			),
		);

		for (let i = 0; i < s.cols.length; i++) {
			const c = s.cols[i];

			if (c.col >= 0) {
				canvas.drawRect(
					{ x: c.x, y: top, width: c.w, height: CELL },
					s.paint.mask,
				);
			}
		}
	}

	if (layer) {
		canvas.restore();
	}

	const u = settle(clamp((t - B.b5) / 0.8));

	if (u > 0) {
		const y = UNIT_TOP + 6 * (1 - u);

		faded(
			canvas,
			u,
			() => {
				s.unit.p.paint(canvas, CX - s.unit.w / 2 + NUDGE.unit, y);
			},
			{
				x: CX - s.unit.w / 2 - 10,
				y: y - 10,
				width: s.unit.w + 20,
				height: 60,
			},
		);
	}

	const dd = settle(clamp((t - B.b6) / 0.8));

	if (dd > 0) {
		const dy = 6 * (1 - dd);

		faded(
			canvas,
			dd,
			() => {
				for (let i = 0; i < s.days.length; i++) {
					const p = s.days[i];

					p.t.p.paint(canvas, p.x, p.y + dy);
				}
			},
			{
				x: CX - s.daysW / 2 - 10,
				y: DAYS_TOP - 10 + dy,
				width: s.daysW + 20,
				height: 50,
			},
		);
	}

	const nd = settle(clamp((t - B.b6n) / 0.8));

	if (nd > 0 && s.perNight.length) {
		const ny = 6 * (1 - nd);

		faded(
			canvas,
			nd,
			() => {
				for (let i = 0; i < s.perNight.length; i++) {
					const p = s.perNight[i];

					p.t.p.paint(canvas, p.x, p.y + ny);
				}
			},
			{
				x: CX - s.nightW / 2 - 10,
				y: NIGHT_TOP - 10 + ny,
				width: s.nightW + 20,
				height: 50,
			},
		);
	}
}

function drawNote(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	const p = clamp((t - B.b7) / 0.7);

	if (p <= 0) {
		return;
	}

	const inset = lerp(1, -0.1, bezier(0.4, 0.1, 0.3, 1, p));
	const nt = s.note;
	const cx = nt.x + nt.w / 2;
	const cy = nt.y + NOTE.h / 2;

	canvas.save();
	canvas.translate(cx, cy);
	canvas.rotate(-7, 0, 0);
	canvas.translate(-cx, -cy);
	canvas.clipRect(
		{ x: nt.x, y: nt.y, width: nt.w * (1 - inset), height: NOTE.h },
		ClipOp.Intersect,
		true,
	);
	nt.t.p.paint(canvas, nt.x, nt.y);
	canvas.restore();

	const q = clamp((t - B.b7 - 0.55) / 0.5);

	if (q <= 0) {
		return;
	}

	const e = settle(q);
	const paint = s.paint.arrow;

	if (e < 0.999) {
		paint.setPathEffect(
			Skia.PathEffect.MakeDash(
				[s.arrowLen, s.arrowLen],
				s.arrowLen * (1 - e),
			),
		);
		canvas.drawPath(s.arrow, paint);
		paint.setPathEffect(null);

		return;
	}

	canvas.drawPath(s.arrow, paint);
}

export const sleep = defineSlide<Scene>({
	id: "sleep",
	name: "Sleep",
	ink: ink.indigo,
	theme: "inverted",
	dur: 13,
	skip: skips.sleep,
	build,
	taps: (s) => [
		{
			at: T.total + 1.1 + Math.max(0, ...s.cols.map((c) => c.col)) * 0.18,
			strong: true,
		},
	],
	draw(canvas, t, s) {
		"worklet";

		const cam = cameraAt(t, s);

		drawSky(canvas, t, s, cam);
		drawDial(canvas, t, s, cam);
		drawLabels(canvas, t, s);
		drawNote(canvas, t, s);
		drawEyebrows(canvas, t, s);
		drawCap(canvas, s.cap1, t, B.b1 + 0.1, 0.75, 0.075, false, B.b2);
		drawCap(canvas, s.cap2, t, B.b2 + 0.3, 0.75, 0.075, false, B.b3);
		drawCap(canvas, s.capQ, t, B.x2 + 0.15, 0.75, 0.075, false, B.x4);
		drawCap(canvas, s.capP, t, B.x3, 0.8, 0.11, true, B.x4);
		drawTotal(canvas, t, s);
	},
});
