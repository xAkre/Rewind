import { verdictFor } from "@/story/slides/verdict";
import { LATE } from "@/story/span";
import type {
	Best,
	DayWorkout,
	Range,
	Records,
	Workout,
	Year,
} from "@/story/year";
import { duringPhrase, exerciseOf, sameSport } from "./exercise";
import {
	type Calendar,
	clock,
	dayLabel,
	hm,
	landmark,
	monthOf,
	sleeperType,
	sum,
	topPercent,
} from "./figures";
import {
	type Days,
	daysIn,
	type ExerciseRecord,
	type Raw,
	type SleepRecord,
	type Span,
} from "./raw";

const DAY = 86_400_000;
const HOUR = 3_600_000;
const GOAL = 8000;
const ACTIVE_STEPS = 5000;
const STRIDE = 0.75;
const WEEK = 7;
const BATHTUB = 200;
const PIZZA = 2270;
const MARATHON = 2600;

const MONTHS = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
];

type Context = Calendar & {
	year: number;
	days: number;
	daysInMonth: number[];
	label: (i: number) => string;
	dayAt: (local: number) => number;
};

type Session = {
	day: number;
	start: number;
	end: number;
	minutes: number;
	km: number;
	kcal: number;
	name: string;
	kind: string;
	distance: boolean;
};

const round1 = (v: number) => Math.round(v * 10) / 10;

const hourOf = (local: number) => (((local % DAY) + DAY) % DAY) / HOUR;

function context(year: number): Context {
	const daysInMonth = MONTHS.map(
		(_, m) => (Date.UTC(year, m + 1, 1) - Date.UTC(year, m, 1)) / DAY,
	);
	const monthStart = daysInMonth.map((_, m) => sum(daysInMonth.slice(0, m)));
	const cal = { months: [...MONTHS], monthStart };
	const origin = Date.UTC(year, 0, 1);

	return {
		...cal,
		year,
		days: daysIn(year),
		daysInMonth,
		label: (i) => (i >= 0 ? dayLabel(cal, i) : ""),
		dayAt: (local) => Math.floor((local - origin) / DAY),
	};
}

function pick(values: number[], better: (a: number, b: number) => boolean) {
	let found = -1;

	for (let i = 0; i < values.length; i++) {
		if (values[i] > 0 && (found < 0 || better(values[i], values[found]))) {
			found = i;
		}
	}

	return found;
}

const highest = (values: number[]) => pick(values, (a, b) => a > b);

const lowest = (values: number[]) => pick(values, (a, b) => a < b);

function byMonth(ctx: Context, values: number[]) {
	return ctx.months.map((_, m) =>
		sum(
			values.slice(
				ctx.monthStart[m],
				ctx.monthStart[m] + ctx.daysInMonth[m],
			),
		),
	);
}

function countByMonth(ctx: Context, keep: (i: number) => boolean) {
	return ctx.months.map((_, m) => {
		let n = 0;

		for (
			let i = ctx.monthStart[m];
			i < ctx.monthStart[m] + ctx.daysInMonth[m];
			i++
		) {
			if (keep(i)) {
				n++;
			}
		}

		return n;
	});
}

function circularMean(hours: number[]) {
	const angles = hours.map((h) => (h / 24) * 2 * Math.PI);
	const x = sum(angles.map(Math.cos));
	const y = sum(angles.map(Math.sin));

	return ((Math.atan2(y, x) / (2 * Math.PI)) * 24 + 24) % 24;
}

function span(minutes: number) {
	const m = Math.round(minutes);

	return m < 60 ? `${m}m` : hm(m / 60);
}

const SAME = 0.5;
const FRAGMENT = 15 * 60_000;
const COVERED = 0.8;

function overlap(a: Span, b: Span) {
	return Math.min(a.end, b.end) - Math.max(a.start, b.start);
}

function twins(a: Span, b: Span) {
	return overlap(a, b) > SAME * Math.min(a.end - a.start, b.end - b.start);
}

function fuller(a: ExerciseRecord, b: ExerciseRecord) {
	const la = a.end - a.start;
	const lb = b.end - b.start;

	if (a.km > 0 !== b.km > 0) {
		const [km, other] = a.km > 0 ? [la, lb] : [lb, la];
		const fragment = km < FRAGMENT && km < SAME * other;

		return a.km > 0 !== fragment;
	}

	return la >= lb;
}

