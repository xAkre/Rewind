import {
	BlendMode,
	ClipOp,
	createPicture,
	type SkCanvas,
	type SkFont,
	Skia,
	type SkPaint,
	type SkPath,
	type SkPicture,
	TileMode,
} from "@shopify/react-native-skia";
import { ink } from "@/theme/ink";
import {
	clamp,
	cssEaseInOut,
	inOutCubic,
	outBack,
	outCubic,
	settle,
	smooth,
} from "../motion";
import {
	eraser,
	faded,
	fill,
	glyphPath,
	stroke,
	text,
	withAlpha,
} from "../paint";
import { seeded } from "../random";
import { drawRaster, type Raster, raster } from "../raster";
import { type BuildContext, defineSlide, safe } from "../slide";
import { makeFont, makeText, type Text } from "../text";

const ROW = 34;
const PITCH = 9.9;
const LABEL_W = 34;
const GRID_TOP = 170;
const EARLY = 7;
const FLAT = 0.25;
const NEVER = 1e9;

const PRINT = { start: 0.45, dur: 1.9, grow: 0.36 };
const CAMERA = { start: 0.7, dur: 1.75, scale: 2.4, focusY: 360 };
const GAPS = { start: 0.5, dur: 0.8 };
const REW = { start: 2.75, dur: 1.75, fade: 0.24 };
const AT = { rew: 2.5, out: 4.75, title: 4.95 };
const BG_IN = AT.out + 0.5;
const ALMANAC = { x: 0, y: 56, w: 390, h: 708 };
const ALMANAC_SETTLED = Math.max(BG_IN + 0.07 * 5 + 0.7, AT.title + 0.25);
const AL = { dx: 14.5, dy: 14, cols: [24, 147, 270], rows: [78, 610] };

const head = { y: safe.top + 30 };
const date = { y: head.y + 16 + 12, size: 64 };
const wheel = { slot: 1.44 * date.size, top: date.y - 0.1 * date.size };
const year = { x: safe.x, y: safe.top + GRID_TOP };
const title = { y: safe.top + 214, glyph: 58 };
const h1 = { y: title.y + title.glyph + 22, size: 66 };
const sub = { y: h1.y + 2 * h1.size + 22, h: 27 + 2 };
const range = { y: sub.y + sub.h + 10, h: 20, size: 15 };

const words = [
	{ line: 0, delay: 0.12 },
	{ line: 0, delay: 0.26 },
	{ line: 1, delay: 0.44 },
	{ line: 1, delay: 0.58 },
];

const inOutCubicInv = (y: number) =>
	y < 0.5 ? Math.cbrt(y / 4) : 1 - Math.cbrt(2 * (1 - y)) / 2;

function monthOf(monthStart: number[], i: number) {
	"worklet";

	let m = monthStart.length - 1;

	while (m > 0 && i < monthStart[m]) {
		m--;
	}

	return m;
}

function cycle(t: number, delay: number) {
	"worklet";

	if (t < delay) {
		return 0.2;
	}

	const u = ((t - delay) % 1.2) / 1.2;

	return u < 0.4
		? 0.2 + 0.8 * cssEaseInOut(u / 0.4)
		: 1 - 0.8 * cssEaseInOut((u - 0.4) / 0.6);
}

type Word = { t: Text; x: number; y: number; delay: number };

type Scene = {
	fg: SkPaint;
	glyphFill: SkPaint;
	glyphEdge: SkPaint;
	mask: SkPaint;
	erase: SkPaint;
	glyph: SkPath;
	marks: {
		x: number[];
		w: number[];
		h: number[];
		y: number[];
		o: number[];
		print: number[];
		pass: number[];
	};
	gaps: { x: number[]; row: number[] };
	monthIn: number[];
	monthOut: number[];
	monthStart: number[];
	daysInMonth: number[];
	first: number;
	last: number;
	span: number;
	lastMonth: number;
	cam: { tx: number; ty: number };
	labels: Text[];
	load: Text;
	dot: Text;
	rew: Text;
	days: Text[];
	dayW: number;
	names: Text[];
	words: Word[];
	line: Text;
	range: Text;
	tables: { pic: SkPicture; x: number; y: number }[];
	almanac: Raster | null;
	almanacPaint: SkPaint;
	keep: { x: number; y: number; w: number; h: number }[];
};

