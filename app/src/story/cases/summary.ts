import { seeded } from "../random";
import { verdictFor } from "../slides/verdict";
import type { Workout, Year } from "../year";
import { label, sum } from "./shared";
import type { Case } from "./types";

const GOAL = 8000;

const SEASON = [
	0.8, 0.83, 1.0, 1.09, 1.14, 1.61, 1.28, 1.2, 1.02, 0.88, 0.74, 0.77,
];

const LANDMARKS: [string, number][] = [
	["London to Paris", 344],
	["London to Edinburgh", 534],
	["London to Zurich", 777],
	["London to Berlin", 932],
	["London to Vienna", 1237],
	["London to Rome", 1434],
	["London to Athens", 2390],
	["London to Moscow", 2500],
	["London to Cairo", 3510],
	["London to Dubai", 5470],
	["London to Delhi", 6710],
	["London to Beijing", 8140],
	["London to Tokyo", 9560],
];

const round1 = (n: number) => Math.round(n * 10) / 10;

const dayOf = (d: Year, m: number, day: number) => d.monthStart[m] + day - 1;

function hm(h: number) {
	const min = Math.round(h * 60);

	return `${Math.floor(min / 60)}h ${min % 60}m`;
}

function clock(hhmm: string, addMin: number) {
	const [h, m] = hhmm.split(":").map(Number);
	const t = (h * 60 + m + Math.round(addMin)) % 1440;

	return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

function topPercent(avg: number) {
	const x = (avg * 3) / 4961;

	return Math.max(
		1,
		Math.ceil(100 * Math.exp(-x) * (1 + x + (x * x) / 2) - 1e-9),
	);
}

function landmark(km: number) {
	return LANDMARKS.reduce((a, b) =>
		Math.abs(Math.log(b[1] / km)) < Math.abs(Math.log(a[1] / km)) ? b : a,
	)[0];
}

type Run = { from: number; to: number; days: number };

function runs(daily: number[]) {
	const out: Run[] = [];

	for (let i = 0, start = -1; i <= daily.length; i++) {
		const on = i < daily.length && daily[i] >= GOAL;

		if (on && start < 0) {
			start = i;
		}

		if (!on && start >= 0) {
			out.push({ from: start, to: i - 1, days: i - start });
			start = -1;
		}
	}

	return out.sort((a, b) => b.days - a.days || a.from - b.from);
}

type StepsSpec = {
	avg: number;
	seed: number;
	streak: number;
	from?: number;
	big?: [number, number][];
};

function steps(d: Year, { avg, seed, streak, from = 0, big = [] }: StepsSpec) {
	const rand = seeded(seed);
	const daily: number[] = [];

	for (let m = 0; m < 12; m++) {
		const mean = avg * SEASON[m];

		for (let i = 0; i < d.daysInMonth[m]; i++) {
			daily.push(Math.round(mean * (0.55 + 0.9 * rand())));
		}
	}

	for (const [i, v] of big) {
		daily[i] = v;
	}

	const miss = () => GOAL - 700 - Math.round(rand() * 2500);
	const keep = new Set<number>();

	if (streak >= 2) {
		const to = from + streak - 1;

		for (let i = from; i <= to; i++) {
			daily[i] = Math.max(
				daily[i],
				GOAL + 200 + Math.round(rand() * 4000),
			);
			keep.add(i);
		}

		if (from > 0) {
			daily[from - 1] = Math.min(daily[from - 1], miss());
		}

		if (to < 364) {
			daily[to + 1] = Math.min(daily[to + 1], miss());
		}
	}

	const cap = streak >= 2 ? streak - 1 : 1;

	for (let i = 0, run = 0; i < 365; i++) {
		if (keep.has(i)) {
			run = 0;
			continue;
		}

		run = daily[i] >= GOAL ? run + 1 : 0;

		if (run > cap) {
			daily[i] = miss();
			run = 0;
		}
	}

	const s = d.steps;

	s.daily = daily;
	s.total = sum(daily);
	s.dailyAvg = Math.round(s.total / 365);
	s.topPercent = topPercent(s.dailyAvg);
	s.activeDays = daily.filter((v) => v >= 5000).length;
	s.distanceKm = Math.round(s.total * 0.00075);
	s.distanceLike = landmark(s.distanceKm);
	s.first = { date: label(d, 0), value: daily[0] };

	const best = daily.indexOf(Math.max(...daily));

	s.best = { date: label(d, best), value: daily[best] };
	s.monthly = d.monthStart.map((st, m) =>
		Math.round(sum(daily.slice(st, st + d.daysInMonth[m])) / 1000),
	);
	s.monthlyAvg = Math.round(sum(s.monthly) / 12);

	const hi = s.monthly.indexOf(Math.max(...s.monthly));
	const lo = s.monthly.indexOf(Math.min(...s.monthly));

	s.peak = {
		month: d.months[hi],
		index: hi,
		value: s.monthly[hi],
		vsAverage: Math.round((s.monthly[hi] / s.monthlyAvg - 1) * 100),
	};
	s.quietest = { month: d.months[lo], index: lo, value: s.monthly[lo] };

	const [first, second] = runs(daily);

	d.streak = {
		days: first ? first.days : 0,
		from: first ? label(d, first.from) : "",
		to: first ? label(d, first.to) : "",
		fromIndex: first ? first.from : 0,
		toIndex: first ? first.to : 0,
		goal: GOAL,
		nextBest: second
			? {
					days: second.days,
					from: label(d, second.from),
					to: label(d, second.to),
				}
			: { days: 0, from: "", to: "" },
		goalDays: daily.filter((v) => v >= GOAL).length,
	};
}

type SleepSpec = { avg: number; seed: number; bed: string; type: string };

function sleep(d: Year, { avg, seed, bed, type }: SleepSpec) {
	const rand = seeded(seed);
	const nightly = Array.from({ length: 365 }, (_, i) =>
		round1(
			Math.max(
				avg - 2.2,
				Math.min(
					avg + 1.9,
					avg + 0.45 * Math.sin(i / 58) + (rand() - 0.5) * 1.8,
				),
			),
		),
	);
	const total = sum(nightly);
	const long = nightly.indexOf(Math.max(...nightly));
	const short = nightly.indexOf(Math.min(...nightly));

	d.sleep = {
		hours: Math.round(total),
		fullDays: Math.floor(total / 24),
		avgNight: hm(total / 365),
		avgNightHours: round1(total / 365),
		longest: { date: label(d, long), value: hm(nightly[long]) },
		shortest: {
			date: label(d, short),
			value: hm(nightly[short]),
			hours: nightly[short],
		},
		bedtime: bed,
		wake: clock(bed, (total / 365) * 60),
		type,
		nightly,
	};
}

type HeartSpec = {
	start: number;
	end: number;
	peak: { value: number; date: string; during: string };
	lowest: number;
};

function heart(d: Year, { start, end, peak, lowest }: HeartSpec) {
	Object.assign(d.heart, {
		restingStart: start,
		restingEnd: end,
		restingMonthly: Array.from({ length: 12 }, (_, m) =>
			Math.round(start + ((end - start) * m) / 11),
		),
		peak,
		lowest: { value: lowest, during: "sleep" },
	});
}

function water(d: Year, { avg, best }: { avg: number; best: string }) {
	const litres = Math.round(avg * 365);

	d.water = {
		litres,
		dailyAvg: avg,
		best: { date: best, value: round1(avg * 1.55) },
		glasses: litres * 4,
		glassesPerDay: Math.round(avg * 4),
		bathtubs: round1(litres / 200),
	};
}

function workouts(
	d: Year,
	top: Workout[],
	longest: Year["workouts"]["longest"],
) {
	const minutes = sum(top.map((t) => t.minutes));
	const sessions = sum(top.map((t) => t.sessions));

	d.workouts = {
		minutes,
		sessions,
		avgMinutes: Math.round(minutes / sessions),
		longest,
		top,
	};
}

type EnergySpec = {
	total: number;
	active: number;
	best: Year["energy"]["best"];
};

function energy(d: Year, { total, active, best }: EnergySpec) {
	const activeKcal = Math.round(active * 365);
	const all = sum(d.steps.monthly);
	const monthly = d.steps.monthly.map((v) =>
		round1((activeKcal * (v / all)) / 1000),
	);

	monthly[11] = round1(activeKcal / 1000 - sum(monthly.slice(0, 11)));
	d.energy = {
		totalKcal: Math.round((total * 365) / 10) * 10,
		activeKcal,
		activeDailyAvg: active,
		activeMonthly: monthly,
		best,
		pizzas: Math.round(activeKcal / 2270),
		marathons: Math.round(activeKcal / 2600),
	};
}

export const none = {
	sleep(d: Year) {
		d.sleep = {
			hours: 0,
			fullDays: 0,
			avgNight: "",
			avgNightHours: 0,
			longest: { date: "", value: "" },
			shortest: { date: "", value: "", hours: 0 },
			bedtime: "",
			wake: "",
			type: "",
			nightly: Array(365).fill(0),
		};
	},
	heart(d: Year) {
		Object.assign(d.heart, {
			restingStart: 0,
			restingEnd: 0,
			restingMonthly: Array(12).fill(0),
			peak: { value: 0, date: "", during: "" },
			lowest: { value: 0, during: "" },
		});
	},
	water(d: Year) {
		d.water = {
			litres: 0,
			dailyAvg: 0,
			best: { date: "", value: 0 },
			glasses: 0,
			glassesPerDay: 0,
			bathtubs: 0,
		};
	},
	workouts(d: Year) {
		d.workouts = {
			minutes: 0,
			sessions: 0,
			avgMinutes: 0,
			longest: { value: "", date: "", kind: "" },
			top: [],
		};
	},
	energy(d: Year) {
		d.energy = {
			totalKcal: 0,
			activeKcal: 0,
			activeDailyAvg: 0,
			activeMonthly: Array(12).fill(0),
			best: { date: "", kcal: 0 },
			pizzas: 0,
			marathons: 0,
		};
	},
};

function judge(d: Year) {
	d.verdict.type = verdictFor(d).type;
}

export const summaryCases: Case[] = [
	{
		key: "low",
		label: "low",
		note: "A quiet year: about 3,000 steps a day, one logged walk, short nights, and goal days that never came two in a row.",
		apply(d) {
			steps(d, {
				avg: 3000,
				seed: 31,
				streak: 1,
				big: [
					[dayOf(d, 3, 18), 9420],
					[dayOf(d, 5, 7), 11380],
					[dayOf(d, 6, 26), 8640],
					[dayOf(d, 7, 15), 12950],
					[dayOf(d, 8, 2), 8210],
					[dayOf(d, 11, 24), 10470],
				],
			});
			sleep(d, { avg: 6.1, seed: 32, bed: "00:20", type: "Night Owl" });
			heart(d, {
				start: 78,
				end: 76,
				peak: {
					value: 151,
					date: label(d, dayOf(d, 7, 15)),
					during: "a long walk",
				},
				lowest: 61,
			});
			water(d, { avg: 0.7, best: "15 Aug" });
			workouts(
				d,
				[{ name: "Walking", minutes: 52, sessions: 1, km: 4 }],
				{
					value: "52m",
					date: "15 Aug",
					kind: "walk",
				},
			);
			energy(d, {
				total: 2010,
				active: 140,
				best: { date: "15 Aug", kcal: 520, why: "a 52-minute walk" },
			});
			judge(d);
		},
	},
	{
		key: "high",
		label: "high",
		note: "Every number at its widest: 28,000 steps a day, a thousand-plus workouts, 1.2 million calories, a 247-day streak.",
		apply(d) {
			steps(d, {
				avg: 28000,
				seed: 41,
				streak: 247,
				from: dayOf(d, 2, 1),
			});
			sleep(d, { avg: 8.6, seed: 42, bed: "21:50", type: "Early Bird" });
			heart(d, {
				start: 47,
				end: 41,
				peak: { value: 191, date: "14 Jun", during: "a race" },
				lowest: 34,
			});
			water(d, { avg: 4.8, best: "21 Jul" });
			workouts(
				d,
				[
					{
						name: "Cycling",
						minutes: 31000,
						sessions: 620,
						km: 12400,
					},
					{
						name: "Running",
						minutes: 11700,
						sessions: 260,
						km: 2600,
					},
					{ name: "Strength", minutes: 6640, sessions: 132 },
					{ name: "Swimming", minutes: 1530, sessions: 34, km: 92 },
				],
				{ value: "6h 12m", date: "14 Jun", kind: "ride" },
			);
			energy(d, {
				total: 3400,
				active: 1300,
				best: { date: "14 Jun", kcal: 4380, why: "a 6h 12m ride" },
			});
			judge(d);
		},
	},
	{
		key: "strength",
		label: "lifter",
		note: "Lifts on weekends, so the top workout has no distance to show.",
		apply(d) {
			steps(d, { avg: 6400, seed: 51, streak: 9, from: dayOf(d, 4, 10) });
			sleep(d, { avg: 7.1, seed: 52, bed: "23:40", type: "Night Owl" });
			heart(d, {
				start: 66,
				end: 63,
				peak: { value: 172, date: "8 Mar", during: "a workout" },
				lowest: 49,
			});
			water(d, { avg: 2.1, best: "6 Jul" });
			workouts(
				d,
				[
					{ name: "Strength", minutes: 5280, sessions: 88 },
					{ name: "Running", minutes: 380, sessions: 10, km: 51 },
					{ name: "Yoga", minutes: 270, sessions: 6 },
				],
				{ value: "1h 52m", date: "8 Mar", kind: "workout" },
			);
			energy(d, {
				total: 2600,
				active: 380,
				best: { date: "8 Mar", kcal: 910, why: "a 1h 52m workout" },
			});
			judge(d);
		},
	},
	{
		key: "nowater",
		label: "no water",
		note: "Everything but water: never logged a drink, so six callouts remain and the body stays dry.",
		apply(d) {
			steps(d, { avg: 7300, seed: 61, streak: 16, from: dayOf(d, 6, 4) });
			sleep(d, { avg: 6.8, seed: 62, bed: "22:55", type: "Early Bird" });
			heart(d, {
				start: 68,
				end: 66,
				peak: { value: 176, date: "19 Jul", during: "a ride" },
				lowest: 50,
			});
			none.water(d);
			workouts(
				d,
				[
					{ name: "Cycling", minutes: 4100, sessions: 96, km: 1640 },
					{ name: "Walking", minutes: 2300, sessions: 60, km: 190 },
				],
				{ value: "2h 40m", date: "19 Jul", kind: "ride" },
			);
			energy(d, {
				total: 2300,
				active: 420,
				best: { date: "19 Jul", kcal: 1520, why: "a 2h 40m ride" },
			});
			judge(d);
		},
	},
	{
		key: "daywatch",
		label: "no sleep or workouts",
		note: "Wears a watch by day and charges it overnight, logs water but never a workout: five callouts remain.",
		apply(d) {
			steps(d, {
				avg: 8200,
				seed: 81,
				streak: 12,
				from: dayOf(d, 4, 20),
			});
			none.sleep(d);
			heart(d, {
				start: 71,
				end: 68,
				peak: { value: 158, date: "2 Jun", during: "a brisk walk" },
				lowest: 54,
			});
			water(d, { avg: 1.9, best: "18 Jul" });
			none.workouts(d);
			energy(d, {
				total: 2350,
				active: 390,
				best: { date: "2 Jun", kcal: 980, why: "a long day on foot" },
			});
			judge(d);
		},
	},
	{
		key: "steps",
		label: "steps only",
		note: "A phone and no watch, and nothing logged by hand: only steps, so just the legs are labelled.",
		apply(d) {
			steps(d, { avg: 5400, seed: 71, streak: 6, from: dayOf(d, 8, 12) });
			none.sleep(d);
			none.heart(d);
			none.water(d);
			none.workouts(d);
			none.energy(d);
			judge(d);
		},
	},
];