function distinctWorkouts(records: ExerciseRecord[]) {
	const kept: ExerciseRecord[] = [];

	for (const record of [...records].sort((a, b) => a.start - b.start)) {
		let twin = -1;

		for (let i = kept.length - 1; i >= 0; i--) {
			if (kept[i].start < record.start - DAY) {
				break;
			}

			if (
				twins(kept[i], record) &&
				sameSport(kept[i].type, record.type)
			) {
				twin = i;
				break;
			}
		}

		if (twin < 0) {
			kept.push(record);
			continue;
		}

		const other = kept[twin];
		const [keep, drop] = fuller(record, other)
			? [record, other]
			: [other, record];

		kept[twin] = {
			...keep,
			type: keep.type || drop.type,
			km: keep.km || drop.km,
			kcal: keep.kcal || drop.kcal,
		};
	}

	return kept;
}

function todayOf(ctx: Context) {
	const now = Date.now();
	const i = ctx.dayAt(now - new Date(now).getTimezoneOffset() * 60_000);

	return i >= 0 && i < ctx.days ? i : -1;
}

function sessionsOf(ctx: Context, raw: Raw): Session[] {
	const sessions: Session[] = [];

	for (const record of raw.exercise) {
		const minutes = (record.end - record.start) / 60_000;
		const day = ctx.dayAt(record.start + record.offset);

		if (minutes < 1 || day < 0 || day >= ctx.days) {
			continue;
		}

		const exercise = exerciseOf(record.type);

		sessions.push({
			day,
			start: record.start,
			end: record.end,
			minutes,
			km: record.km,
			kcal: record.kcal,
			name: exercise.name,
			kind: exercise.kind,
			distance: !!exercise.distance,
		});
	}

	return sessions;
}

function streakOf(ctx: Context, daily: number[]): Year["streak"] {
	const runs: [number, number][] = [];

	for (let i = 0, from = -1; i <= daily.length; i++) {
		if (i < daily.length && daily[i] >= GOAL) {
			if (from < 0) {
				from = i;
			}
		} else if (from >= 0) {
			runs.push([from, i - 1]);
			from = -1;
		}
	}

	runs.sort((a, b) => b[1] - b[0] - (a[1] - a[0]) || a[0] - b[0]);

	const [a, b] = runs;
	const goalDays = daily.filter((v) => v >= GOAL).length;

	if (!a) {
		return {
			days: 0,
			from: "",
			to: "",
			fromIndex: -1,
			toIndex: -1,
			goal: GOAL,
			nextBest: null,
			goalDays,
		};
	}

	return {
		days: a[1] - a[0] + 1,
		from: ctx.label(a[0]),
		to: ctx.label(a[1]),
		fromIndex: a[0],
		toIndex: a[1],
		goal: GOAL,
		nextBest: b
			? {
					days: b[1] - b[0] + 1,
					from: ctx.label(b[0]),
					to: ctx.label(b[1]),
				}
			: null,
		goalDays,
	};
}