function almanacTable(
	ctx: BuildContext,
	m: number,
	recorded: (i: number) => boolean,
	first: number,
	fonts: { month: SkFont; wd: SkFont; day: SkFont },
) {
	const { data, theme } = ctx;
	const W = AL.dx * 7;
	const ink = fill(theme.fg);
	const rule = stroke(theme.fg, 0.5);
	const slash = stroke(theme.fg, 0.7);
	const ring = stroke(theme.fg, 0.8);
	const lead = (new Date(data.year, m, 1).getDay() + 6) % 7;
	const centred = (s: string, font: SkFont, x: number, y: number) => ({
		s,
		x: x - font.measureText(s).width / 2,
		y,
	});

	return createPicture((canvas) => {
		canvas.drawText(data.months[m], 0, 9, ink, fonts.month);

		const rules = Skia.PathBuilder.Make()
			.moveTo(0, 15)
			.lineTo(W, 15)
			.moveTo(0, 17)
			.lineTo(W, 17)
			.detach();

		canvas.drawPath(rules, rule);

		for (const [i, c] of [..."MTWTFSS"].entries()) {
			const at = centred(c, fonts.wd, AL.dx * (i + 0.5), 27);

			canvas.drawText(at.s, at.x, at.y, ink, fonts.wd);
		}

		for (let d = 0; d < data.daysInMonth[m]; d++) {
			const cell = lead + d;
			const i = data.monthStart[m] + d;
			const x = AL.dx * ((cell % 7) + 0.5);
			const y = 41 + AL.dy * Math.floor(cell / 7);
			const at = centred(String(d + 1), fonts.day, x, y);

			canvas.drawText(at.s, at.x, at.y, ink, fonts.day);

			if (i === first) {
				const oval = Skia.PathBuilder.Make()
					.addOval(Skia.XYWHRect(x - 7.4, y - 3 - 6.1, 14.8, 12.2))
					.transform(
						Skia.Matrix()
							.translate(x, y - 3)
							.rotate((-12 * Math.PI) / 180)
							.translate(-x, -(y - 3)),
					)
					.detach();
				const tail = Skia.PathBuilder.Make()
					.moveTo(x + 6, y - 9.5)
					.cubicTo(x + 9, y - 6, x + 8, y + 2, x + 1, y + 3.5)
					.detach();

				canvas.drawPath(oval, ring);
				canvas.drawPath(tail, ring);
			} else if (recorded(i)) {
				canvas.drawLine(x - 4.5, y + 1.5, x + 4.5, y - 7.5, slash);
			}
		}
	});
}

