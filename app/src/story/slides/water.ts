import {
	BlendMode,
	BlurStyle,
	ClipOp,
	FilterMode,
	MipmapMode,
	PathOp,
	type SkCanvas,
	type SkImage,
	Skia,
	type SkPaint,
	type SkPath,
	StrokeCap,
	StrokeJoin,
	TileMode,
} from "@shopify/react-native-skia";
import { wholeLitres } from "@/data/figures";
import { ink } from "@/theme/ink";
import {
	bezier,
	clamp,
	cssEase,
	fmt,
	inOutCubic,
	lerp,
	outCubic,
	phase,
	settle,
} from "../motion";
import { eraser, faded, fill, stroke } from "../paint";
import { seeded } from "../random";
import { skips } from "../shown";
import { type BuildContext, defineSlide, page, safe } from "../slide";
import { makeText, type Text, type TextStyle } from "../text";

const PX = safe.x;
const PY = safe.top;
const WIDTH = safe.w;
const TOP = 54 - PY;
const BOT = 774 - PY;
const END = 9;

const NUMBER_WORDS = [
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
const FRACTIONS: [number, string][] = [
	[1 / 10, "a tenth"],
	[1 / 5, "a fifth"],
	[1 / 4, "a quarter"],
	[1 / 3, "a third"],
	[1 / 2, "half"],
	[2 / 3, "two-thirds"],
	[3 / 4, "three-quarters"],
	[1, "a whole"],
];
const NOTE = "and a bit";

const BASIN = "M5 22 C5 44 15 54 32 54 L68 54 C85 54 95 44 95 22";
const RIM = "M1 22 H99";
const FEET = "M27 53 C26 58 23 61 18 62 M73 53 C74 58 77 61 82 62";
const TAP = "M88 22 V11 C88 5.5 80 5.5 78 10 M84.5 15 H91.5";
const SPOUT = { x: 78, y: 11 };
const EMPTY = 57;
const FULL = 27;
const BOTTOM = 54;
const TUB_TOP = 5.7;
const TUB_FLOOR = 61 / 0.96;
const TUB_ROW = 100 / 0.96;

const HERO = { y0: 266, s1: 0.6, top: 24, bottom: 104, x: -4 };
const CAP = { top: 3, bottom: 70, line: 50.4 };
const NOTE_W = 90;
const NOTE_BELOW = 46;
const GAP = 66;

const ROLL = 0.5;
const RISE = [2.45, 0.75];
const PULL = [3.95, 0.85];

const NUM = { size: 112, cell: 168, sep: [-0.04, 0.06] };
const UNIT = { x: 6, y: 168 - 34, size: 38, h: 38 * 1.15 };
const KICK = { y: 238, size: 22, h: 22 * 1.2 };
const REVEAL_PAD = 0.08 * 16;
const WORD_H = 42 * 1.2;
const ABOUT_H = 21 * 1.3;
const NOTE_H = 27;

const BG_ALPHA = 0.13;
const KO_BLUR = 9;
const ART = { x: -20, y: -20, w: page.w + 40, h: page.h + 40 };

type Story = {
	part: boolean;
	n: number;
	last: number;
	said: number;
	words: string[];
	lead: string;
	frac: string;
	lines: number;
	note: boolean;
};

const word = (k: number) => NUMBER_WORDS[k - 1] || fmt(k);

function story(litres: number): Story {
	const b = litres / 200;

	if (b < 0.95) {
		let [f, frac] = FRACTIONS[0];

		for (const [v, name] of FRACTIONS) {
			if (Math.abs(b - v) < Math.abs(b - f)) {
				f = v;
				frac = name;
			}
		}

		const d = b - f;
		const lead =
			Math.abs(d) <= 0.02
				? "That's about"
				: d < 0
					? "That's nearly"
					: "That's over";
		const short = frac === "half" || frac === "a whole";

		return {
			part: true,
			n: 1,
			last: b,
			said: 0,
			words: [],
			lead,
			frac,
			lines: short ? 1 : 2,
			note: false,
		};
	}

	const whole = Math.floor(b + 1e-6);
	const rem = Math.round((b - whole) * 100) / 100;
	const extra = rem >= 0.1;
	const said = rem >= 0.5 ? whole + 1 : whole;

	return {
		part: false,
		n: extra ? whole + 1 : whole,
		last: extra ? rem : 1,
		said,
		words: Array.from({ length: said }, (_, k) => word(k + 1)),
		lead: "That's about",
		frac: "",
		lines: 1,
		note: extra && rem < 0.5,
	};
}

function layout(S: Story) {
	const capV = CAP.bottom - CAP.top + (S.lines - 1) * CAP.line;
	const heroV = HERO.bottom - HERO.top;
	const target = BOT - TOP - heroV - capV - 4 * GAP;
	let best: {
		score: number;
		s: number;
		cols: number;
		rows: number;
		colW: number;
		x0: number;
		below: boolean;
	} | null = null;

	for (let cols = 1; cols <= Math.min(S.n, 6); cols++) {
		if (cols === 1 && S.n > 2) {
			continue;
		}

		const rows = Math.ceil(S.n / cols);
		const fitW =
			cols === 1
				? S.n === 1
					? 2.8
					: 1.8
				: WIDTH / (100 * cols + 28 * (cols - 1));
		const fitV = (extra: number) =>
			(target - extra) / ((rows - 1) * TUB_ROW + TUB_FLOOR - TUB_TOP);

		for (const below of S.note ? [false, true] : [false]) {
			const s = Math.min(fitW, fitV(below ? NOTE_BELOW : 0));
			const tw = 100 * s;
			let colW = cols > 1 ? (WIDTH - tw) / (cols - 1) : 0;

			if (cols > 1 && colW - tw > 0.6 * tw) {
				colW = tw * 1.35;
			}

			const x0 =
				cols === 1
					? S.note
						? 0
						: (WIDTH - tw) / 2
					: (WIDTH - tw - (cols - 1) * colW) / 2;
			const lastCol = (S.n - 1) % cols;
			const right = x0 + lastCol * colW + 99 * s;

			if (S.note && !below && right + 43 + NOTE_W > WIDTH + 2) {
				continue;
			}

			const score = s * (below ? 0.85 : 1);

			if (!best || score > best.score) {
				best = { score, s, cols, rows, colW, x0, below };
			}

			break;
		}
	}

	const { s, cols, rows, colW, x0, below } = best ?? {
		s: 1,
		cols: 1,
		rows: 1,
		colW: 0,
		x0: 0,
		below: false,
	};
	const rowH = TUB_ROW * s;
	const xs = Array.from({ length: S.n }, (_, i) => x0 + (i % cols) * colW);
	const ys = Array.from(
		{ length: S.n },
		(_, i) => Math.floor(i / cols) * rowH,
	);
	const floorY = (r: number) => r * rowH + TUB_FLOOR * s;
	const noteH = S.note && below ? NOTE_BELOW : 0;
	const plateV = floorY(rows - 1) + noteH - TUB_TOP * s;
	const gap = (BOT - TOP - heroV - plateV - capV) / 4;
	const heroY = TOP + gap - HERO.top;
	const plateTop = heroY + HERO.bottom + gap - TUB_TOP * s;
	const capTop = plateTop + floorY(rows - 1) + noteH + gap - CAP.top;
	const tub1 = { x: xs[0] + 50 * s, y: 34 * s };
	const zoom = S.n === 1 ? 1 : 2.4 / s;
	const plateH = floorY(rows - 1) + noteH + 3;
	const mid = Math.min(
		(heroY + HERO.bottom + capTop + CAP.top) / 2 - plateTop,
		plateH - 28 * s * zoom - 2,
	);
	const close =
		S.n === 1 ? { ...tub1, s: 1 } : { x: WIDTH / 2, y: mid, s: zoom };

	return {
		s,
		cols,
		rows,
		below,
		xs,
		ys,
		floors: Array.from({ length: rows }, (_, r) => floorY(r)),
		heroY,
		plateTop,
		capTop,
		tub1,
		close,
		plateH,
		k: (0.96 / s) ** 0.6,
	};
}

type Layout = ReturnType<typeof layout>;

function timing(S: Story) {
	const tub1 = S.n === 1 ? 3.0 : 2.85;
	const fills = [S.n === 1 ? [3.55, 1.2] : [3.4, 0.75]];
	const durs = [
		0.42, 0.38, 0.34, 0.31, 0.29, 0.27, 0.26, 0.25, 0.24, 0.23, 0.22,
	];
	const dur = (i: number) =>
		i === S.n - 1 && S.last < 1
			? 0.35
			: durs[Math.min(i - 1, durs.length - 1)];
	const first = 4.57;
	let stagger = 0;

	for (let i = 1; i < S.n - 1; i++) {
		stagger += dur(i) * 0.72;
	}

	const k =
		S.n > 1
			? Math.min(
					1,
					(6.0 - first - dur(S.n - 1)) / Math.max(stagger, 1e-6),
				)
			: 1;

	for (let i = 1, s = first; i < S.n; i++) {
		fills.push([s, dur(i)]);
		s += dur(i) * 0.72 * k;
	}

	const fillEnd = fills.map(([a, b]) => a + b);
	const step = Math.min(0.06, 0.66 / S.n);

	return {
		fillStart: fills.map(([a]) => a),
		fillDur: fills.map(([, b]) => b),
		fillEnd,
		noteAt: fillEnd[S.n - 1] - 0.05,
		cap: S.part ? fillEnd[0] - 0.25 : 2.9,
		draw: Array.from({ length: S.n }, (_, i) =>
			i === 0 ? tub1 : PULL[0] + 0.2 + i * step,
		),
		floorAt: S.n === 1 ? tub1 + 0.2 : PULL[0] + 0.3,
	};
}

type Shore = { path: SkPath; dx: number; delay: number; op: number };

function shores(L: Layout) {
	const rnd = seeded(9);
	const out: Shore[] = [];
	const side = (dir: number, base: number, heads: number[][], n: number) => {
		const ph = [rnd(), rnd(), rnd(), rnd()].map((v) => v * Math.PI * 2);

		for (let i = 0; i < n; i++) {
			const a = 0.78 ** i;
			const d = 3 + 5.5 * i + 0.9 * i * i;
			const b = Skia.PathBuilder.Make();

			for (let y = -12; y <= 856; y += 6) {
				let c =
					base +
					16 * Math.sin(y / 190 + ph[0]) +
					5 * Math.sin(y / 61 + ph[1]) +
					2.2 * a * Math.sin(y / 19 + ph[2]) +
					1.2 * a * Math.sin(y / 9 + ph[3]);

				for (const [h, amp, sig] of heads) {
					c +=
						amp *
						(1 - 0.05 * i) *
						Math.exp(-(((y - h) / (sig + 5 * i)) ** 2));
				}

				const x =
					Math.round((dir > 0 ? c + d : page.w - c - d) * 10) / 10;

				if (y === -12) {
					b.moveTo(x, y);
				} else {
					b.lineTo(x, y);
				}
			}

			out.push({
				path: b.detach(),
				dx: Math.round(-dir * d * 10) / 10,
				delay: Math.round((0.05 + i * 0.05) * 100) / 100,
				op: Math.round((1 - (0.7 * i) / (n - 1)) * 100) / 100,
			});
		}
	};

	side(
		-1,
		-8,
		[
			[PY + L.heroY + 66, 44, 46],
			[PY + L.capTop + 46, 30, 40],
		],
		8,
	);
	side(1, -64, [[836, 92, 60]], 5);

	return out;
}

function svgPath(d: string) {
	return Skia.Path.MakeFromSVGString(d) ?? Skia.Path.Make();
}

function lengthOf(path: SkPath) {
	const it = Skia.ContourMeasureIter(path, false, 1);
	let len = 0;

	for (let c = it.next(); c; c = it.next()) {
		len += c.length();
	}

	return len;
}

function line(path: SkPath) {
	return { path, len: lengthOf(path) };
}

function noteGeometry(S: Story, L: Layout) {
	if (!S.note) {
		return null;
	}

	const i = S.n - 1;
	const x = L.xs[i];
	const y = L.ys[i];
	const s = L.s;

	if (!L.below) {
		const R = x + 99 * s;
		const Y = y + 47 * s;

		return {
			arrow: `M${R + 37} ${Y + 2} C${R + 25} ${Y + 10} ${R + 15} ${Y + 7} ${R + 6} ${Y} M${R + 6} ${Y} l7 -.5 M${R + 6} ${Y} l1.5 6.5`,
			x: R + 43,
			y: Y - 23,
			keep: [x + 99 * s + 2, y + 47 * s - 28, 43 + NOTE_W + 4, 46],
		};
	}

	const F = L.floors[Math.floor(i / L.cols)];
	const tx = Math.min(x + 4, WIDTH - NOTE_W - 8);
	const ty = F + 9;
	const ax = tx + NOTE_W + 1;
	const ay = ty + 15;
	const tipX = Math.min(x + 95 * s, WIDTH - 4);
	const tipY = y + 50 * s;

	return {
		arrow: `M${ax} ${ay} C${ax + 9} ${ay - 3} ${tipX + 3} ${tipY + 16} ${tipX} ${tipY} M${tipX} ${tipY} l-4.2 5.6 M${tipX} ${tipY} l5.4 4`,
		x: tx,
		y: ty,
		keep: [tx - 4, F + 4, NOTE_W + 22, 44],
	};
}

function scene({ data, fonts, theme }: BuildContext) {
	const litres = wholeLitres(data.water?.litres);
	const S = story(litres);
	const L = layout(S);
	const T = timing(S);

	const odo: TextStyle = {
		face: "display",
		size: NUM.size,
		weight: 340,
		opsz: 144,
		spacing: -0.03,
		height: NUM.cell / NUM.size,
		tabular: true,
		color: theme.fg,
	};
	const digits = Array.from({ length: 10 }, (_, d) =>
		makeText(fonts, String(d), odo),
	);
	const comma = makeText(fonts, ",", odo);
	const cw = Math.max(...digits.map((d) => d.w));
	const nudge = 0.015 * NUM.size;
	const cols: { x: number; travel: number }[] = [];
	const seps: number[] = [];
	let x = 0;

	for (const ch of fmt(litres)) {
		if (ch === ",") {
			x += NUM.sep[0] * NUM.size;
			seps.push(x);
			x += comma.w + NUM.sep[1] * NUM.size;
			continue;
		}

		cols.push({ x, travel: (cols.length + 1) * 10 + Number(ch) });
		x += cw;
	}

	const numW = x;
	const unit = makeText(
		fonts,
		`${litres === 1 ? "litre" : "litres"} of water`,
		{
			face: "display",
			size: UNIT.size,
			weight: 400,
			italic: true,
			opsz: 72,
			height: 1.15,
			color: theme.fg,
		},
	);
	const heroW = Math.max(numW, UNIT.x + unit.w);
	const kicker = makeText(fonts, "Glass by glass, you drank", {
		face: "text",
		size: KICK.size,
		italic: true,
		height: 1.2,
		color: theme.muted,
	});

	const about = makeText(fonts, S.lead, {
		face: "text",
		size: 21,
		italic: true,
		height: 1.3,
		color: theme.muted,
	});
	const big: TextStyle = {
		face: "display",
		size: 42,
		weight: 400,
		opsz: 96,
		spacing: -0.015,
		height: 1.2,
		color: theme.fg,
	};
	const bigIt = { ...big, italic: true };
	const words = S.words.map((w) => makeText(fonts, w, bigIt));
	const bath = makeText(fonts, " bathtub", big);
	const plural = makeText(fonts, "s", big);
	const stop = makeText(fonts, ".", big);
	const pieces: { t: Text; x: number; y: number }[] = [];

	if (S.part) {
		const head = makeText(
			fonts,
			S.frac === "half" ? "half" : S.frac,
			bigIt,
		);
		const tail = makeText(
			fonts,
			S.frac === "half"
				? " a bathtub."
				: S.frac === "a whole"
					? " bathtub."
					: " of",
			big,
		);

		pieces.push({ t: head, x: 0, y: 0 }, { t: tail, x: head.w, y: 0 });

		if (S.lines > 1) {
			pieces.push({
				t: makeText(fonts, "a bathtub.", big),
				x: 0,
				y: WORD_H,
			});
		}
	}

	const bigW = S.part
		? Math.max(...pieces.map((p) => p.x + p.t.w))
		: (words[words.length - 1]?.w ?? 0) +
			bath.w +
			(S.said > 1 ? plural.w : 0) +
			stop.w;

	const note = noteGeometry(S, L);
	const noteText = makeText(fonts, NOTE, {
		face: "hand",
		size: 27,
		weight: 500,
		height: 1,
		color: theme.fg,
	});

	const koSrc = svgPath(`${BASIN} Z ${RIM} ${TAP} ${FEET}`);
	const koLine = Skia.Path.Stroke(koSrc, {
		width: 16,
		join: StrokeJoin.Round,
		cap: StrokeCap.Butt,
	});
	const koTub =
		(koLine && Skia.Path.MakeFromOp(koSrc, koLine, PathOp.Union)) ?? koSrc;

	const mask = Skia.Paint();

	mask.setBlendMode(BlendMode.DstIn);
	mask.setShader(
		Skia.Shader.MakeLinearGradient(
			{ x: 0, y: 0 },
			{ x: 0, y: NUM.cell },
			[
				Skia.Color("transparent"),
				Skia.Color("black"),
				Skia.Color("black"),
				Skia.Color("transparent"),
			],
			[0, 0.24, 0.76, 1],
			TileMode.Clamp,
		),
	);

	const group = Skia.Paint();

	group.setAlphaf(BG_ALPHA);

	const glint = stroke(theme.bg, 0.9 * L.k);

	glint.setAlphaf(0.55);
	glint.setPathEffect(Skia.PathEffect.MakeDash([16, 7, 4, 11], 0));

	const floor = stroke(theme.line, 1);
	const lines = shores(L);
	const still = Math.max(
		PULL[0] + PULL[1],
		T.draw[S.n - 1] + 0.35,
		T.cap + 0.1,
		S.note ? T.noteAt : 0,
		Math.max(...lines.map((l) => l.delay)) + 1.3,
	);

	return {
		n: S.n,
		part: S.part,
		last: S.last,
		said: S.said,
		lines: S.lines,
		s: L.s,
		xs: L.xs,
		ys: L.ys,
		floors: L.floors,
		heroY: L.heroY,
		plateTop: L.plateTop,
		plateH: L.plateH,
		capTop: L.capTop,
		tub1: L.tub1,
		close: L.close,
		...T,
		digits,
		comma,
		cw,
		digitX: digits.map((d) => (cw - d.w) / 2 + nudge),
		sepX: seps.map((x) => x + nudge),
		cols,
		numW,
		landed: ROLL + 1 + (cols.length - 1) * 0.28,
		unit,
		heroW,
		kicker,
		about,
		words,
		wordW: words.map((w) => w.w),
		bath,
		plural,
		stop,
		pieces,
		bigW,
		note: note && {
			...line(svgPath(note.arrow)),
			x: note.x,
			y: note.y,
			keep: note.keep,
			text: noteText,
		},
		basin: line(svgPath(BASIN)),
		rim: line(svgPath(RIM)),
		tap: line(svgPath(TAP)),
		feet: line(svgPath(FEET)),
		basinClip: svgPath(`${BASIN} Z`),
		koTub,
		shores: lines,
		artReady: Math.max(...lines.map((l) => l.delay)) + 1.3,
		still,
		art: null as SkImage | null,
		final: null as SkImage | null,
		paint: {
			water: fill(theme.fg),
			ink: stroke(theme.fg, 2.1 * L.k),
			stream: stroke(theme.fg, 1.8 * L.k),
			glint,
			floor,
			arrow: stroke(theme.fg, 1.5),
			shore: stroke(theme.fg, 1),
			mask,
			group,
			fade: Skia.Paint(),
			erase: eraser(KO_BLUR),
			koNear: eraser(KO_BLUR / (L.close.s * L.s)),
			koFar: eraser(KO_BLUR / L.s),
			koTub: eraser(KO_BLUR / L.s),
			image: Skia.Paint(),
		},
	};
}

type Scene = ReturnType<typeof scene>;

type View = {
	heroY: number;
	heroS: number;
	kf: number;
	c: number;
	sc: number;
	tx: number;
	ty: number;
};

function view(t: number, s: Scene): View {
	"worklet";

	const r = inOutCubic(phase(t, RISE[0], RISE[1]));
	const c = inOutCubic(phase(t, PULL[0], PULL[1]));
	const sc = s.close.s ** (1 - c);
	const cx = lerp(s.close.x, s.tub1.x, c);
	const cy = lerp(s.close.y, s.tub1.y, c);

	return {
		heroY: lerp(HERO.y0, s.heroY, r),
		heroS: lerp(1, HERO.s1, r),
		kf: clamp((t - RISE[0] + 0.1) / 0.35),
		c,
		sc,
		tx: cx - sc * s.tub1.x,
		ty: cy - sc * s.tub1.y,
	};
}

function drawn(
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

	if (p >= 0.9999) {
		canvas.drawPath(path, paint);

		return;
	}

	paint.setPathEffect(Skia.PathEffect.MakeDash([len, len], (1 - p) * len));
	canvas.drawPath(path, paint);
	paint.setPathEffect(null);
}

function drawImage(canvas: SkCanvas, image: SkImage, paint: SkPaint) {
	"worklet";

	canvas.drawImageRectOptions(
		image,
		{ x: 0, y: 0, width: image.width(), height: image.height() },
		{ x: ART.x, y: ART.y, width: ART.w, height: ART.h },
		FilterMode.Linear,
		MipmapMode.None,
		paint,
	);
}

function keepOut(canvas: SkCanvas, t: number, s: Scene, v: View) {
	"worklet";

	const e = s.paint.erase;
	const rect = (x: number, y: number, w: number, h: number, a: number) => {
		if (a <= 0.001) {
			return;
		}

		e.setAlphaf(a);
		canvas.drawRect({ x, y, width: w, height: h }, e);
	};

	rect(6, 24, 378, 42, 1);
	e.setAlphaf(1);
	canvas.drawRRect(
		{ rect: { x: 88, y: 722, width: 214, height: 140 }, rx: 40, ry: 40 },
		e,
	);
	rect(PX - 6, PY + KICK.y - 4 - v.kf * 26, s.kicker.w + 12, 36, 1 - v.kf);
	rect(
		PX + HERO.x - 6 * v.heroS,
		PY + v.heroY + 34 * v.heroS,
		(s.heroW + 12) * v.heroS,
		146 * v.heroS,
		1,
	);

	const ko =
		v.c <= 0 ? s.paint.koNear : v.c >= 1 ? s.paint.koFar : s.paint.koTub;

	if (v.c > 0 && v.c < 1) {
		ko.setMaskFilter(
			Skia.MaskFilter.MakeBlur(
				BlurStyle.Normal,
				KO_BLUR / (v.sc * s.s),
				true,
			),
		);
	}

	canvas.save();
	canvas.translate(PX + v.tx, PY + s.plateTop + v.ty);
	canvas.scale(v.sc, v.sc);

	for (let i = 0; i < s.n; i++) {
		const a = clamp((t - s.draw[i]) / 0.35);

		if (a <= 0.001) {
			continue;
		}

		ko.setAlphaf(a);
		canvas.save();
		canvas.translate(s.xs[i], s.ys[i]);
		canvas.scale(s.s, s.s);
		canvas.drawPath(s.koTub, ko);
		canvas.restore();
	}

	canvas.restore();

	const ca = clamp((t - s.cap + 0.3) / 0.4);
	const capY = PY + s.capTop;

	rect(PX - 6, capY, s.about.w + 12, ABOUT_H, ca);
	rect(
		PX - 6,
		capY + ABOUT_H + REVEAL_PAD,
		s.bigW + 12,
		s.lines * WORD_H,
		ca,
	);

	if (s.note) {
		const [x, y, w, h] = s.note.keep;

		rect(
			PX + x,
			PY + s.plateTop + y,
			w,
			h,
			clamp((t - s.noteAt + 0.3) / 0.3),
		);
	}
}

function drawShores(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	if (s.art && t >= s.artReady) {
		drawImage(canvas, s.art, s.paint.image);

		return;
	}

	const paint = s.paint.shore;

	for (let i = 0; i < s.shores.length; i++) {
		const l = s.shores[i];
		const p = settle(phase(t, l.delay, 1.3));

		if (p <= 0) {
			continue;
		}

		paint.setAlphaf(l.op * p);
		canvas.save();
		canvas.translate(l.dx * (1 - p), 0);
		canvas.drawPath(l.path, paint);
		canvas.restore();
	}
}

function drawBackdrop(canvas: SkCanvas, t: number, s: Scene, v: View) {
	"worklet";

	if (s.final && t >= s.still) {
		drawImage(canvas, s.final, s.paint.image);

		return;
	}

	canvas.saveLayer(s.paint.group, {
		x: ART.x,
		y: ART.y,
		width: ART.w,
		height: ART.h,
	});
	drawShores(canvas, t, s);
	keepOut(canvas, t, s, v);
	canvas.restore();
}

function drawNumber(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	const fade = cssEase(phase(t, 0.4, 0.8));

	if (fade <= 0) {
		return;
	}

	const cell = NUM.cell;

	if (fade >= 1 && t >= s.landed) {
		for (let i = 0; i < s.cols.length; i++) {
			const col = s.cols[i];

			const d = col.travel % 10;

			s.digits[d].p.paint(canvas, col.x + s.digitX[d], 0);
		}

		for (let i = 0; i < s.sepX.length; i++) {
			s.comma.p.paint(canvas, s.sepX[i], 0);
		}

		return;
	}

	const bounds = { x: -20, y: 0, width: s.numW + 40, height: cell };

	s.paint.fade.setAlphaf(fade);
	canvas.saveLayer(s.paint.fade, bounds);

	for (let i = 0; i < s.cols.length; i++) {
		const col = s.cols[i];
		const k = outCubic(clamp((t - ROLL) / (1.0 + i * 0.28)));
		const pos = k * col.travel;
		const j = Math.floor(pos);

		canvas.save();
		canvas.clipRect(
			{ x: col.x, y: 0, width: s.cw, height: cell },
			ClipOp.Intersect,
			true,
		);

		for (let n = j; n <= j + 1 && n <= col.travel; n++) {
			s.digits[n % 10].p.paint(
				canvas,
				col.x + s.digitX[n % 10],
				(n - pos) * cell,
			);
		}

		canvas.restore();
	}

	canvas.drawRect(bounds, s.paint.mask);

	for (let i = 0; i < s.sepX.length; i++) {
		s.comma.p.paint(canvas, s.sepX[i], 0);
	}

	canvas.restore();
}

function drawHero(canvas: SkCanvas, t: number, s: Scene, v: View) {
	"worklet";

	const kick = 1 - v.kf;

	if (kick > 0.001) {
		const top = PY + KICK.y - v.kf * 26;
		const rise = 1.05 * KICK.h * (1 - settle(phase(t, 0.35, 1)));

		if (rise < KICK.h * 1.05) {
			faded(
				canvas,
				kick,
				() => {
					canvas.save();
					canvas.clipRect(
						{
							x: PX,
							y: top,
							width: WIDTH,
							height: KICK.h + 0.08 * KICK.size,
						},
						ClipOp.Intersect,
						true,
					);
					s.kicker.p.paint(canvas, PX, top + rise);
					canvas.restore();
				},
				{ x: PX - 10, y: top - 10, width: WIDTH + 20, height: 60 },
			);
		}
	}

	canvas.save();
	canvas.translate(PX + HERO.x, PY + v.heroY);
	canvas.scale(v.heroS, v.heroS);
	drawNumber(canvas, t, s);

	const up = settle(phase(t, 1.9, 1));

	if (up > 0) {
		canvas.save();
		canvas.clipRect(
			{
				x: UNIT.x,
				y: UNIT.y,
				width: s.heroW - UNIT.x,
				height: UNIT.h + 0.08 * UNIT.size,
			},
			ClipOp.Intersect,
			true,
		);
		s.unit.p.paint(canvas, UNIT.x, UNIT.y + 1.05 * UNIT.h * (1 - up));
		canvas.restore();
	}

	canvas.restore();
}

function drawTub(canvas: SkCanvas, t: number, s: Scene, i: number) {
	"worklet";

	const start = s.fillStart[i];
	const dur = s.fillDur[i];
	const f = clamp((t - start) / dur);
	const target = i === s.n - 1 ? s.last : 1;
	const eased = -(Math.cos(Math.PI * f) - 1) / 2;
	const level = lerp(EMPTY, BOTTOM - (BOTTOM - FULL) * target ** 0.75, eased);

	canvas.save();
	canvas.translate(s.xs[i], s.ys[i]);
	canvas.scale(s.s, s.s);

	if (f > 0) {
		const calm = t > start + dur ? Math.exp(-(t - start - dur) * 2.2) : 1;
		const amp = 0.7 + 1.5 * calm;
		const ph = t * 2.1 + i * 1.7;
		const body = Skia.PathBuilder.Make();
		const glint = Skia.PathBuilder.Make();

		for (let x = -2; x <= 102; x += 4) {
			const y =
				level +
				amp * Math.sin((x / 100) * Math.PI * 4 + ph) +
				amp * 0.35 * Math.sin((x / 100) * Math.PI * 6.6 - ph * 1.4);

			if (x === -2) {
				body.moveTo(x, y);
				glint.moveTo(x, y + 3.6);
			} else {
				body.lineTo(x, y);
				glint.lineTo(x, y + 3.6);
			}
		}

		body.lineTo(102, level + 40)
			.lineTo(-2, level + 40)
			.close();
		canvas.save();
		canvas.clipPath(s.basinClip, ClipOp.Intersect, true);
		canvas.drawPath(body.detach(), s.paint.water);
		canvas.drawPath(glint.detach(), s.paint.glint);
		canvas.restore();
	}

	const local = (t - start) / dur;

	if (local > 0 && local < 1.12) {
		const head = clamp((t - start) / 0.12);
		const tail = clamp((t - start - dur + 0.04) / 0.12);

		canvas.drawLine(
			SPOUT.x,
			lerp(SPOUT.y, level, tail),
			SPOUT.x,
			lerp(SPOUT.y, level, head),
			s.paint.stream,
		);
	}

	const k = i === 0 ? 1.25 : 0.6;
	const d = s.draw[i];
	const paint = s.paint.ink;

	drawn(
		canvas,
		s.basin.path,
		s.basin.len,
		settle(phase(t, d, 0.9 * k)),
		paint,
	);
	drawn(
		canvas,
		s.rim.path,
		s.rim.len,
		settle(phase(t, d + 0.15 * k, 0.6 * k)),
		paint,
	);
	drawn(
		canvas,
		s.tap.path,
		s.tap.len,
		settle(phase(t, d + 0.25 * k, 0.4 * k)),
		paint,
	);
	drawn(
		canvas,
		s.feet.path,
		s.feet.len,
		settle(phase(t, d + 0.45 * k, 0.5 * k)),
		paint,
	);
	canvas.restore();
}

function drawPlate(canvas: SkCanvas, t: number, s: Scene, v: View) {
	"worklet";

	canvas.save();
	canvas.translate(PX, PY + s.plateTop);
	canvas.clipRect(
		{ x: -600, y: -600, width: WIDTH + 1200, height: s.plateH + 8 + 600 },
		ClipOp.Intersect,
		true,
	);
	canvas.save();
	canvas.translate(v.tx, v.ty);
	canvas.scale(v.sc, v.sc);

	for (let r = 0; r < s.floors.length; r++) {
		const p = settle(phase(t, s.floorAt + r * 0.12, 0.9));

		if (p > 0) {
			canvas.drawLine(
				-4,
				s.floors[r],
				-4 + 350 * p,
				s.floors[r],
				s.paint.floor,
			);
		}
	}

	for (let i = 0; i < s.n; i++) {
		drawTub(canvas, t, s, i);
	}

	canvas.restore();

	const note = s.note;

	if (note) {
		drawn(
			canvas,
			note.path,
			note.len,
			settle(phase(t, s.noteAt + 0.12, 0.45)),
			s.paint.arrow,
		);
	}

	canvas.restore();

	if (!note) {
		return;
	}

	const w = bezier(0.4, 0.1, 0.4, 1, phase(t, s.noteAt, 0.5));

	if (w <= 0) {
		return;
	}

	const tw = note.text.w;

	canvas.save();
	canvas.translate(
		PX + note.x + tw / 2,
		PY + s.plateTop + note.y + NOTE_H / 2,
	);
	canvas.rotate(-4, 0, 0);
	canvas.translate(-tw / 2, -NOTE_H / 2);
	canvas.clipRect(
		{
			x: 0,
			y: -0.2 * NOTE_H,
			width: tw * (1 - lerp(1, -0.05, w)),
			height: 1.4 * NOTE_H,
		},
		ClipOp.Intersect,
		true,
	);
	note.text.p.paint(canvas, 0, 0);
	canvas.restore();
}

function drawCaption(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	const top = PY + s.capTop;
	const a = settle(phase(t, s.cap, 1));

	if (a > 0) {
		canvas.save();
		canvas.clipRect(
			{ x: PX, y: top, width: WIDTH, height: ABOUT_H + REVEAL_PAD },
			ClipOp.Intersect,
			true,
		);
		s.about.p.paint(canvas, PX, top + 1.05 * ABOUT_H * (1 - a));
		canvas.restore();
	}

	const b = settle(phase(t, s.cap + 0.15, 1));

	if (b <= 0) {
		return;
	}

	const h = s.lines * WORD_H;
	const y0 = top + ABOUT_H + REVEAL_PAD;
	const y = y0 + 1.05 * h * (1 - b);

	canvas.save();
	canvas.clipRect(
		{ x: PX, y: y0, width: WIDTH, height: h + REVEAL_PAD },
		ClipOp.Intersect,
		true,
	);

	if (s.part) {
		for (let i = 0; i < s.pieces.length; i++) {
			const piece = s.pieces[i];

			piece.t.p.paint(canvas, PX + piece.x, y + piece.y);
		}

		canvas.restore();

		return;
	}

	let w = 0;

	for (let k = 1; k < s.said; k++) {
		w += outCubic(clamp((t - s.fillEnd[k]) / 0.3));
	}

	const lo = Math.floor(w);
	const hi = Math.min(s.said - 1, lo + 1);
	const slot = lerp(s.wordW[lo], s.wordW[hi], w - lo);

	canvas.save();
	canvas.clipRect(
		{ x: PX, y, width: slot, height: WORD_H },
		ClipOp.Intersect,
		true,
	);

	for (let k = lo; k <= hi; k++) {
		s.words[k].p.paint(canvas, PX, y + (k - w) * WORD_H);
	}

	canvas.restore();

	let x = PX + slot;

	s.bath.p.paint(canvas, x, y);
	x += s.bath.w;

	const sv = clamp(w);

	if (sv > 0) {
		const sw = s.plural.w * sv;

		faded(
			canvas,
			sv,
			() => {
				canvas.save();
				canvas.clipRect(
					{ x, y, width: sw, height: WORD_H },
					ClipOp.Intersect,
					true,
				);
				s.plural.p.paint(canvas, x, y);
				canvas.restore();
			},
			{ x: x - 4, y: y - 4, width: sw + 8, height: WORD_H + 8 },
		);
		x += sw;
	}

	s.stop.p.paint(canvas, x, y);
	canvas.restore();
}

function draw(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	const v = view(t, s);

	drawBackdrop(canvas, t, s, v);
	drawHero(canvas, t, s, v);
	drawPlate(canvas, t, s, v);
	drawCaption(canvas, t, s);
}

function bake(density: number, paint: (canvas: SkCanvas) => void) {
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
	paint(canvas);
	surface.flush();

	return surface.makeImageSnapshot();
}

function build(ctx: BuildContext): Scene {
	const s = scene(ctx);

	s.art = bake(ctx.density, (canvas) => {
		for (const l of s.shores) {
			s.paint.shore.setAlphaf(l.op);
			canvas.drawPath(l.path, s.paint.shore);
		}
	});
	s.final = bake(ctx.density, (canvas) => {
		drawBackdrop(canvas, END, s, view(END, s));
	});

	return s;
}

export const water = defineSlide<Scene>({
	id: "water",
	name: "Water",
	ink: ink.teal,
	theme: "paper",
	dur: END,
	skip: skips.water,
	build,
	taps: (s) => [
		{ at: s.landed, strong: true },
		...s.fillEnd.map((at) => ({ at })),
	],
	draw,
});