function stepsOf(ctx: Context, raw: Raw, sessions: Session[]): Year["steps"] {
	const daily = raw.steps.map((v) => Math.max(0, Math.round(v)));
	const recorded = daily.filter((v) => v > 0).length;
	const total = sum(daily);
	const monthly = byMonth(ctx, daily).map((v) => Math.round(v / 1000));
	const rec = countByMonth(ctx, (i) => daily[i] > 0);
	const workoutDays = new Set(sessions.map((s) => s.day));
	const active = (i: number) =>
		daily[i] >= ACTIVE_STEPS || workoutDays.has(i);
	const metres = daily.map((v, i) =>
		Math.max(raw.metres[i] || 0, v * STRIDE),
	);
	const distanceKm = Math.round(sum(metres) / 1000);
	const withData = ctx.months.map((_, m) => m).filter((m) => rec[m] > 0);
	const whole = withData.filter((m) => rec[m] >= ctx.daysInMonth[m] - 3);
	const monthlyAvg = whole.length
		? Math.round(sum(whole.map((m) => monthly[m])) / whole.length)
		: 0;
	const totals = byMonth(ctx, daily);
	const rate = (m: number) => totals[m] / rec[m];
	const weeks = withData.filter((m) => rec[m] >= WEEK);
	const pool = weeks.length ? weeks : withData;
	const pk = pool.length
		? pool.reduce((a, m) => (rate(m) > rate(a) ? m : a))
		: 0;
	const qt = pool.length
		? pool.reduce((a, m) => (rate(m) < rate(a) ? m : a))
		: 0;
	const usual = pool.length ? sum(pool.map(rate)) / pool.length : 0;
	const fi = daily.findIndex((v) => v > 0);
	const bi = highest(daily);
	const today = todayOf(ctx);
	const full = daily.filter(
		(v, i) => v > 0 && i !== today && !(i === fi && fi >= LATE),
	);
	const dailyAvg = full.length
		? Math.round(sum(full) / full.length)
		: recorded
			? Math.round(total / recorded)
			: 0;

	return {
		total,
		dailyAvg,
		topPercent: recorded ? topPercent(dailyAvg) : 0,
		activeDays: daily.filter((_, i) => active(i)).length,
		distanceKm,
		distanceLike: distanceKm > 0 ? landmark(distanceKm) : "",
		first: { date: ctx.label(fi), value: fi >= 0 ? daily[fi] : 0 },
		best: { date: ctx.label(bi), value: bi >= 0 ? daily[bi] : 0 },
		monthly,
		monthlyAvg,
		peak: {
			month: ctx.months[pk],
			index: pk,
			value: monthly[pk],
			vsAverage: usual ? Math.round((rate(pk) / usual - 1) * 100) : 0,
		},
		quietest: { month: ctx.months[qt], index: qt, value: monthly[qt] },
		daily,
		activeMonthly: countByMonth(ctx, active),
	};
}

function heartOf(
	ctx: Context,
	raw: Raw,
	sessions: Session[],
	asleep: (at: number) => boolean,
): Year["heart"] {
	const h = raw.heart;
	const workoutAt = (at: number | null) =>
		at === null
			? undefined
			: sessions.find((s) => at >= s.start && at <= s.end);
	const peakWorkout = workoutAt(h.peakAt);
	const peakDuring = peakWorkout
		? duringPhrase(peakWorkout.kind)
		: h.peakAt !== null && asleep(h.peakAt)
			? "sleep"
			: "";
	const lowDuring = h.lowAt !== null && asleep(h.lowAt) ? "sleep" : "";
	const months = raw.resting.map((v) => (v > 0 ? Math.round(v) : null));
	const known = months.filter((v): v is number => v !== null);
	const covered = h.days ? h.days.last - h.days.first + 1 : 0;

	return {
		restingStart: known[0] ?? 0,
		restingEnd: known[known.length - 1] ?? 0,
		restingMonthly: months,
		peak: {
			value: Math.round(h.max),
			date: ctx.label(h.peakDay),
			during: peakDuring,
		},
		lowest: {
			value: Math.round(h.min),
			during: lowDuring,
			date: ctx.label(h.lowDay),
		},
		average: Math.round(h.average),
		...(h.average > 0 && covered
			? { days: covered, hours: h.hours, seen: h.seen }
			: {}),
	};
}

const SPLIT = HOUR;
const NIGHT = 3;

function richer(a: SleepRecord, b: SleepRecord) {
	if (a.staged !== b.staged) {
		return a.staged;
	}

	return a.end - a.start > b.end - b.start;
}

function mergedSleep(records: SleepRecord[]) {
	const sorted = [...records].sort((a, b) => a.start - b.start);
	const merged: SleepRecord[] = [];

	for (const record of sorted) {
		const last = merged[merged.length - 1];

		if (!last || record.start - last.end >= SPLIT) {
			merged.push({ ...record });
			continue;
		}

		if (twins(last, record)) {
			const [rich, poor] = richer(record, last)
				? [record, last]
				: [last, record];
			const shared = overlap(rich, poor);
			const length = poor.end - poor.start;

			merged[merged.length - 1] =
				shared >= COVERED * length ||
				rich.end - rich.start >= NIGHT * HOUR
					? { ...rich }
					: {
							...rich,
							start: Math.min(rich.start, poor.start),
							end: Math.max(rich.end, poor.end),
							awake:
								rich.awake +
								(length > 0
									? (poor.awake * (length - shared)) / length
									: 0),
						};

			continue;
		}

		const gap = Math.max(0, record.start - last.end) / 60_000;
		const length = record.end - record.start;
		const outside = Math.max(0, record.end - last.end);

		last.awake +=
			gap + (length > 0 ? (record.awake * outside) / length : 0);
		last.end = Math.max(last.end, record.end);
		last.staged = last.staged || record.staged;
	}

	return merged;
}