function build(ctx: BuildContext): Scene {
	const { data, fonts, theme } = ctx;
	const { months, daysInMonth, monthStart } = data;
	const days = daysInMonth.reduce((a, b) => a + b, 0);
	const daily = data.steps?.daily ?? [];
	const rand = seeded(11);
	const vals = daily.filter((v) => v > 0).sort((a, b) => a - b);
	const q = (p: number) => vals[Math.floor(p * (vals.length - 1))];
	let level: (i: number) => number | null;

	if (vals.length) {
		const lo = Math.min(2000, 0.5 * q(0.1));
		const hi = Math.max(
			lo + 1,
			Math.min(vals[vals.length - 1], 2.5 * q(0.95)),
		);

		level = (i) =>
			daily[i] > 0 ? clamp((daily[i] - lo) / (hi - lo)) : null;
	} else {
		const covered = data.span;

		level = (i) =>
			!covered || (i >= covered.first && i <= covered.last) ? FLAT : null;
	}

	let first = 0;
	let last = days - 1;

	while (first < days - 1 && level(first) === null) {
		first++;
	}

	while (last > first && level(last) === null) {
		last--;
	}

	const fm = monthOf(monthStart, first);
	const fdom = first - monthStart[fm] + 1;
	const span = Math.max(1, last - first);

	const marks = {
		x: [] as number[],
		w: [] as number[],
		h: [] as number[],
		y: [] as number[],
		o: [] as number[],
		print: [] as number[],
		pass: [] as number[],
		day: [] as number[],
	};
	const gaps = { x: [] as number[], row: [] as number[] };

	months.forEach((_, m) => {
		for (let d = 0; d < daysInMonth[m]; d++) {
			const i = monthStart[m] + d;
			const n = level(i);
			const w = 2.6 + rand() * 0.6;
			const x = LABEL_W + (d + 0.5) * PITCH - w / 2;
			const y = (rand() - 0.5) * 1.2;

			if (n === null) {
				gaps.x.push(x + 1.3);
				gaps.row.push(m);
				continue;
			}

			marks.x.push(x);
			marks.w.push(w);
			marks.h.push(4 + 22 * n ** 0.7);
			marks.y.push(m * ROW + ROW / 2 + y);
			marks.o.push(0.58 + 0.42 * Math.sqrt(n));
			marks.day.push(i);
		}
	});

	const count = marks.day.length;

	marks.day.forEach((day, j) => {
		marks.print.push(
			PRINT.start + PRINT.dur * (j / Math.max(1, count - 1)) ** 0.62,
		);
		marks.pass.push(
			day <= first
				? NEVER
				: REW.start +
						REW.dur *
							inOutCubicInv(
								Math.min(1, (last + 0.5 - day) / span),
							),
		);
	});

	const monthIn = months.map(() => -1);
	const monthOut = months.map(() => NEVER);

	marks.day.forEach((day, j) => {
		const m = monthOf(monthStart, day);

		if (monthIn[m] < 0) {
			monthIn[m] = marks.print[j];
			monthOut[m] = marks.pass[j];
		}
	});

	const x0 = (fdom - 1) * PITCH;
	const mono = (s: string, size: number, spacing: number, height = 1.2) =>
		makeText(fonts, s, {
			face: "mono",
			size,
			weight: 500,
			spacing,
			upper: true,
			color: theme.muted,
			height,
		});
	const display = (s: string, italic: boolean) =>
		makeText(fonts, s, {
			face: "display",
			size: h1.size,
			weight: italic ? 400 : 600,
			italic,
			spacing: italic ? -0.03 : -0.035,
			height: 1,
			color: theme.fg,
		});

	const days31 = Array.from({ length: 31 }, (_, i) =>
		makeText(fonts, String(i + 1).padStart(2, "0"), {
			face: "display",
			size: date.size,
			weight: 600,
			spacing: -0.03,
			tabular: true,
			height: 1.1,
			color: theme.fg,
		}),
	);
	const names = months.map((m) =>
		makeText(fonts, m.slice(0, 3), {
			face: "display",
			size: date.size,
			weight: 400,
			italic: true,
			spacing: -0.03,
			height: 1.3,
			color: theme.fg,
		}),
	);

	const texts = [
		display("Your", false),
		display(`${data.year},`, false),
		display("played", true),
		display("back.", true),
	];
	const space = (a: Text, b: Text, joined: Text) => joined.w - a.w - b.w;
	const gap1 = space(
		texts[0],
		texts[1],
		display(`Your ${data.year},`, false),
	);
	const gap2 = space(texts[2], texts[3], display("played back.", true));
	const placed: Word[] = [
		{ t: texts[0], x: safe.x, y: h1.y, delay: words[0].delay },
		{
			t: texts[1],
			x: safe.x + texts[0].w + gap1,
			y: h1.y,
			delay: words[1].delay,
		},
		{ t: texts[2], x: safe.x, y: h1.y + h1.size, delay: words[2].delay },
		{
			t: texts[3],
			x: safe.x + texts[2].w + gap2,
			y: h1.y + h1.size,
			delay: words[3].delay,
		},
	];

	const start = data.span?.first ?? first;
	const sm = monthOf(monthStart, start);
	const line = makeText(
		fonts,
		start < EARLY
			? "Let’s start at the beginning."
			: `Let’s start on day one: ${start - monthStart[sm] + 1}\u00a0${months[sm]}.`,
		{ face: "text", size: 20, height: 1.35, color: theme.muted },
	);

	const lm = monthOf(monthStart, last);
	const dates = data.span ?? {
		from: `${fdom} ${months[fm].slice(0, 3)}`,
		to: `${last - monthStart[lm] + 1} ${months[lm].slice(0, 3)}`,
	};
	const dateline = mono(
		dates.from === dates.to ? dates.from : `${dates.from} – ${dates.to}`,
		range.size,
		0.12,
		range.h / range.size,
	);

	const recorded = (i: number) => level(i) !== null;
	const tableFonts = {
		month: makeFont(fonts, "display", 11, 400, true),
		wd: makeFont(fonts, "mono", 5.5, 500),
		day: makeFont(fonts, "display", 8.5, 400),
	};
	const tables = [0, 1, 2, 9, 10, 11].map((m, i) => ({
		pic: almanacTable(ctx, m, recorded, first, tableFonts),
		x: AL.cols[i % 3],
		y: AL.rows[Math.floor(i / 3)],
	}));

	const keep = [
		{ x: safe.x - 8, y: title.y, w: title.glyph, h: title.glyph },
		{
			x: safe.x,
			y: h1.y,
			w: placed[1].x + texts[1].w - safe.x,
			h: h1.size,
		},
		{
			x: safe.x,
			y: h1.y + h1.size,
			w: placed[3].x + texts[3].w - safe.x,
			h: h1.size,
		},
		{ x: safe.x, y: sub.y, w: line.w, h: sub.h },
		{ x: safe.x, y: range.y, w: dateline.w, h: range.h },
	];

	const erase = eraser(6);
	const almanac = raster(ALMANAC, ctx.density, (canvas) => {
		for (const table of tables) {
			canvas.save();
			canvas.translate(table.x, table.y);
			canvas.drawPicture(table.pic);
			canvas.restore();
		}

		eraseAlmanac(canvas, erase, keep, 1);
	});
	const almanacPaint = Skia.Paint();

	almanacPaint.setAlphaf(0.1);

	const mask = Skia.Paint();

	mask.setBlendMode(BlendMode.DstIn);
	mask.setShader(
		Skia.Shader.MakeLinearGradient(
			{ x: 0, y: wheel.top },
			{ x: 0, y: wheel.top + wheel.slot },
			[
				Skia.Color("transparent"),
				Skia.Color("black"),
				Skia.Color("black"),
				Skia.Color("transparent"),
			],
			[0, 0.12, 0.9, 1],
			TileMode.Clamp,
		),
	);

	return {
		fg: fill(theme.fg),
		glyphFill: fill(theme.fg),
		glyphEdge: stroke(theme.fg, 8),
		mask,
		erase,
		almanac,
		almanacPaint,
		glyph: glyphPath(),
		marks,
		gaps,
		monthIn,
		monthOut,
		monthStart: [...monthStart],
		daysInMonth: [...daysInMonth],
		first,
		last,
		span,
		lastMonth: monthOf(monthStart, last),
		cam: {
			tx: -CAMERA.scale * x0,
			ty: CAMERA.focusY - GRID_TOP - CAMERA.scale * (fm * ROW + ROW / 2),
		},
		labels: months.map((m) => mono(m.slice(0, 3), 10, 0.12, 1)),
		load: mono("Putting your year together", 12, 0.14, 16 / 12),
		dot: makeText(fonts, ".", {
			face: "mono",
			size: 12,
			weight: 500,
			color: theme.muted,
			height: 16 / 12,
		}),
		rew: mono("Rewinding", 12, 0.14, 16 / 12),
		days: days31,
		dayW: Math.max(1.12 * date.size, ...days31.map((d) => d.w)),
		names,
		words: placed,
		line,
		range: dateline,
		tables,
		keep,
	};
}

