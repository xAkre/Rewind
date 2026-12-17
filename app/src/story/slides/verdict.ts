import {
	BlendMode,
	ClipOp,
	ColorChannel,
	createPicture,
	FilterMode,
	MipmapMode,
	type SkCanvas,
	type SkImage,
	Skia,
	type SkPaint,
	type SkPath,
	StrokeCap,
	StrokeJoin,
	TileMode,
} from "@shopify/react-native-skia";
import { ink } from "@/theme/ink";
import {
	bezier,
	camera,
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
import { eraser, faded, fill, glyphPath, stroke } from "../paint";
import { shownIn } from "../shown";
import { type BuildContext, defineSlide, page, safe } from "../slide";
import { daysOf } from "../span";
import { makeFont, makeText, type Text, type TextStyle } from "../text";
import { drawNumber, makeDigits, numberWidth } from "../words";
import type { Year } from "../year";

export type VerdictYear = Year & {
	steps: { activeMonthly?: number[] };
	workouts: { daily?: number[]; kinds?: number };
};

type Col = {
	label: string;
	on: number;
	cap?: number;
	dim?: boolean;
	mark?: string;
};

type Tally = { cols: Col[]; line: number | null; lineFrom?: number };

type Reason = { n: number | null; l1: string; l2: string };

const ASK = [
	["If", "your", "year"],
	["were", "a", "person"],
];

const DECOYS = [
	"Early Riser",
	"Weekend Warrior",
	"Free Spirit",
	"Peak Chaser",
	"Late Bloomer",
	"Slow Burner",
	"Big Dreamer",
	"Trail Blazer",
	"Steady Striver",
	"Bright Spark",
];
const REEL_DECOYS = 8;

const T = { shrink: 2.1, reel: 2.75 };
const SHRINK_DUR = 0.9;
const STAGGER = 0.035;
const SHRUNK = T.shrink + SHRINK_DUR;
const DUR = 10;

const GAP0 = 0.075;
const GAP_GROWTH = 1.3;
const NEAR_ROLL = 0.32;
const HOLD = 0.55;
const FINAL_ROLL = 0.5;

const PX = safe.x;
const PY = safe.top;
const SAFE_W = safe.w;

const BIG = { top: 290, size: 46, lh: 1.08, rise: 0.4, blur: 6, dur: 0.8 };
const ITEM = { h: 156, gap: 64, pad: 20, size: 82, lh: 0.92 };
const PITCH = ITEM.h + ITEM.gap;
const REEL_H = ITEM.h + 2 * ITEM.pad;
const SEAL = { size: 104, view: 140, tilt: -12, ring: 51.25 };
const SEAL_HALF = 68;
const TICK = { h: 1.7, pitch: 3.6, base: 120, gap: 6 };
const CHAR = 6.3;
const WHY = { size: 21, lh: 1.35, pad: 0.06 };

const TAU = Math.PI * 2;
const ENGRAVE_FROM = TAU * 0.62;
const ROSETTE: [number, number, number, number, number, string][] = [
	[74, 0, 4.5, 48, 4, "l1"],
	[94, 14, 6, 72, 5, "l2"],
	[108, 14, 0, 1, 1, "rule"],
	[119, 14, 3, 120, 3, "l3"],
	[127, 14, 0, 1, 1, "rule"],
];
const ART_W = { l1: 0.8, l2: 0.7, l3: 0.55, rule: 1.1 } as Record<
	string,
	number
>;
const ART_DELAY = { l1: 0.3, l2: 0.2, l3: 0.1, rule: 0.1 } as Record<
	string,
	number
>;
const ART_ALPHA = 0.075;
const ART_HALF = 144;
const ENGRAVE = 1.1;

const ACTIVE_STEPS = 5000;
const NUMBER_WORDS = [
	"none",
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
const TENS = [
	"",
	"",
	"twenty",
	"thirty",
	"forty",
	"fifty",
	"sixty",
	"seventy",
	"eighty",
	"ninety",
];

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

function inWords(n: number) {
	if (n >= 0 && n < NUMBER_WORDS.length) {
		return NUMBER_WORDS[n];
	}

	if (n < 100) {
		const unit = n % 10 ? `-${NUMBER_WORDS[n % 10]}` : "";

		return `${TENS[Math.floor(n / 10)]}${unit}`;
	}

	return fmt(n);
}

type Recorded = {
	daily: number[] | null;
	rec: number[];
	stepRec: number[];
	recorded: number;
	first: number;
	active: number[];
};

function activeByMonth(
	data: VerdictYear,
	rec: number[],
	recorded: number,
): number[] {
	const { monthly, activeMonthly } = data.steps;

	if (Array.isArray(activeMonthly) && activeMonthly.length === 12) {
		return activeMonthly.slice();
	}

	const activeDays = Math.min(data.steps.activeDays || 0, recorded);

	if (activeDays >= recorded) {
		return rec.slice();
	}

	const months = rec.filter((n) => n > 0).length || 1;
	const FLOOR = Math.max(
		0,
		Math.min(20, Math.floor(activeDays / months) - 3),
	);
	const caps = rec.map((n) =>
		activeDays / recorded > 0.8 ? n : Math.min(28, n),
	);
	const lo = Math.min(...monthly.filter((_, m) => rec[m] > 0));
	const weight = monthly.map((k, m) =>
		rec[m] ? Math.max(0, k - lo * 0.8) + 1e-6 : 0,
	);
	const floor = caps.map((c) => Math.min(FLOOR, c));
	const sumW = sum(weight);
	const exact = weight.map((w) => ((activeDays - sum(floor)) * w) / sumW);
	const days = exact.map((e, i) =>
		Math.min(caps[i], floor[i] + Math.floor(e)),
	);
	let left = activeDays - sum(days);
	const byRemainder = exact
		.map((e, i) => [e % 1, i])
		.sort((a, b) => b[0] - a[0]);

	for (let guard = 0; left > 0 && guard < 50; guard++) {
		for (const [, i] of byRemainder) {
			if (left > 0 && days[i] < rec[i]) {
				days[i]++;
				left--;
			}
		}
	}

	return days;
}

function recordOf(data: VerdictYear): Recorded {
	const dim = data.daysInMonth;
	const daily = data.steps.daily;

	if (!Array.isArray(daily) || daily.length < dim.length * 28) {
		const any = (data.steps.total || 0) > 0;
		const rec = dim.map((n) => (any ? n : 0));
		const recorded = any ? sum(dim) : 0;

		return {
			daily: null,
			rec,
			stepRec: rec,
			recorded,
			first: 0,
			active: activeByMonth(data, rec, recorded),
		};
	}

	const wd = data.workouts.daily;
	const sessions =
		Array.isArray(wd) && wd.length === daily.length ? wd : null;
	const per = (f: (i: number) => boolean) =>
		dim.map((n, m) => {
			let c = 0;

			for (let i = data.monthStart[m]; i < data.monthStart[m] + n; i++) {
				if (f(i)) {
					c++;
				}
			}

			return c;
		});
	const worked = (i: number) => !!sessions && sessions[i] > 0;
	const anyDay = (i: number) => daily[i] > 0 || worked(i);
	const rec = per(anyDay);

	return {
		daily,
		rec,
		stepRec: per((i) => daily[i] > 0),
		recorded: sum(rec),
		active: per((i) => daily[i] >= ACTIVE_STEPS || worked(i)),
		first: Math.max(
			0,
			daily.findIndex((_, i) => anyDay(i)),
		),
	};
}

function weekdayAverages(data: Year, daily: number[] | null) {
	if (!daily) {
		return null;
	}

	const first = (new Date(data.year, 0, 1).getDay() + 6) % 7;
	const total = Array(7).fill(0);
	const n = Array(7).fill(0);

	daily.forEach((v, i) => {
		if (v > 0) {
			total[(first + i) % 7] += v;
			n[(first + i) % 7]++;
		}
	});

	return n.some((c) => c < 4) ? null : total.map((t, w) => t / n[w]);
}

function facts(data: VerdictYear) {
	const s = data.steps;
	const dim = data.daysInMonth;
	const record = recordOf(data);
	const { rec, stepRec, recorded, active } = record;
	const stepDays = sum(stepRec);
	const perDay = s.monthly.map((k, m) =>
		stepRec[m] ? (k * 1000) / stepRec[m] : 0,
	);
	const dailyAvg = s.dailyAvg || (stepDays ? s.total / stepDays : 0);
	const withData = rec.map((_, m) => m).filter((m) => rec[m] > 0);
	const whole = withData.filter((m) => rec[m] >= dim[m] - 3);
	const pool = whole.length ? whole : withData;
	const peak = withData
		.filter((m) => stepRec[m] >= 7)
		.reduce((a, m) => (a < 0 || perDay[m] > perDay[a] ? m : a), -1);
	const span = (a: number, b: number) => {
		const days = sum(stepRec.slice(a, b));

		return days >= 28 ? (sum(s.monthly.slice(a, b)) * 1000) / days : 0;
	};
	const week = weekdayAverages(data, record.daily);
	const pooled = pool.map((m) => active[m]);
	const w = data.workouts;
	const kinds = (w.top || [])
		.filter((k) => k.sessions > 0)
		.sort((a, b) => b.sessions - a.sessions);
	const sessions = w.sessions || sum(kinds.map((k) => k.sessions));
	const weeks = Math.max(1, (daysOf(data, "workouts") || 365) / 7);
	const M = data.months;
	const sl = data.sleep;
	let period = "this year";

	if (record.first > 7) {
		let m = 11;

		while (data.monthStart[m] > record.first) {
			m--;
		}

		period = `since ${record.first - data.monthStart[m] + 1} ${M[m]}`;
	}

	return {
		data,
		dim,
		rec,
		recorded,
		perDay,
		dailyAvg,
		peak,
		active,
		pool,
		hasSteps: stepDays > 0,
		hasSleep:
			shownIn(data)("sleep") &&
			!!sl.type &&
			((sl.hours || 0) > 0 || (sl.nightly || []).some((h) => h > 0)),
		activeDays: sum(active),
		meanActive: sum(pooled) / (pooled.length || 1),
		minActive: pooled.length ? Math.min(...pooled) : 0,
		maxActive: pooled.length ? Math.max(...pooled) : 0,
		first4: span(0, 4),
		last4: span(8, 12),
		startMonth: Math.max(
			0,
			stepRec.slice(0, 4).findIndex((d) => d > 0),
		),
		short: pool.length < 3,
		perWeek: sessions / weeks,
		period,
		week,
		weekend: week ? (week[5] + week[6]) / 2 : 0,
		weekday: week ? sum(week.slice(0, 5)) / 5 : 0,
		kinds,
		sessions,
		kindCount:
			w.kinds ||
			(sum(kinds.map((k) => k.sessions)) >= sessions ? kinds.length : 0),
	};
}

type Facts = ReturnType<typeof facts>;

const KIND_LABEL: { [name: string]: string } = {
	"high-intensity interval training": "HIIT",
	"high intensity interval training": "HIIT",
	"stair climbing machine": "STAIRS",
	"stair climbing": "STAIRS",
	"rowing machine": "ROWING",
	"strength training": "STRENGTH",
	weightlifting: "WEIGHTS",
	"running treadmill": "TREADMILL",
	"cycling stationary": "INDOOR CYCLING",
	"swimming pool": "SWIMMING",
	"swimming open water": "OPEN WATER",
	"open water swimming": "OPEN WATER",
	"exercise class": "CLASSES",
};
const kindLabel = (name: string) =>
	KIND_LABEL[name.toLowerCase()] || name.toUpperCase();

const monthLetters = (data: Year) => data.months.map((m) => m[0]);

function dayTally(
	x: Facts,
	extra: {
		line?: number | null;
		col?: (m: number) => Partial<Col>;
	} = {},
): Tally {
	return {
		cols: x.active.map((n, m) => ({
			label: x.data.months[m][0],
			on: n,
			cap: x.rec[m],
			...(x.pool.length < 12 ? { dim: !x.pool.includes(m) } : {}),
			...(extra.col?.(m) || {}),
		})),
		line: extra.line ?? null,
		lineFrom: Math.min(...x.pool, 11),
	};
}

function stepTally(
	values: number[],
	labels: string[],
	strong: (i: number) => boolean,
): Tally {
	const max = Math.max(...values, 1);
	const on = values.map((v) => Math.max(1, Math.round((v / max) * 30)));

	return {
		cols: on.map((n, i) => ({
			label: labels[i],
			on: n,
			cap: 30,
			dim: !strong(i),
		})),
		line: null,
	};
}

const fewActive = (x: Facts) =>
	x.hasSteps && x.dailyAvg > 0 && x.activeDays * 6 < x.recorded;

function workoutTally(x: Facts): Tally {
	const top = x.kinds.slice(0, 5);
	const unit = Math.max(1, Math.ceil(top[0].sessions / 30));

	return {
		cols: top.map((k) => ({
			label: kindLabel(k.name),
			on: Math.max(1, Math.round(k.sessions / unit)),
			mark: fmt(k.sessions),
		})),
		line: null,
	};
}

const floorOf = (x: Facts) =>
	x.minActive >= 10 ? Math.floor(x.minActive / 5) * 5 : x.minActive;

type Rule = {
	key: string;
	type: string;
	trait: string;
	test: (x: Facts) => boolean;
	reason: (x: Facts) => Reason;
	evidence: (x: Facts) => Tally | null;
};

const TYPES: Rule[] = [
	{
		key: "finisher",
		type: "The Strong Finisher",
		trait: "determined",
		test: (x) =>
			x.hasSteps &&
			x.first4 > 0 &&
			x.last4 > 0 &&
			x.last4 >= 1.4 * x.first4 &&
			x.last4 - x.first4 >= 1500,
		reason: (x) => {
			const r = x.last4 / x.first4;
			const M = x.data.months;
			const start =
				x.startMonth === 3 ? M[3] : `${M[x.startMonth]} to ${M[3]}`;
			let l2 = `up ${Math.round((r - 1) * 100)}% on ${start}.`;

			if (r >= 3) {
				l2 = `more than triple ${start}.`;
			} else if (r >= 2) {
				l2 = `more than double ${start}.`;
			}

			return {
				n: Math.round(x.last4),
				l1: `{n} steps a day since ${M[8]},`,
				l2,
			};
		},
		evidence: (x) =>
			stepTally(x.perDay, monthLetters(x.data), (m) => m >= 8),
	},
	{
		key: "weekend",
		type: "The Weekend Warrior",
		trait: "spirited",
		test: (x) =>
			x.hasSteps &&
			!!x.week &&
			x.weekend >= 1.5 * x.weekday &&
			x.weekend - x.weekday >= 2000,
		reason: (x) => ({
			n: Math.round(x.weekend),
			l1: "{n} steps a day at weekends,",
			l2: `against ${fmt(x.weekday)} on weekdays.`,
		}),
		evidence: (x) =>
			stepTally(
				x.week ?? [],
				["M", "T", "W", "T", "F", "S", "S"],
				(d) => d >= 5,
			),
	},
	{
		key: "peak",
		type: "The Peak Chaser",
		trait: "all-in",
		test: (x) =>
			x.hasSteps &&
			x.peak >= 0 &&
			x.pool.length >= 6 &&
			x.perDay[x.peak] >= 1.6 * x.dailyAvg,
		reason: (x) => ({
			n: Math.round(x.perDay[x.peak]),
			l1: `{n} steps a day in ${x.data.months[x.peak]},`,
			l2: `against ${fmt(x.dailyAvg)} across the year.`,
		}),
		evidence: (x) =>
			stepTally(x.perDay, monthLetters(x.data), (m) => m === x.peak),
	},
	{
		key: "allround",
		type: "The All-Rounder",
		trait: "versatile",
		test: (x) =>
			x.perWeek >= 1 &&
			x.kinds.length >= 4 &&
			x.kinds.filter((k) => k.sessions >= 0.1 * x.sessions).length >= 4 &&
			x.kinds[0].sessions <= 1.5 * x.kinds[1].sessions,
		reason: (x) => ({
			n: x.sessions,
			l1: `{n} workouts across ${x.kindCount ? inWords(x.kindCount) : "many"} kinds,`,
			l2: "with no clear favourite.",
		}),
		evidence: (x) => workoutTally(x),
	},
	{
		key: "steady",
		type: "The Steady Striver",
		trait: "consistent",
		test: (x) =>
			x.hasSteps &&
			(x.short
				? x.dailyAvg >= 6000 && x.activeDays >= 0.8 * x.recorded
				: x.activeDays >= 0.49 * x.recorded &&
					(x.minActive >= 0.7 * x.meanActive ||
						(x.activeDays >= 0.8 * x.recorded &&
							x.minActive >= 10))),
		reason: (x) => ({
			n: x.activeDays,
			l1: `{n} active days out of ${fmt(x.recorded)},`,
			l2:
				x.activeDays >= x.recorded
					? "not a single one missed."
					: x.short
						? "hardly a day missed."
						: `and no full month under ${inWords(floorOf(x))}.`,
		}),
		evidence: (x) =>
			dayTally(x, {
				line: x.activeDays >= x.recorded || x.short ? null : floorOf(x),
			}),
	},
	{
		key: "gentle",
		type: "The Gentle Wanderer",
		trait: "unhurried",
		test: (x) =>
			x.hasSteps
				? x.dailyAvg < 6000 || x.activeDays < 0.49 * x.recorded
				: x.perWeek < 1,
		reason: (x) => {
			if (fewActive(x)) {
				return {
					n: Math.round(x.dailyAvg),
					l1: `{n} steps a day ${x.period},`,
					l2: "every one at your own pace.",
				};
			}

			const n = x.hasSteps ? x.activeDays : x.sessions;
			const what = x.hasSteps ? "active day" : "workout";

			if (!x.hasSteps && !n) {
				return {
					n: null,
					l1: "A quiet year on the record,",
					l2: "taken at your own pace.",
				};
			}

			return {
				n,
				l1: `{n} ${what}${n === 1 ? "" : "s"} ${x.period},`,
				l2:
					n === 1
						? "taken at your own pace."
						: "every one at your own pace.",
			};
		},
		evidence: (x) => {
			if (fewActive(x)) {
				return stepTally(x.perDay, monthLetters(x.data), (m) =>
					x.pool.includes(m),
				);
			}

			if (x.hasSteps) {
				return dayTally(x);
			}

			return x.kinds.length ? workoutTally(x) : null;
		},
	},
	{
		key: "free",
		type: "The Free Spirit",
		trait: "spontaneous",
		test: () => true,
		reason: (x) =>
			x.hasSteps
				? {
						n: x.activeDays,
						l1: `{n} active days ${x.period},`,
						l2: x.short
							? `out of ${fmt(x.recorded)} on record.`
							: `anywhere from ${x.minActive} to ${x.maxActive} a month.`,
					}
				: {
						n: x.sessions,
						l1: `{n} workouts ${x.period},`,
						l2: `about ${inWords(Math.round(x.perWeek))} a week.`,
					},
		evidence: (x) =>
			x.hasSteps
				? dayTally(x, {
						col: (m) => ({
							dim:
								!x.pool.includes(m) ||
								(x.active[m] !== x.minActive &&
									x.active[m] !== x.maxActive),
						}),
					})
				: workoutTally(x),
	},
];

const DOER: { [name: string]: string } = {
	running: "runner",
	"running treadmill": "runner",
	treadmill: "runner",
	cycling: "cyclist",
	"cycling stationary": "cyclist",
	"indoor cycling": "cyclist",
	biking: "cyclist",
	strength: "lifter",
	"strength training": "lifter",
	weightlifting: "lifter",
	weights: "lifter",
	yoga: "yogi",
	swimming: "swimmer",
	"swimming pool": "swimmer",
	"swimming open water": "swimmer",
	diving: "diver",
	surfing: "surfer",
	paddling: "paddler",
	rowing: "rower",
	"rowing machine": "rower",
	sailing: "sailor",
	walking: "walker",
	hiking: "hiker",
	snowshoeing: "snowshoer",
	dance: "dancer",
	dancing: "dancer",
	gymnastics: "gymnast",
	climbing: "climber",
	"rock climbing": "climber",
	stairs: "climber",
	"stair machine": "climber",
	"stair climbing": "climber",
	"stair climbing machine": "climber",
	boxing: "boxer",
	"martial arts": "fighter",
	fencing: "fencer",
	skiing: "skier",
	snowboarding: "snowboarder",
	skating: "skater",
	"ice skating": "skater",
	paragliding: "paraglider",
	golf: "golfer",
	tennis: "tennis player",
	squash: "squash player",
	badminton: "shuttler",
	football: "footballer",
	"aussie rules": "footballer",
	rugby: "rugby player",
	cricket: "cricketer",
	baseball: "ballplayer",
	softball: "ballplayer",
	basketball: "baller",
	volleyball: "volleyballer",
	handball: "handballer",
	"ice hockey": "hockey player",
	"roller hockey": "hockey player",
};

const doer = (name: string) => DOER[name.toLowerCase()] ?? null;

function judge(data: VerdictYear) {
	const x = facts(data);
	const rule = TYPES.find((t) => t.test(x)) ?? TYPES[TYPES.length - 1];
	const r = rule.reason(x);
	const topKind = x.kinds[0]?.name;
	const traits = [rule.trait];
	const did = topKind ? doer(topKind) : null;

	if (did) {
		traits.push(did);
	} else if (!topKind && x.hasSteps) {
		traits.push("walker");
	}

	if (x.hasSleep) {
		traits.push(data.sleep.type.toLowerCase());
	}

	const first = r.n == null ? r.l1 : r.l1.replace("{n}", fmt(r.n));
	const plain = `${first} ${r.l2}`.replace(/\.$/, "");

	return {
		key: rule.key,
		type: rule.type,
		traits,
		reason: plain,
		r,
		evidence: rule.evidence(x),
		hasSleep: x.hasSleep,
		fill: x.active.map((a, m) => (x.rec[m] ? a / x.rec[m] : 0)),
	};
}

export function verdictFor(data: Year) {
	const v = judge(data as VerdictYear);

	return { key: v.key, type: v.type, traits: v.traits, reason: v.reason };
}

function twoLines(name: string) {
	const w = name.replace(/^The\s+/i, "").split(/\s+/);

	if (w.length > 1) {
		return [w[0], w.slice(1).join(" ")];
	}

	const hy = w[0].indexOf("-");

	return hy > 0 ? [w[0].slice(0, hy + 1), w[0].slice(hy + 1)] : [w[0], ""];
}

function reelNames(data: Year, type: string, hasSleep: boolean) {
	const plainName = (s: string) => s.replace(/^The\s+/i, "").toLowerCase();
	const sleepType = hasSleep ? data.sleep.type : "";
	const skip = new Set([plainName(type), plainName(sleepType)]);
	const decoys = DECOYS.filter((d) => !skip.has(d.toLowerCase()));
	const names = decoys.slice(0, REEL_DECOYS);

	names.push(sleepType || decoys[REEL_DECOYS] || decoys[0]);
	names.push(type);

	return names;
}

function reelSchedule(items: number) {
	const start: number[] = [];
	const dur: number[] = [];
	const soft: boolean[] = [];
	const nearMiss = items - 2;
	let at = 0.12;

	for (let i = 0; i < nearMiss - 1; i++) {
		const gap = GAP0 * GAP_GROWTH ** i;

		start.push(at);
		dur.push(Math.min(0.18, gap * 0.8));
		soft.push(false);
		at += gap;
	}

	start.push(at);
	dur.push(NEAR_ROLL);
	soft.push(true);
	at += NEAR_ROLL + HOLD;
	start.push(at);
	dur.push(FINAL_ROLL);
	soft.push(true);

	return { start, dur, soft, total: at + FINAL_ROLL };
}

const r1 = (v: number) => Math.round(v * 10) / 10;

type TallyTick = { x: number; y: number; w: number; d: number; dim: boolean };

function tallyLayout(spec: Tally) {
	const { cols, line } = spec;
	const width = line != null ? 312 : 342;
	const colW = width / cols.length;
	const w = Math.min(26, colW * 0.54);
	const y = (i: number) =>
		TICK.base -
		(i + 1) * TICK.pitch -
		(line != null && i >= line ? TICK.gap : 0);
	const stagger = 0.66 / cols.length;
	const picked = cols.some((c) => c.dim);
	const on: TallyTick[] = [];
	const off: { x: number; y: number; w: number }[] = [];
	const marks: { text: string; cx: number; y: number; d: number }[] = [];
	const labels: {
		text: string;
		cx: number;
		y: number;
		hi: boolean;
		squeeze: number;
	}[] = [];
	let top = TICK.base;
	let bottom = TICK.base + 19;

	cols.forEach((c, m) => {
		const x = m * colW + (colW - w) / 2;
		const cx = r1(x + w / 2);
		const n = Math.max(c.on, c.cap || 0);

		for (let i = 0; i < n; i++) {
			const tick = { x: r1(x), y: r1(y(i)), w: r1(w) };

			if (i < c.on) {
				on.push({
					...tick,
					d: Math.round((m * stagger + i * 0.011) * 1000) / 1000,
					dim: !!c.dim,
				});
			} else {
				off.push(tick);
			}
		}

		if (n) {
			top = Math.min(top, y(n - 1));
		}

		if (c.mark != null) {
			const ty = y(c.on - 1) - 7;

			marks.push({
				text: c.mark,
				cx,
				y: r1(ty),
				d: Math.round((0.5 + m * stagger) * 1000) / 1000,
			});
			top = Math.min(top, ty - 9);
		}

		const max = Math.max(1, Math.floor((colW - 14) / CHAR));
		const lines: string[] = [];

		for (const word of String(c.label).split(/\s+/)) {
			const last = lines.length - 1;

			if (last >= 0 && `${lines[last]} ${word}`.length <= max) {
				lines[last] += ` ${word}`;
			} else if (lines.length < 2) {
				lines.push(word);
			} else {
				lines[last] += ` ${word}`;
			}
		}

		lines.forEach((text, k) => {
			labels.push({
				text,
				cx,
				y: TICK.base + 16 + k * 11,
				hi: picked && !c.dim,
				squeeze:
					text.length * CHAR > colW - 14 ? Math.round(colW - 14) : 0,
			});
			bottom = Math.max(bottom, TICK.base + 19 + k * 11);
		});
	});

	let rule = null;

	if (line != null) {
		const ly = r1(y(line - 1) - (TICK.pitch + TICK.gap - TICK.h) / 2);

		rule = {
			x1: r1((spec.lineFrom || 0) * colW),
			x2: width,
			y: ly,
			label: String(line),
			lx: width + 6,
			ly: ly + 3.5,
		};
	}

	return {
		on,
		off,
		marks,
		labels,
		rule,
		vbY: r1(top - 1),
		vbH: r1(bottom - top + 1),
		lastTick: on.reduce((a, k) => Math.max(a, k.d), 0),
		lastMark: marks.reduce((a, k) => Math.max(a, k.d), 0),
	};
}

type Box = { x: number; y: number; w: number; h: number };

function polarPoints(r: (th: number) => number, steps: number) {
	const pts: { x: number; y: number }[] = [];

	for (let i = 0; i <= steps; i++) {
		const th = (ENGRAVE_FROM + (i / steps) * TAU) % TAU;
		const rr = r(th);

		pts.push({ x: rr * Math.sin(th), y: -rr * Math.cos(th) });
	}

	return Skia.PathBuilder.Make().addPoly(pts, true).detach();
}

type Ring = {
	g0: SkPath;
	g1: SkPath | null;
	len: number;
	delay: number;
	plain: SkPaint;
	dash: SkPaint;
};

function rosette(fillByMonth: number[], color: string): Ring[] {
	const max = Math.max(...fillByMonth, 0.01);
	const h = fillByMonth.map((f) => 0.3 + 0.7 * (f / max));
	const lobe = (th: number) =>
		h[Math.min(11, Math.floor((th / TAU) * 12))] *
		Math.abs(Math.sin(6 * th));
	const paint = (width: number) => {
		const p = stroke(color, width);

		p.setStrokeCap(StrokeCap.Butt);
		p.setStrokeJoin(StrokeJoin.Round);

		return p;
	};
	const lengthOf = (path: SkPath) =>
		Skia.ContourMeasureIter(path, false, 1).next()?.length() ?? 0;
	const rings: Ring[] = [];
	const rule = polarPoints(() => 64, 360);

	rings.push({
		g0: rule,
		g1: null,
		len: lengthOf(rule),
		delay: ART_DELAY.rule,
		plain: paint(ART_W.rule),
		dash: paint(ART_W.rule),
	});

	for (const [R, a, b, n, copies, kind] of ROSETTE) {
		for (let k = 0; k < copies; k++) {
			const turn = (TAU / n) * (k / copies);
			const at = (grow: number) => (th: number) =>
				R + a * grow * lobe(th) + b * Math.cos(n * (th + turn));
			const g0 = polarPoints(at(0), 720);

			rings.push({
				g0,
				g1: a ? polarPoints(at(1), 720) : null,
				len: lengthOf(g0),
				delay: ART_DELAY[kind] + (kind === "rule" ? 0 : k * 0.04),
				plain: paint(ART_W[kind]),
				dash: paint(ART_W[kind]),
			});
		}
	}

	return rings;
}

function snapshot(
	box: Box,
	k: number,
	draw: (canvas: SkCanvas) => void,
): SkImage | null {
	const surface = Skia.Surface.Make(
		Math.ceil(box.w * k),
		Math.ceil(box.h * k),
	);

	if (!surface) {
		return null;
	}

	const canvas = surface.getCanvas();

	canvas.scale(k, k);
	canvas.translate(-box.x, -box.y);
	draw(canvas);
	surface.flush();

	return surface.makeImageSnapshot();
}

function sealArt(
	ctx: BuildContext,
	year: number,
	traits: string,
	center: { x: number; y: number },
	k: number,
) {
	const { fonts, theme } = ctx;
	const box = {
		x: center.x - SEAL_HALF,
		y: center.y - SEAL_HALF,
		w: 2 * SEAL_HALF,
		h: 2 * SEAL_HALF,
	};
	const ring = (width: number) => {
		const p = stroke(theme.ink, width);

		p.setStrokeCap(StrokeCap.Butt);

		return p;
	};
	const ink = fill(theme.ink);
	const glyph = glyphPath();
	const glyphEdge = stroke(theme.ink, 8);
	const worn = Skia.Paint();
	const rough = Skia.ImageFilter.MakeDisplacementMap(
		ColorChannel.R,
		ColorChannel.G,
		1.6,
		Skia.ImageFilter.MakeShader(
			Skia.Shader.MakeFractalNoise(0.8, 0.8, 2, 7, 0, 0),
		),
		null,
	);
	const specks = Skia.ImageFilter.MakeColorFilter(
		Skia.ColorFilter.MakeMatrix([
			0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -14, 0, 0, 0, 10.2,
		]),
		Skia.ImageFilter.MakeShader(
			Skia.Shader.MakeFractalNoise(0.5, 0.5, 3, 19, 0, 0),
		),
	);

	worn.setImageFilter(
		Skia.ImageFilter.MakeBlend(BlendMode.SrcIn, specks, rough),
	);

	const arc = (
		canvas: SkCanvas,
		text: string,
		size: number,
		spacing: number,
		r: number,
		cy: number,
		from: number,
		dir: number,
		length: number,
	) => {
		const font = makeFont(fonts, "mono", size, 500);
		const chars = [...text];
		const widths = font.getGlyphWidths(font.getGlyphIDs(text));
		const total = sum(widths) + chars.length * spacing;
		let at = length / 2 - total / 2;

		chars.forEach((ch, i) => {
			const mid = at + widths[i] / 2;
			const th = from + (dir * mid) / r;
			const px = 70 + r * Math.cos(th);
			const py = cy + r * Math.sin(th);
			const tx = -dir * Math.sin(th);
			const ty = dir * Math.cos(th);

			canvas.save();
			canvas.translate(px, py);
			canvas.rotate((Math.atan2(ty, tx) * 180) / Math.PI, 0, 0);
			canvas.drawText(ch, -widths[i] / 2, 0, ink, font);
			canvas.restore();
			at += widths[i] + spacing;
		});
	};
	const botSize =
		traits.length > 31
			? Math.round(((8.6 * 31) / traits.length) * 100) / 100
			: 8.6;
	const cy = 56 + Math.sqrt(54 * 54 - 52.2 * 52.2);
	const start = Math.atan2(56 - cy, 17.8 - 70);
	const end = Math.atan2(56 - cy, 122.2 - 70);
	const sweep = (((start - end) % TAU) + TAU) % TAU;

	const image = snapshot(box, k, (canvas) => {
		canvas.translate(center.x, center.y);
		canvas.rotate(SEAL.tilt, 0, 0);
		canvas.scale(SEAL.size / SEAL.view, SEAL.size / SEAL.view);
		canvas.translate(-70, -70);
		canvas.saveLayer(worn, { x: -10, y: -10, width: 160, height: 160 });
		canvas.drawCircle(70, 70, 67, ring(3.2));
		canvas.drawCircle(70, 70, 62.5, ring(0.8));
		canvas.drawCircle(70, 70, 37, ring(1.2));
		arc(
			canvas,
			`REWIND · ${year}`,
			9.5,
			9.5 * 0.3,
			46,
			70,
			Math.PI,
			1,
			Math.PI * 46,
		);
		arc(
			canvas,
			traits,
			botSize,
			botSize * 0.1,
			54,
			cy,
			start,
			-1,
			sweep * 54,
		);
		canvas.save();
		canvas.translate(49, 49);
		canvas.scale(0.42, 0.42);
		canvas.drawPath(glyph, ink);
		canvas.drawPath(glyph, glyphEdge);
		canvas.restore();
		canvas.restore();
	});

	return { image, box };
}

type Geo = {
	ask: Box[];
	dx: number[];
	dy: number[];
	k: number;
	kick: Box;
	the: Box;
	wide: Box;
	name: Box;
	seal: { x: number; y: number; r: number };
	tally: Box | null;
	why: Box[];
	at: {
		name: number;
		narrow: number;
		seal: number;
		tally: number;
		why: number;
	};
};

function holes(canvas: SkCanvas, t: number, g: Geo, e: SkPaint) {
	"worklet";

	const rect = (b: Box, a: number, pad: number, extra: number) => {
		if (a <= 0.001 || b.w <= 0) {
			return;
		}

		e.setAlphaf(a);
		canvas.drawRRect(
			{
				rect: {
					x: b.x - pad,
					y: b.y - pad,
					width: b.w + 2 * pad,
					height: b.h + 2 * pad + extra,
				},
				rx: 6,
				ry: 6,
			},
			e,
		);
	};

	e.setAlphaf(1);
	canvas.drawRect({ x: -10, y: -10, width: 410, height: 70 }, e);
	canvas.drawRRect(
		{ rect: { x: 60, y: 726, width: 270, height: 130 }, rx: 40, ry: 40 },
		e,
	);

	if (t < T.shrink) {
		for (let i = 0; i < g.ask.length; i++) {
			rect(g.ask[i], 1, 7, 12);
		}
	} else if (t < SHRUNK) {
		const raw = phase(t, T.shrink, SHRINK_DUR);
		const span = 1 - STAGGER * (g.ask.length - 1);

		for (let i = 0; i < g.ask.length; i++) {
			const b = g.ask[i];
			const p = inOutCubic(clamp((raw - i * STAGGER) / span));
			const k = 1 + (g.k - 1) * p;

			rect(
				{
					x: b.x + g.dx[i] * p,
					y: b.y + g.dy[i] * p,
					w: b.w * k,
					h: b.h * k,
				},
				1,
				7,
				0,
			);
		}
	} else {
		rect(g.kick, 1, 7, 0);
	}

	const nameA = phase(t, g.at.name, 0.35);
	const n = inOutCubic(phase(t, g.at.narrow, 0.5));

	rect(g.the, nameA, 7, 0);
	rect(
		{
			x: lerp(g.wide.x, g.name.x, n),
			y: lerp(g.wide.y, g.name.y, n),
			w: lerp(g.wide.w, g.name.w, n),
			h: lerp(g.wide.h, g.name.h, n),
		},
		nameA,
		9,
		0,
	);

	const sealA = phase(t, g.at.seal, 0.35);

	if (sealA > 0.001) {
		e.setAlphaf(sealA);
		canvas.drawCircle(g.seal.x, g.seal.y, g.seal.r, e);
	}

	if (g.tally) {
		rect(g.tally, phase(t, g.at.tally, 0.35), 9, 0);
	}

	const whyA = phase(t, g.at.why, 0.35);

	for (let i = 0; i < g.why.length; i++) {
		rect(g.why[i], whyA, 6, 0);
	}
}

type Scene = ReturnType<typeof build>;

function build(ctx: BuildContext) {
	const { data, fonts, theme, density } = ctx;
	const v = judge(data as VerdictYear);
	const k = Math.min(3, Math.max(1, density));
	const fg = theme.fg;

	const tl = v.evidence ? tallyLayout(v.evidence) : null;
	const tallyH = tl ? tl.vbH : 0;

	const whyStyle: TextStyle = {
		face: "text",
		size: WHY.size,
		height: WHY.lh,
		color: fg,
	};
	const lineH = WHY.size * WHY.lh;
	const maskPad = WHY.pad * WHY.size;
	const counted = v.r.n != null;
	const cut = v.r.l1.indexOf("{n}");
	const pre =
		counted && cut > 0
			? makeText(fonts, v.r.l1.slice(0, cut), whyStyle)
			: null;
	const post = counted
		? makeText(fonts, v.r.l1.slice(cut + 3), whyStyle)
		: makeText(fonts, v.r.l1, { ...whyStyle, width: SAFE_W });
	const digits = makeDigits(fonts, {
		...whyStyle,
		weight: 600,
		tabular: true,
	});
	const final = counted ? fmt(v.r.n ?? 0) : "";
	const preW = pre ? pre.w : 0;
	const l1W = counted ? preW + numberWidth(digits, final) + post.w : post.w;
	const fit1 = Math.min(1, SAFE_W / Math.max(1, l1W));
	const second = makeText(fonts, v.r.l2, { ...whyStyle, width: SAFE_W });
	const innerH = [counted ? lineH * fit1 : post.h, second.h];
	const maskH = innerH.map((h) => h + maskPad);
	const whyH = Math.max(48, Math.round(maskH[0] + maskH[1]) - 9);

	const gaps = tallyH ? 4 : 3;
	const gap = Math.max(46, (718 - (20 + 46 + 178 + tallyH + whyH)) / gaps);
	const vKick = -16 + gap;
	const vName = vKick + 20 + 46;
	const vTally = vName + 178 + gap;
	const vWhy = tallyH ? vTally + tallyH + gap : vTally;
	const kickY = PY + r1(vKick - 1);
	const nameY = PY + r1(vName - 2);
	const tallyY = PY + r1(vTally);
	const whyY = PY + r1(vWhy - 2);

	const bigStyle: TextStyle = {
		face: "display",
		size: BIG.size,
		weight: 400,
		italic: true,
		spacing: -0.015,
		height: BIG.lh,
		color: fg,
	};
	const smallStyle: TextStyle = {
		face: "display",
		size: 19,
		weight: 400,
		italic: true,
		height: BIG.lh,
		color: theme.muted,
	};
	const spaceOf = (style: TextStyle) =>
		makeText(fonts, "x x", style).w - 2 * makeText(fonts, "x", style).w;
	const flat = ASK.flat();
	const bigWords = flat.map((w) => makeText(fonts, w, bigStyle));
	const smallWords = flat.map((w) => makeText(fonts, w, smallStyle));
	const bigDot = makeText(fonts, ".", bigStyle);
	const smallDot = makeText(fonts, ".", smallStyle);
	const bigSpace = spaceOf(bigStyle);
	const smallSpace = spaceOf(smallStyle);
	const big: Box[] = [];
	const small: Box[] = [];
	let n = 0;

	ASK.forEach((line, li) => {
		let x = 0;

		for (let j = 0; j < line.length; j++) {
			const t = bigWords[n++];

			big.push({ x: PX + x, y: PY + BIG.top + li * t.h, w: t.w, h: t.h });
			x += t.w + bigSpace;
		}
	});

	let sx = 0;

	for (const t of smallWords) {
		small.push({ x: PX + sx, y: kickY, w: t.w, h: t.h });
		sx += t.w + smallSpace;
	}

	const lastBig = big[big.length - 1];
	const lastSmall = small[small.length - 1];

	big.push({
		x: lastBig.x + lastBig.w,
		y: lastBig.y,
		w: 3 * bigDot.w,
		h: bigDot.h,
	});
	small.push({
		x: lastSmall.x + lastSmall.w,
		y: kickY,
		w: 3 * smallDot.w,
		h: smallDot.h,
	});

	const kickEnd = small[small.length - 1];
	const the = makeText(fonts, "The", {
		face: "display",
		size: 30,
		weight: 400,
		italic: true,
		height: 1,
		color: fg,
	});

	const names = reelNames(data, v.type, v.hasSleep);
	const items = names.map((name) => {
		const [a, b] = twoLines(name);
		const lines = b ? [a, `${b}.`] : [`${a}.`, ""];
		const make = (size: number) =>
			lines.map((l) =>
				l
					? makeText(fonts, l, {
							face: "display",
							size,
							weight: 600,
							spacing: -0.035,
							height: ITEM.lh,
							color: fg,
						})
					: null,
			);
		let size = ITEM.size;
		let texts = make(size);
		const widest = () => Math.max(...texts.map((t) => (t ? t.w : 0)));
		const over = Math.ceil(widest()) / SAFE_W;

		if (over > 1) {
			size = Math.floor(ITEM.size / over);
			texts = make(size);
		}

		return {
			l1: texts[0] as Text,
			l2: texts[1],
			lh: size * ITEM.lh,
			w: widest(),
		};
	});
	const reelTop = nameY + 16;
	const schedule = reelSchedule(items.length);
	const landed = T.reel + schedule.total;

	const sealCenter = {
		x: PX + SAFE_W + 6 - SEAL.size / 2,
		y: nameY - 74 + SEAL.size / 2,
	};
	const traits = v.traits.join(" · ").toUpperCase();
	const seal = sealArt(
		ctx,
		data.year,
		traits,
		sealCenter,
		Math.min(4, Math.max(1, density)),
	);

	const tallyBox = tl ? { x: PX, y: tallyY, w: SAFE_W, h: tl.vbH } : null;
	const why = [
		{ x: PX, y: whyY, w: l1W * fit1, h: maskH[0] },
		{ x: PX, y: whyY + maskH[0], w: second.w, h: maskH[1] },
	];

	const geo: Geo = {
		ask: big,
		dx: big.map((b, i) => small[i].x - b.x),
		dy: big.map((b, i) => small[i].y - b.y),
		k: small[0].h / big[0].h,
		kick: {
			x: small[0].x,
			y: kickY,
			w: kickEnd.x + kickEnd.w - small[0].x,
			h: small[0].h,
		},
		the: { x: PX, y: nameY, w: the.w, h: 30 },
		wide: {
			x: PX,
			y: reelTop + 14,
			w: Math.max(...items.map((i) => i.w)),
			h: REEL_H - 14,
		},
		name: {
			x: PX,
			y: reelTop + 20,
			w: items[items.length - 1].w,
			h: ITEM.h,
		},
		seal: { ...sealCenter, r: SEAL.size / 2 + 8 },
		tally: tallyBox,
		why,
		at: {
			name: T.reel - 0.45,
			narrow: landed + 0.05,
			seal: landed - 0.4,
			tally: landed + 0.1,
			why: landed + 0.5,
		},
	};

	const rings = rosette(v.fill, fg);
	const artBox = (() => {
		const x0 = Math.max(0, sealCenter.x - ART_HALF);
		const y0 = Math.max(0, sealCenter.y - ART_HALF);
		const x1 = Math.min(page.w, sealCenter.x + ART_HALF);
		const y1 = Math.min(page.h, sealCenter.y + ART_HALF);

		return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
	})();
	const erase = eraser(5);
	const group = Skia.Paint();

	group.setAlphaf(ART_ALPHA);

	const drawRings = (canvas: SkCanvas, grown: boolean) => {
		canvas.save();
		canvas.translate(sealCenter.x, sealCenter.y);

		for (const ring of rings) {
			canvas.drawPath(grown && ring.g1 ? ring.g1 : ring.g0, ring.plain);
		}

		canvas.restore();
	};
	const artBase = snapshot(artBox, k, (canvas) => drawRings(canvas, false));
	const artFinal = snapshot(artBox, k, (canvas) => {
		canvas.saveLayer(group, {
			x: artBox.x,
			y: artBox.y,
			width: artBox.w,
			height: artBox.h,
		});
		drawRings(canvas, true);
		holes(canvas, 1e6, geo, erase);
		canvas.restore();
	});

	const tickPaint = fill(fg);
	const dimPaint = fill(fg);
	const offPaint = fill(theme.soft);
	const fgA = Skia.Color(fg)[3];
	const softA = Skia.Color(theme.soft)[3];

	dimPaint.setAlphaf(fgA * 0.32);

	const tally = tl
		? (() => {
				const ox = PX;
				const oy = tallyY - tl.vbY;
				const mono = (
					text: string,
					weight: number,
					spacing: number,
					color: string,
				) =>
					makeText(fonts, text, {
						face: "mono",
						size: 9.5,
						weight,
						spacing,
						color,
					});
				const base = (t: Text) =>
					t.p.getLineMetrics()[0]?.baseline ?? t.h;
				const offPath = Skia.PathBuilder.Make();

				for (const r of tl.off) {
					offPath.addRRect({
						rect: {
							x: ox + r.x,
							y: oy + r.y,
							width: r.w,
							height: TICK.h,
						},
						rx: 0.8,
						ry: 0.8,
					});
				}

				const labels = tl.labels.map((l) => {
					const t = mono(
						l.text,
						l.hi ? 500 : 400,
						0.06,
						l.hi ? fg : theme.muted,
					);
					const w = l.squeeze || t.w;

					return {
						t,
						x: ox + l.cx - w / 2,
						y: oy + l.y - base(t),
						sx: l.squeeze ? l.squeeze / t.w : 1,
					};
				});
				const marks = tl.marks.map((m) => {
					const t = mono(m.text, 500, 0.06, fg);

					return {
						t,
						x: ox + m.cx - t.w / 2,
						y: oy + m.y - base(t),
						d: m.d,
					};
				});
				const rule = tl.rule
					? (() => {
							const label = mono(tl.rule.label, 500, 0, fg);
							const paint = stroke(fg, 1.2);

							paint.setStrokeCap(StrokeCap.Butt);
							paint.setPathEffect(
								Skia.PathEffect.MakeDash([4, 3], 0),
							);

							return {
								x1: ox + tl.rule.x1,
								x2: ox + tl.rule.x2,
								y: oy + tl.rule.y,
								paint,
								path: Skia.PathBuilder.Make()
									.moveTo(ox + tl.rule.x1, oy + tl.rule.y)
									.lineTo(ox + tl.rule.x2, oy + tl.rule.y)
									.detach(),
								label,
								lx: ox + tl.rule.lx,
								ly: oy + tl.rule.ly - base(label),
							};
						})()
					: null;
				const drawLabels = (canvas: SkCanvas) => {
					for (const l of labels) {
						canvas.save();
						canvas.translate(l.x, l.y);
						canvas.scale(l.sx, 1);
						l.t.p.paint(canvas, 0, 0);
						canvas.restore();
					}
				};
				const on = {
					x: tl.on.map((r) => ox + r.x),
					y: tl.on.map((r) => oy + r.y),
					w: tl.on.map((r) => r.w),
					d: tl.on.map((r) => r.d),
					dim: tl.on.map((r) => r.dim),
				};
				const offShape = offPath.detach();
				const picture = createPicture((canvas) => {
					offPaint.setAlphaf(softA);
					canvas.drawPath(offShape, offPaint);

					for (let i = 0; i < on.x.length; i++) {
						canvas.drawRRect(
							{
								rect: {
									x: on.x[i],
									y: on.y[i],
									width: on.w[i],
									height: TICK.h,
								},
								rx: 0.8,
								ry: 0.8,
							},
							on.dim[i] ? dimPaint : tickPaint,
						);
					}

					drawLabels(canvas);

					for (const m of marks) {
						m.t.p.paint(canvas, m.x, m.y);
					}

					if (rule) {
						canvas.drawPath(rule.path, rule.paint);
						rule.label.p.paint(canvas, rule.lx, rule.ly);
					}
				});

				return {
					on,
					off: offShape,
					labels: createPicture(drawLabels),
					labelBox: {
						x: ox - 4,
						y: oy + TICK.base,
						width: SAFE_W + 8,
						height: tl.vbY + tl.vbH - TICK.base + 6,
					},
					marks,
					rule,
					picture,
					end: Math.max(
						tl.lastTick + 0.28,
						0.6,
						rule ? 1.6 : 0,
						marks.length ? tl.lastMark + 0.4 : 0,
					),
				};
			})()
		: null;

	const blend = Skia.Paint();

	blend.setBlendMode(BlendMode.Multiply);

	const sealPaint = Skia.Paint();

	sealPaint.setBlendMode(BlendMode.Multiply);

	const reelMask = Skia.Paint();

	reelMask.setBlendMode(BlendMode.DstIn);
	reelMask.setShader(
		Skia.Shader.MakeLinearGradient(
			{ x: 0, y: 0 },
			{ x: 0, y: REEL_H },
			[
				Skia.Color("transparent"),
				Skia.Color("transparent"),
				Skia.Color("black"),
				Skia.Color("black"),
				Skia.Color("transparent"),
			],
			[
				0,
				14 / REEL_H,
				(ITEM.pad + 3) / REEL_H,
				(REEL_H - ITEM.pad) / REEL_H,
				1,
			],
			TileMode.Clamp,
		),
	);

	const thud = stroke(theme.line, 1.5);

	return {
		time: {
			landed,
			stamp: landed + 0.08,
			tally: landed + 0.55,
			tallyEnd: landed + 0.55 + (tally ? tally.end : 0),
			why: landed + 0.95,
			grow: landed + 0.55,
			grown: landed + 0.55 + 1.3,
			settled: landed + 1.85,
			engraved: Math.max(...rings.map((r) => r.delay)) + ENGRAVE,
		},
		ask: {
			big: bigWords,
			small: smallWords,
			bigDot,
			smallDot,
			delay: flat.map(
				(_, i) => 0.4 + i * 0.13 + (i >= ASK[0].length ? 0.14 : 0),
			),
		},
		geo,
		the,
		theY: nameY,
		reel: {
			items,
			top: reelTop,
			start: schedule.start,
			dur: schedule.dur,
			soft: schedule.soft,
			total: schedule.total,
		},
		seal: { image: seal.image, box: seal.box, center: sealCenter },
		art: {
			rings,
			box: artBox,
			center: sealCenter,
			base: artBase,
			final: artFinal,
		},
		tally,
		why: {
			pre,
			post,
			second,
			digits,
			n: v.r.n ?? 0,
			counted,
			fit: fit1,
			preW,
			top: [whyY, whyY + maskH[0]],
			maskH,
			innerH,
		},
		paint: {
			group,
			erase,
			blend,
			seal: sealPaint,
			plain: Skia.Paint(),
			reel: Skia.Paint(),
			reelBlur: Skia.Paint(),
			reelMask,
			thud,
			lineA: Skia.Color(theme.line)[3],
			tick: tickPaint,
			dim: dimPaint,
			off: offPaint,
			fgA,
			softA,
		},
	};
}

function reelSettle(p: number) {
	"worklet";

	return 1 + 1.8 * (p - 1) ** 3 + 0.8 * (p - 1) ** 2;
}

function posAt(s: number, r: Scene["reel"]) {
	"worklet";

	let pos = 0;

	for (let i = 0; i < r.start.length; i++) {
		if (s >= r.start[i]) {
			const p = Math.min(1, (s - r.start[i]) / r.dur[i]);

			pos = i + (r.soft[i] ? reelSettle(p) : outCubic(p));
		}
	}

	return pos;
}

function drawBackground(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	const a = s.art;
	const b = a.box;
	const dst = { x: b.x, y: b.y, width: b.w, height: b.h };

	if (t >= s.time.settled && a.final) {
		canvas.drawImageRectOptions(
			a.final,
			{ x: 0, y: 0, width: a.final.width(), height: a.final.height() },
			dst,
			FilterMode.Linear,
			MipmapMode.None,
			s.paint.plain,
		);

		return;
	}

	canvas.saveLayer(s.paint.group, dst);

	const growing = t >= s.time.grow && t < s.time.grown;

	if (t < s.time.engraved || growing || !a.base) {
		const grow = inOutCubic(phase(t, s.time.grow, 1.3));

		canvas.save();
		canvas.translate(a.center.x, a.center.y);

		for (let i = 0; i < a.rings.length; i++) {
			const ring = a.rings[i];
			const q = bezier(0.25, 0.7, 0.35, 1, phase(t, ring.delay, ENGRAVE));

			if (q <= 0) {
				continue;
			}

			let path = ring.g0;

			if (ring.g1 && grow > 0) {
				path =
					grow >= 1
						? ring.g1
						: (ring.g1.interpolate(ring.g0, grow) ?? ring.g0);
			}

			if (q >= 1) {
				canvas.drawPath(path, ring.plain);
				continue;
			}

			const h = (q * ring.len) / 2;

			ring.dash.setPathEffect(
				Skia.PathEffect.MakeDash([h, (1 - q) * ring.len, h, 0.01], 0),
			);
			canvas.drawPath(path, ring.dash);
		}

		canvas.restore();
	} else {
		canvas.drawImageRectOptions(
			a.base,
			{ x: 0, y: 0, width: a.base.width(), height: a.base.height() },
			dst,
			FilterMode.Linear,
			MipmapMode.None,
			s.paint.plain,
		);
	}

	holes(canvas, t, s.geo, s.paint.erase);
	canvas.restore();
}

function drawAsk(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	const a = s.ask;
	const g = s.geo;
	const last = g.ask.length - 1;

	if (t >= SHRUNK) {
		for (let i = 0; i < a.small.length; i++) {
			a.small[i].p.paint(
				canvas,
				g.ask[i].x + g.dx[i],
				g.ask[i].y + g.dy[i],
			);
		}

		for (let j = 0; j < 3; j++) {
			a.smallDot.p.paint(
				canvas,
				g.ask[last].x + g.dx[last] + j * a.smallDot.w,
				g.ask[last].y + g.dy[last],
			);
		}

		return;
	}

	if (t >= T.shrink) {
		const raw = phase(t, T.shrink, SHRINK_DUR);
		const span = 1 - STAGGER * last;

		for (let i = 0; i <= last; i++) {
			const b = g.ask[i];
			const p = inOutCubic(clamp((raw - i * STAGGER) / span));
			const k = 1 + (g.k - 1) * p;

			canvas.save();
			canvas.translate(b.x + g.dx[i] * p, b.y + g.dy[i] * p);
			canvas.scale(k, k);

			if (i < last) {
				a.big[i].p.paint(canvas, 0, 0);
			} else {
				for (let j = 0; j < 3; j++) {
					a.bigDot.p.paint(canvas, j * a.bigDot.w, 0);
				}
			}

			canvas.restore();
		}

		return;
	}

	for (let i = 0; i < last; i++) {
		const p = settle(phase(t, a.delay[i], BIG.dur));

		if (p <= 0) {
			continue;
		}

		const b = g.ask[i];
		const y = b.y + BIG.rise * BIG.size * (1 - p);

		if (p >= 0.999) {
			a.big[i].p.paint(canvas, b.x, y);
			continue;
		}

		const paint = Skia.Paint();
		const blur = BIG.blur * (1 - p);
		const m = 3 * blur + 4;

		paint.setAlphaf(p);

		if (blur > 0.05) {
			paint.setImageFilter(
				Skia.ImageFilter.MakeBlur(blur, blur, TileMode.Decal, null),
			);
		}

		canvas.saveLayer(paint, {
			x: b.x - m,
			y: y - m,
			width: b.w + 2 * m,
			height: b.h + 2 * m,
		});
		a.big[i].p.paint(canvas, b.x, y);
		canvas.restore();
	}

	const d = g.ask[last];

	for (let j = 0; j < 3; j++) {
		const o = cssEase(phase(t, 1.4 + j * 0.16, 0.35));
		const x = d.x + j * a.bigDot.w;

		faded(
			canvas,
			o,
			() => {
				a.bigDot.p.paint(canvas, x, d.y);
			},
			{ x: x - 2, y: d.y, width: a.bigDot.w + 4, height: d.h },
		);
	}
}

function drawThe(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	const p = settle(phase(t, T.reel, 0.7));

	if (p <= 0) {
		return;
	}

	const y = s.theY + 14 * (1 - p);

	faded(
		canvas,
		p,
		() => {
			s.the.p.paint(canvas, PX, y);
		},
		{ x: PX - 4, y: y - 4, width: s.the.w + 8, height: s.the.h + 8 },
	);
}

function drawReel(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	if (t < T.reel) {
		return;
	}

	const r = s.reel;
	const a = cssEase(phase(t, T.reel, 0.25));
	const now = Math.min(t - T.reel, r.total);
	const before = Math.max(0, now - 1 / 60);
	const pos = posAt(now, r);
	const speed =
		now > before ? Math.abs(pos - posAt(before, r)) / (now - before) : 0;
	const sd = Math.min(7, speed * PITCH * 0.0032);
	const ju = phase(t, s.time.stamp + 0.24, 0.4);
	let jolt = 0;

	if (ju > 0 && ju < 1) {
		jolt =
			ju < 0.3
				? 3 * settle(ju / 0.3)
				: 3 * (1 - settle((ju - 0.3) / 0.7));
	}

	const top = r.top + jolt;
	const drawItem = (i: number, y: number) => {
		const it = r.items[i];

		it.l1.p.paint(canvas, PX, y);

		if (it.l2) {
			it.l2.p.paint(canvas, PX, y + it.lh);
		}
	};

	if (now >= r.total && a >= 0.999) {
		drawItem(r.items.length - 1, top + ITEM.pad);

		return;
	}

	const bounds = { x: PX - 4, y: top, width: SAFE_W + 8, height: REEL_H };

	s.paint.reel.setAlphaf(a);
	canvas.saveLayer(s.paint.reel, bounds);
	canvas.clipRect(
		{ x: PX, y: top, width: SAFE_W, height: REEL_H },
		ClipOp.Intersect,
		true,
	);

	const blurred = sd > 0.15;

	if (blurred) {
		s.paint.reelBlur.setImageFilter(
			Skia.ImageFilter.MakeBlur(0, sd, TileMode.Decal, null),
		);
		canvas.saveLayer(s.paint.reelBlur, bounds);
	}

	for (let i = 0; i < r.items.length; i++) {
		const y = top + ITEM.pad + (i - pos) * PITCH;

		if (y > top + REEL_H || y + ITEM.h < top) {
			continue;
		}

		drawItem(i, y);
	}

	if (blurred) {
		canvas.restore();
	}

	canvas.save();
	canvas.translate(PX, top);
	canvas.drawRect(
		{ x: -4, y: -4, width: SAFE_W + 8, height: REEL_H + 8 },
		s.paint.reelMask,
	);
	canvas.restore();
	canvas.restore();
}

function drawSeal(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	const u = (t - s.time.stamp) / 0.5;
	const img = s.seal.image;

	if (u <= 0 || !img) {
		return;
	}

	let sc = 1;
	let rot = SEAL.tilt;
	let op = 0.94;

	if (u < 0.5) {
		const q = bezier(0.55, 0, 0.9, 0.4, u / 0.5);

		sc = lerp(2.2, 0.95, q);
		rot = lerp(-3, -13, q);
		op = 0.94 * q;
	} else if (u < 0.72) {
		const q = settle((u - 0.5) / 0.22);

		sc = lerp(0.95, 1.015, q);
		rot = lerp(-13, -12, q);
	} else if (u < 1) {
		sc = lerp(1.015, 1, cssEase((u - 0.72) / 0.28));
	}

	const c = s.seal.center;
	const b = s.seal.box;
	const tp = settle(clamp((t - s.time.stamp - 0.25) / 0.8));
	const thudA = 1 - tp;
	const image = (paint: SkPaint) => {
		canvas.save();
		canvas.translate(c.x, c.y);
		canvas.scale(sc, sc);
		canvas.rotate(rot - SEAL.tilt, 0, 0);
		canvas.drawImageRectOptions(
			img,
			{ x: 0, y: 0, width: img.width(), height: img.height() },
			{ x: b.x - c.x, y: b.y - c.y, width: b.w, height: b.h },
			FilterMode.Linear,
			MipmapMode.None,
			paint,
		);
		canvas.restore();
	};

	if (thudA <= 0.001) {
		s.paint.seal.setAlphaf(op);
		image(s.paint.seal);

		return;
	}

	const ts = sc * lerp(0.95, 1.7, tp);
	const r = Math.max(SEAL_HALF * sc, (SEAL.ring + 2) * ts) + 4;

	s.paint.blend.setAlphaf(op);
	canvas.saveLayer(s.paint.blend, {
		x: c.x - r,
		y: c.y - r,
		width: 2 * r,
		height: 2 * r,
	});
	s.paint.thud.setAlphaf(s.paint.lineA * thudA);
	canvas.save();
	canvas.translate(c.x, c.y);
	canvas.scale(ts, ts);
	canvas.drawCircle(0, 0, SEAL.ring, s.paint.thud);
	canvas.restore();
	image(s.paint.plain);
	canvas.restore();
}

function drawTally(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	const tl = s.tally;
	const t0 = s.time.tally;

	if (!tl || t < t0) {
		return;
	}

	if (t >= s.time.tallyEnd) {
		canvas.drawPicture(tl.picture);

		return;
	}

	const fade = cssEase(phase(t, t0, 0.6));
	const p = s.paint;

	if (fade > 0) {
		p.off.setAlphaf(p.softA * fade);
		canvas.drawPath(tl.off, p.off);
	}

	for (let i = 0; i < tl.on.x.length; i++) {
		const q = phase(t, t0 + tl.on.d[i], 0.28);

		if (q <= 0) {
			continue;
		}

		const e = spring(q);
		const w = tl.on.w[i] * lerp(0.2, 1, e);
		const paint = tl.on.dim[i] ? p.dim : p.tick;

		paint.setAlphaf(p.fgA * (tl.on.dim[i] ? 0.32 : 1) * clamp(e));
		canvas.drawRRect(
			{
				rect: {
					x: tl.on.x[i] + (tl.on.w[i] - w) / 2,
					y: tl.on.y[i],
					width: w,
					height: TICK.h,
				},
				rx: 0.8 * lerp(0.2, 1, e),
				ry: 0.8,
			},
			paint,
		);
	}

	p.tick.setAlphaf(p.fgA);
	p.dim.setAlphaf(p.fgA * 0.32);
	faded(
		canvas,
		fade,
		() => {
			canvas.drawPicture(tl.labels);
		},
		tl.labelBox,
	);

	for (let i = 0; i < tl.marks.length; i++) {
		const m = tl.marks[i];

		faded(
			canvas,
			cssEase(phase(t, t0 + m.d, 0.4)),
			() => {
				m.t.p.paint(canvas, m.x, m.y);
			},
			{ x: m.x - 4, y: m.y - 2, width: m.t.w + 8, height: m.t.h + 4 },
		);
	}

	const rule = tl.rule;

	if (rule) {
		const reveal = camera(phase(t, t0 + 0.55, 0.8));

		if (reveal > 0) {
			canvas.save();
			canvas.clipRect(
				{
					x: rule.x1,
					y: rule.y - 2,
					width: (rule.x2 - rule.x1) * reveal,
					height: 4,
				},
				ClipOp.Intersect,
				true,
			);
			canvas.drawPath(rule.path, rule.paint);
			canvas.restore();
		}

		faded(
			canvas,
			cssEase(phase(t, t0 + 1.2, 0.4)),
			() => {
				rule.label.p.paint(canvas, rule.lx, rule.ly);
			},
			{
				x: rule.lx - 2,
				y: rule.ly - 2,
				width: rule.label.w + 4,
				height: rule.label.h + 4,
			},
		);
	}
}

function drawWhy(canvas: SkCanvas, t: number, s: Scene) {
	"worklet";

	const w = s.why;

	if (t < s.time.why) {
		return;
	}

	for (let j = 0; j < 2; j++) {
		const p = settle(phase(t, s.time.why + j * 0.12, 0.9));

		if (p <= 0) {
			continue;
		}

		const top = w.top[j];
		const y = top + 1.1 * w.innerH[j] * (1 - p);
		const clip = p < 0.999;

		if (clip) {
			canvas.save();
			canvas.clipRect(
				{ x: PX, y: top, width: SAFE_W, height: w.maskH[j] },
				ClipOp.Intersect,
				true,
			);
		}

		if (j === 1) {
			w.second.p.paint(canvas, PX, y);
		} else if (!w.counted) {
			w.post.p.paint(canvas, PX, y);
		} else {
			const str = fmt(w.n * outQuart(phase(t, s.time.why, 1.1)));
			const nw = numberWidth(w.digits, str);

			canvas.save();
			canvas.translate(PX, y);
			canvas.scale(w.fit, w.fit);

			if (w.pre) {
				w.pre.p.paint(canvas, 0, 0);
			}

			drawNumber(canvas, w.digits, str, w.preW, 0);
			w.post.p.paint(canvas, w.preW + nw, 0);
			canvas.restore();
		}

		if (clip) {
			canvas.restore();
		}
	}
}

export const verdict = defineSlide<Scene>({
	id: "verdict",
	name: "The verdict",
	ink: ink.oxblood,
	theme: "paper",
	dur: DUR,
	build,
	taps: (s) => [{ at: s.geo.at.seal + 0.35, strong: true }],
	draw(canvas, t, s) {
		"worklet";

		drawBackground(canvas, t, s);
		drawAsk(canvas, t, s);
		drawThe(canvas, t, s);
		drawReel(canvas, t, s);
		drawSeal(canvas, t, s);
		drawTally(canvas, t, s);
		drawWhy(canvas, t, s);
	},
});