function inSmallHours(record: SleepRecord) {
	const end = record.end + record.offset;
	const midnight = Math.floor(end / DAY) * DAY;

	return record.start + record.offset < midnight + 6 * HOUR;
}

function sleepOf(ctx: Context, raw: Raw): Year["sleep"] {
	const nightly = Array<number>(ctx.days).fill(0);
	const main = new Map<
		number,
		{ hours: number; bed: number; wake: number }
	>();
	const byDay = new Map<number, SleepRecord[]>();
	const length = (r: SleepRecord) => (r.end - r.start) / HOUR - r.awake / 60;
	let naps = 0;

	for (const record of mergedSleep(raw.sleep)) {
		const day = ctx.dayAt(record.end + record.offset);

		if (length(record) <= 0 || day < 0 || day >= ctx.days) {
			continue;
		}

		byDay.set(day, [...(byDay.get(day) ?? []), record]);
	}

	for (const [day, list] of byDay) {
		const longest = list.reduce((a, r) => (length(r) > length(a) ? r : a));
		const parts = list.filter((r) => r === longest || inSmallHours(r));
		const hours = sum(parts.map(length));

		naps += sum(list.filter((r) => !parts.includes(r)).map(length));

		if (hours >= NIGHT || (hours >= 1 && parts.some(inSmallHours))) {
			const first = parts.reduce((a, r) => (r.start < a.start ? r : a));
			const last = parts.reduce((a, r) => (r.end > a.end ? r : a));

			nightly[day] = hours;
			main.set(day, {
				hours,
				bed: hourOf(first.start + first.offset),
				wake: hourOf(last.end + last.offset),
			});
		} else {
			naps += hours;
		}
	}

	const nights = nightly.filter((h) => h > 0);

	if (!nights.length) {
		return {
			hours: 0,
			fullDays: 0,
			avgNight: "",
			avgNightHours: 0,
			longest: { date: "", value: "" },
			shortest: { date: "", value: "", hours: 0 },
			bedtime: "",
			wake: "",
			type: "",
			nightly: nightly.map(() => 0),
		};
	}

	const total = sum(nights) + naps;
	const mean = sum(nights) / nights.length;
	const li = highest(nightly);
	const si = lowest(nightly);
	const proper = [...main.values()].filter((n) => n.hours >= NIGHT);
	const pool = proper.length ? proper : [...main.values()];
	const bed = circularMean(pool.map((n) => n.bed));
	const wake = circularMean(pool.map((n) => n.wake));

	return {
		hours: Math.round(total),
		fullDays: Math.floor(total / 24),
		avgNight: hm(mean),
		avgNightHours: round1(mean),
		longest: { date: ctx.label(li), value: hm(nightly[li]) },
		shortest: {
			date: ctx.label(si),
			value: hm(nightly[si]),
			hours: round1(nightly[si]),
		},
		bedtime: clock(bed),
		wake: clock(wake),
		type: sleeperType(bed, wake),
		nightly: nightly.map(round1),
	};
}

function asleepAt(raw: Raw) {
	return (at: number) =>
		raw.sleep.some((record) => at >= record.start && at <= record.end);
}

function waterOf(ctx: Context, raw: Raw): Year["water"] {
	const daily = raw.litres;
	const logged = daily.filter((v) => v > 0).length;
	const total = sum(daily);
	const dailyAvg = logged ? round1(total / logged) : 0;
	const bi = highest(daily);

	return {
		litres: Math.round(total),
		dailyAvg,
		best: { date: ctx.label(bi), value: bi >= 0 ? round1(daily[bi]) : 0 },
		glasses: Math.round(total * 4),
		glassesPerDay: Math.round(dailyAvg * 4),
		bathtubs: round1(total / BATHTUB),
	};
}