function drawGlyph(
	canvas: SkCanvas,
	s: Scene,
	x: number,
	y: number,
	size: number,
	alpha: number,
) {
	"worklet";

	faded(canvas, alpha, () => {
		canvas.save();
		canvas.translate(x, y);
		canvas.scale(size / 100, size / 100);
		canvas.drawPath(s.glyph, s.glyphFill);
		canvas.drawPath(s.glyph, s.glyphEdge);
		canvas.restore();
	});
}

function eraseAlmanac(
	canvas: SkCanvas,
	erase: SkPaint,
	keep: { x: number; y: number; w: number; h: number }[],
	tk: number,
) {
	"worklet";

	erase.setAlphaf(1);
	canvas.drawRRect(
		{ rect: { x: 10, y: 24, width: 370, height: 40 }, rx: 12, ry: 12 },
		erase,
	);
	canvas.drawRRect(
		{ rect: { x: 90, y: 724, width: 210, height: 120 }, rx: 20, ry: 20 },
		erase,
	);
	erase.setAlphaf(tk);

	for (let i = 0; i < keep.length; i++) {
		const r = keep[i];

		canvas.drawRect(
			{ x: r.x - 6, y: r.y - 6, width: r.w + 12, height: r.h + 12 },
			erase,
		);
	}
}

function drawAlmanac(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	if (t < BG_IN) {
		return;
	}

	if (s.almanac && t >= ALMANAC_SETTLED) {
		drawRaster(canvas, s.almanac, s.almanacPaint);

		return;
	}

	const group = Skia.Paint();

	group.setAlphaf(0.1);
	canvas.saveLayer(group);

	for (let i = 0; i < s.tables.length; i++) {
		const table = s.tables[i];
		const p = outCubic(clamp((t - BG_IN - 0.07 * i) / 0.7));

		faded(canvas, p, () => {
			canvas.save();
			canvas.translate(table.x, table.y + 12 * (1 - p));
			canvas.drawPicture(table.pic);
			canvas.restore();
		});
	}

	eraseAlmanac(canvas, s.erase, s.keep, clamp((t - AT.title + 0.15) / 0.4));
	canvas.restore();
}

function drawYear(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	const out = settle(clamp((t - AT.out) / 0.4));

	if (out >= 1) {
		return;
	}

	const c = inOutCubic(clamp((t - CAMERA.start) / CAMERA.dur));
	const k = CAMERA.scale + (1 - CAMERA.scale) * c;
	const tx = s.cam.tx * (1 - c);
	const ty = s.cam.ty * (1 - c);
	const onPage = clamp(1 + tx / 16);
	const gaps = clamp((t - GAPS.start) / GAPS.dur);

	faded(canvas, 1 - out, () => {
		canvas.save();
		canvas.translate(year.x + tx, year.y + ty - 10 * out);
		canvas.scale(k, k);

		const fg = s.fg;

		for (let j = 0; j < s.gaps.x.length; j++) {
			const m = s.gaps.row[j];
			const vis = clamp(
				(GRID_TOP + ty + k * (m * ROW + ROW / 2) - 95) / 35,
			);
			const a = gaps * vis * 0.22;

			if (a > 0.005) {
				withAlpha(fg, a);
				canvas.drawCircle(s.gaps.x[j], m * ROW + ROW / 2, 1.3, fg);
			}
		}

		const marks = s.marks;

		for (let j = 0; j < marks.x.length; j++) {
			const raw = (t - marks.print[j]) / PRINT.grow;

			if (raw <= 0) {
				continue;
			}

			const grow = outBack(clamp(raw));
			const gone = clamp((t - marks.pass[j]) / REW.fade);
			const sy = Math.max(0, grow * (1 - outCubic(gone)));
			const op =
				marks.o[j] * clamp((t - marks.print[j]) / 0.12) * (1 - gone);

			if (sy <= 0.001 || op <= 0.005) {
				continue;
			}

			const h = marks.h[j] * sy;

			withAlpha(fg, op);
			canvas.drawRRect(
				{
					rect: {
						x: marks.x[j],
						y: marks.y[j] - h / 2,
						width: marks.w[j],
						height: h,
					},
					rx: 2,
					ry: Math.min(2, h / 2),
				},
				fg,
			);
		}

		for (let m = 0; m < s.labels.length; m++) {
			const vis = clamp(
				(GRID_TOP + ty + k * (m * ROW + ROW / 2) - 95) / 35,
			);
			const has = s.monthIn[m] >= 0;
			const inn = has ? clamp((t - s.monthIn[m] + 0.1) / 0.3) : gaps;
			const gone = has ? clamp((t - s.monthOut[m]) / 0.3) : 0;
			const a = inn * (1 - gone) * onPage * vis;
			const label = s.labels[m];

			text(canvas, label, 0, m * ROW + ROW / 2 - label.h / 2, a);
		}

		const ph =
			s.last + 1 - s.span * inOutCubic(clamp((t - REW.start) / REW.dur));
		const phA = clamp((t - (REW.start - 0.25)) / 0.2);

		if (phA > 0) {
			let m = s.monthStart.length - 1;

			while (m > 0 && ph <= s.monthStart[m]) {
				m--;
			}

			const x = LABEL_W + (ph - s.monthStart[m]) * PITCH;
			const cy = m * ROW + ROW / 2;

			withAlpha(fg, phA);
			canvas.drawRRect(
				{
					rect: { x: x - 1, y: cy - 17, width: 2, height: 34 },
					rx: 1,
					ry: 1,
				},
				fg,
			);

			const cap = Skia.PathBuilder.Make()
				.moveTo(x - 5, cy - 24)
				.lineTo(x + 5, cy - 24)
				.lineTo(x, cy - 18)
				.close()
				.detach();

			canvas.drawPath(cap, fg);
		}

		withAlpha(fg, 1);
		canvas.restore();
	});
}