function workoutsOf(ctx: Context, sessions: Session[]): Year["workouts"] {
	const groups = new Map<string, Workout & { monthly: number[] }>();
	const daily = Array<number>(ctx.days).fill(0);

	for (const s of sessions) {
		const group = groups.get(s.name) ?? {
			name: s.name,
			minutes: 0,
			sessions: 0,
			km: 0,
			monthly: Array<number>(12).fill(0),
		};

		group.minutes += s.minutes;
		group.sessions += 1;
		group.monthly[monthOf(ctx, s.day)] += s.minutes;

		if (s.distance) {
			group.km = (group.km ?? 0) + s.km;
		}

		groups.set(s.name, group);
		daily[s.day] += 1;
	}

	const top = [...groups.values()]
		.sort((a, b) => b.minutes - a.minutes)
		.slice(0, 5)
		.map(({ km, ...group }) => ({
			...group,
			minutes: Math.round(group.minutes),
			monthly: group.monthly.map(Math.round),
			...(km && km >= 1 ? { km: Math.round(km) } : {}),
		}));
	const minutes = Math.round(sum(sessions.map((s) => s.minutes)));
	const longest = sessions.reduce<Session | null>(
		(a, s) => (!a || s.minutes > a.minutes ? s : a),
		null,
	);

	return {
		minutes,
		sessions: sessions.length,
		avgMinutes: sessions.length ? Math.round(minutes / sessions.length) : 0,
		longest: longest
			? {
					value: span(longest.minutes),
					date: ctx.label(longest.day),
					kind: longest.kind,
				}
			: { value: "", date: "", kind: "" },
		top,
		daily,
		kinds: groups.size,
	};
}

function climb(
	ctx: Context,
	list: Session[],
	value: (s: Session) => number,
	kind: boolean,
) {
	const marks: Best[] = [];
	let top = 0;

	for (const s of [...list].sort((a, b) => a.start - b.start)) {
		const v = value(s);

		if (v > top) {
			top = v;
			marks.push({
				date: ctx.label(s.day),
				value: v,
				...(kind && s.kind !== "workout" ? { kind: s.kind } : {}),
			});
		}
	}

	return marks;
}

const ON_FOOT = new Set(["Walking", "Hiking"]);

function recordsOf(ctx: Context, sessions: Session[]): Records {
	if (sessions.length < 2) {
		return {};
	}

	const names = new Set(sessions.map((s) => s.name));
	const only = names.size === 1 ? { type: sessions[0].name } : {};
	const groups = new Map<string, Session[]>();

	for (const s of sessions) {
		const key = ON_FOOT.has(s.name) ? "Walking" : s.name;

		if (s.distance && s.km > 0) {
			groups.set(key, [...(groups.get(key) ?? []), s]);
		}
	}

	const minutes = (list: Session[]) => sum(list.map((s) => s.minutes));
	const main = [...groups.values()].sort(
		(a, b) => b.length - a.length || minutes(b) - minutes(a),
	)[0];
	const burns = sessions.filter((s) => s.kcal >= 1);
	const records: Records = {
		duration: {
			...only,
			marks: climb(ctx, sessions, (s) => Math.round(s.minutes), true),
		},
	};

	if (main && main.length >= 2) {
		const kinds = new Set(main.map((s) => s.name));

		records.distance = {
			type: kinds.size === 1 ? main[0].name : "Walking",
			marks: climb(
				ctx,
				main,
				(s) => Math.round(s.km * 1000) / 1000,
				false,
			),
		};
	}

	if (burns.length >= 2) {
		records.calories = {
			...only,
			marks: climb(ctx, burns, (s) => Math.round(s.kcal), true),
		};
	}

	return records;
}

const FEW = 5;

function basalOf(kcal: number[]) {
	const sorted = kcal.filter((v) => v > 0).sort((a, b) => a - b);
	const median = sorted[Math.floor((sorted.length - 1) / 2)] ?? 0;

	if (median < 1200) {
		return 0;
	}

	if (sorted.length < FEW) {
		return sorted[0];
	}

	const full = sorted.filter((v) => v >= 0.6 * median);

	return full[Math.floor(full.length * 0.1)] ?? 0;
}