function drawHead(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	const out = settle(clamp((t - AT.out) / 0.4));

	if (out >= 1) {
		return;
	}

	const lift = -10 * out;
	const fade = 1 - out;
	const loadIn = settle(clamp((t - 0.35) / 0.6));
	const loadOut = settle(clamp((t - AT.rew) / 0.35));
	const loadA = loadIn * (1 - loadOut) * fade;
	const loadY = head.y + 10 * (1 - loadIn) - 10 * loadOut + lift;

	if (loadA > 0) {
		text(canvas, s.load, safe.x, loadY, loadA);

		for (let i = 0; i < 3; i++) {
			const x = safe.x + s.load.w + 1 + i * s.dot.w;

			text(canvas, s.dot, x, loadY, loadA * cycle(t, 0.2 * i));
		}
	}

	const rewIn = settle(clamp((t - AT.rew - 0.1) / 0.5));
	const rewA = rewIn * fade;

	if (rewA > 0) {
		const y = head.y + 10 * (1 - rewIn) + lift;
		const since = t - AT.rew - 0.1;
		const blink = since > 0 && since < 2 && since % 0.5 >= 0.25 ? 0.25 : 1;

		drawGlyph(canvas, s, safe.x - 2, y + 1, 14, rewA * blink);
		text(canvas, s.rew, safe.x - 2 + 14 + 8, y, rewA);
	}

	const dateIn = settle(clamp((t - AT.rew - 0.05) / 0.6));
	const dateA = dateIn * fade;

	if (dateA <= 0) {
		return;
	}

	const dy = 10 * (1 - dateIn) + lift;
	const headDay =
		s.last + 1 - s.span * inOutCubic(clamp((t - REW.start) / REW.dur));
	const day = Math.max(
		s.first,
		Math.min(s.last, Math.ceil(headDay - 0.5) - 1),
	);
	const dm = monthOf(s.monthStart, day);
	const dom = day - s.monthStart[dm] + 1;
	const f = dom / s.daysInMonth[dm];
	const roll = dm < s.lastMonth ? smooth(clamp((f - 0.8) / 0.2)) : 0;

	faded(canvas, dateA, () => {
		canvas.save();
		canvas.translate(0, dy);
		s.days[dom - 1].p.paint(canvas, safe.x, date.y);

		const x = safe.x + s.dayW + 0.16 * date.size + 0.04 * date.size;
		const top = wheel.top;

		canvas.saveLayer(undefined, {
			x: x - 0.04 * date.size,
			y: top,
			width: 260,
			height: wheel.slot,
		});
		canvas.clipRect(
			{ x: x - 0.04 * date.size, y: top, width: 260, height: wheel.slot },
			ClipOp.Intersect,
			true,
		);

		const offset = (dm + roll) * wheel.slot;

		for (let m = Math.max(0, dm - 1); m <= Math.min(11, dm + 2); m++) {
			s.names[m].p.paint(canvas, x, top + m * wheel.slot - offset);
		}

		canvas.drawRect(
			{ x: x - 0.04 * date.size, y: top, width: 260, height: wheel.slot },
			s.mask,
		);
		canvas.restore();
		canvas.restore();
	});
}

function drawTitle(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	const since = t - AT.title;

	if (since <= 0) {
		return;
	}

	const u = clamp(since / 0.55);
	const first = settle(clamp(u / 0.55));
	const second = settle(clamp((u - 0.55) / 0.45));
	const scale = u < 0.55 ? 1.6 + (0.94 - 1.6) * first : 0.94 + 0.06 * second;
	const rot = u < 0.55 ? -6 * (1 - first) : 0;
	const op = u < 0.55 ? first : 1;
	const gx = safe.x - 8;
	const half = title.glyph / 2;

	canvas.save();
	canvas.translate(gx + half, title.y + half);
	canvas.rotate(rot, 0, 0);
	canvas.scale(scale, scale);
	drawGlyph(canvas, s, -half, -half, title.glyph, op);
	canvas.restore();

	for (let i = 0; i < s.words.length; i++) {
		const w = s.words[i];
		const p = settle(clamp((since - w.delay) / 0.9));

		if (p <= 0) {
			continue;
		}

		const y = w.y + 0.3 * h1.size * (1 - p);

		if (p >= 0.999) {
			w.t.p.paint(canvas, w.x, y);
			continue;
		}

		const paint = Skia.Paint();
		const m = 18 + 0.3 * h1.size;

		paint.setAlphaf(p);
		paint.setImageFilter(
			Skia.ImageFilter.MakeBlur(
				6 * (1 - p),
				6 * (1 - p),
				TileMode.Decal,
				null,
			),
		);
		canvas.saveLayer(paint, {
			x: w.x - m,
			y: y - m,
			width: w.t.w + 2 * m,
			height: w.t.h + 2 * m,
		});
		w.t.p.paint(canvas, w.x, y);
		canvas.restore();
	}

	const reveal = settle(clamp((since - 0.9) / 1));

	if (reveal > 0) {
		canvas.save();
		canvas.clipRect(
			{ x: 0, y: sub.y, width: 390, height: sub.h },
			ClipOp.Intersect,
			true,
		);
		s.line.p.paint(canvas, safe.x, sub.y + 1.1 * 27 * (1 - reveal));
		canvas.restore();
	}

	const dated = settle(clamp((since - 1.15) / 1));

	if (dated > 0) {
		canvas.save();
		canvas.clipRect(
			{ x: 0, y: range.y, width: 390, height: range.h },
			ClipOp.Intersect,
			true,
		);
		s.range.p.paint(canvas, safe.x, range.y + 1.1 * range.h * (1 - dated));
		canvas.restore();
	}
}

export const intro = defineSlide<Scene>({
	id: "intro",
	name: "Intro",
	ink: ink.black,
	theme: "paper",
	dur: 9,
	build,
	taps: () => [{ at: AT.title + 0.3, strong: true }],
	draw(canvas, t, s) {
		"worklet";

		drawAlmanac(canvas, t, s);
		drawYear(canvas, t, s);
		drawHead(canvas, t, s);
		drawTitle(canvas, t, s);
	},
});