function energyOf(ctx: Context, raw: Raw, sessions: Session[]): Year["energy"] {
	const daily = raw.kcal;
	const months = raw.kcalMonths.some((v) => v > 0)
		? raw.kcalMonths
		: byMonth(ctx, daily);
	const basal = basalOf(daily);
	const days = raw.kcalDays;
	const counted = countByMonth(ctx, (i) =>
		days ? i >= days.first && i <= days.last : daily[i] > 0,
	);
	const logged = months.map((v, m) =>
		v > 0 ? counted[m] || ctx.daysInMonth[m] : 0,
	);
	const activeMonthly = months.map((v, m) =>
		v > 0 ? Math.max(0, v - basal * logged[m]) : 0,
	);
	const activeKcal = Math.round(sum(activeMonthly));
	const loggedDays = sum(logged);
	const activeDaily = daily.map((v) => (v > 0 ? Math.max(0, v - basal) : 0));
	const bi = highest(activeDaily);
	const workouts: DayWorkout[] = sessions
		.filter((s) => s.day === bi)
		.map((s) => ({ kind: s.kind, minutes: Math.round(s.minutes) }));

	return {
		totalKcal: Math.round(sum(months)),
		activeKcal,
		activeDailyAvg: loggedDays ? Math.round(activeKcal / loggedDays) : 0,
		activeMonthly: activeMonthly.map((v) => round1(v / 1000)),
		best: {
			date: ctx.label(bi),
			kcal: bi >= 0 ? Math.round(activeDaily[bi]) : 0,
			total: bi >= 0 ? Math.round(daily[bi]) : 0,
			...(workouts.length ? { workouts } : {}),
		},
		pizzas: Math.round(activeKcal / PIZZA),
		marathons: Math.round(activeKcal / MARATHON),
	};
}

function rangeOf(ctx: Context, days: number[]): Range | undefined {
	const inside = days.filter((i) => i >= 0 && i < ctx.days);

	if (!inside.length) {
		return undefined;
	}

	const first = Math.min(...inside);
	const last = Math.max(...inside);

	return { first, last, from: ctx.label(first), to: ctx.label(last) };
}

function daysWith(values: number[]) {
	return values.flatMap((v, i) => (v > 0 ? [i] : []));
}

function ends(days: Days | null) {
	return days ? [days.first, days.last] : [];
}

function spansOf(ctx: Context, raw: Raw): NonNullable<Year["spans"]> {
	return {
		steps: rangeOf(ctx, [...daysWith(raw.steps), ...daysWith(raw.metres)]),
		sleep: rangeOf(
			ctx,
			raw.sleep.map((record) => ctx.dayAt(record.end + record.offset)),
		),
		heart: rangeOf(ctx, ends(raw.heart.days)),
		water: rangeOf(ctx, daysWith(raw.litres)),
		workouts: rangeOf(
			ctx,
			raw.exercise.map((record) =>
				ctx.dayAt(record.start + record.offset),
			),
		),
		energy: rangeOf(
			ctx,
			raw.kcalDays ? ends(raw.kcalDays) : daysWith(raw.kcal),
		),
	};
}

export function yearFrom(input: Raw): Year {
	const raw = { ...input, exercise: distinctWorkouts(input.exercise) };
	const ctx = context(raw.year);
	const sessions = sessionsOf(ctx, raw);
	const steps = stepsOf(ctx, raw, sessions);
	const spans = spansOf(ctx, raw);
	const year: Year = {
		year: raw.year,
		months: [...ctx.months],
		daysInMonth: [...ctx.daysInMonth],
		monthStart: [...ctx.monthStart],
		steps,
		heart: heartOf(ctx, raw, sessions, asleepAt(raw)),
		sleep: sleepOf(ctx, raw),
		water: waterOf(ctx, raw),
		streak: streakOf(ctx, steps.daily),
		workouts: workoutsOf(ctx, sessions),
		energy: energyOf(ctx, raw, sessions),
		verdict: { type: "", traits: [], reason: "" },
		records: recordsOf(ctx, sessions),
		span: rangeOf(
			ctx,
			Object.values(spans).flatMap((range) =>
				range ? [range.first, range.last] : [],
			),
		),
		spans,
		...(todayOf(ctx) >= 0 ? { today: todayOf(ctx) } : {}),
	};
	const verdict = verdictFor(year);

	year.verdict = {
		type: verdict.type,
		traits: verdict.traits,
		reason: verdict.reason,
	};

	return year;
}
