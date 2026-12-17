const { emptyRaw } = await import("../../src/data/raw.ts");
const { seeded } = await import("../../src/story/random.ts");

const DAY = 86_400_000;
const HOUR = 3_600_000;
const OFFSET = HOUR;

const KINDS = [
	[56, 0.42, 38, 9.5],
	[8, 0.2, 70, 24],
	[70, 0.16, 45, 0],
	[83, 0.12, 40, 0],
	[74, 0.06, 35, 2.2],
	[76, 0.04, 80, 0],
];

function pickKind(r) {
	let acc = 0;

	for (const kind of KINDS) {
		acc += kind[1];

		if (r < acc) {
			return kind;
		}
	}

	return KINDS[0];
}

function full(year, seed = 7) {
	const raw = emptyRaw(year);
	const rand = seeded(seed);
	const days = raw.steps.length;
	const origin = Date.UTC(year, 0, 1) - OFFSET;
	const zeros = () => Array(days).fill(0);

	raw.heartDaily = {
		avg: zeros(),
		min: zeros(),
		max: zeros(),
		count: zeros(),
		peakAt: null,
		lowAt: null,
	};

	for (let i = 0; i < days; i++) {
		const season = 1 + 0.25 * Math.sin(((i - 80) / days) * 2 * Math.PI);
		const steps = Math.round(8500 * season * (0.45 + rand() * 1.1));

		raw.steps[i] = steps;
		raw.metres[i] = steps * 0.78;
		raw.kcal[i] = 1680 + steps * 0.045 + rand() * 120;
		raw.litres[i] = rand() < 0.85 ? 2 + rand() * 2.6 : 0;
		raw.heartDaily.avg[i] = 66 + rand() * 10;
		raw.heartDaily.min[i] = 46 + rand() * 9;
		raw.heartDaily.max[i] = 120 + rand() * 50;
		raw.heartDaily.count[i] = 900 + Math.round(rand() * 400);

		const hours = 5.4 + rand() * 3.6;
		const wake = origin + i * DAY + (7 + rand() * 1.6) * HOUR;

		raw.sleep.push({
			start: wake - hours * HOUR,
			end: wake,
			offset: OFFSET,
			awake: Math.round(rand() * 25),
		});

		if (rand() < 0.85) {
			const [type, , minutes, km] = pickKind(rand());
			const length = minutes * (0.6 + rand() * 0.9);
			const start = origin + i * DAY + (17 + rand() * 2) * HOUR;

			raw.exercise.push({
				start,
				end: start + length * 60_000,
				offset: OFFSET,
				type,
				km: (km * length) / minutes,
				kcal: length * (8 + rand() * 4),
			});
			raw.kcal[i] += length * 9;
		}
	}

	const peak = raw.heartDaily.max.indexOf(Math.max(...raw.heartDaily.max));
	const run = raw.exercise.find(
		(e) =>
			Math.floor((e.start + e.offset - origin - OFFSET) / DAY) === peak,
	);

	raw.heartDaily.max[peak] = 186;
	raw.heartDaily.peakAt = run ? run.start + 10 * 60_000 : null;

	const low = raw.heartDaily.min.indexOf(Math.min(...raw.heartDaily.min));

	raw.heartDaily.min[low] = 41;
	raw.heartDaily.lowAt =
		raw.sleep[Math.min(low, raw.sleep.length - 1)].start + 3 * HOUR;
	raw.resting = raw.resting.map((_, m) => 61 - m * 0.3);

	return raw;
}

function keepDays(raw, from, to) {
	const origin = Date.UTC(raw.year, 0, 1);
	const inside = (at, offset) => {
		const day = Math.floor((at + offset - origin) / DAY);

		return day >= from && day <= to;
	};

	for (const key of ["steps", "metres", "kcal", "litres"]) {
		raw[key] = raw[key].map((v, i) => (i >= from && i <= to ? v : 0));
	}

	for (const key of ["avg", "min", "max", "count"]) {
		raw.heartDaily[key] = raw.heartDaily[key].map((v, i) =>
			i >= from && i <= to ? v : 0,
		);
	}

	raw.sleep = raw.sleep.filter((s) => inside(s.end, s.offset));
	raw.exercise = raw.exercise.filter((s) => inside(s.start, s.offset));

	return raw;
}

function only(raw, keys) {
	const blank = emptyRaw(raw.year);

	if (!keys.includes("heart")) {
		delete raw.heartDaily;
	}

	for (const key of Object.keys(blank)) {
		if (!keys.includes(key) && key !== "year") {
			raw[key] = blank[key];
		}
	}

	return raw;
}

function months(raw) {
	const origin = Date.UTC(raw.year, 0, 1);

	raw.kcalMonths = raw.kcalMonths.map(() => 0);
	raw.kcal.forEach((v, i) => {
		raw.kcalMonths[new Date(origin + i * DAY).getUTCMonth()] += v;
	});

	return raw;
}

function edgeMonthsOnly(raw) {
	const origin = Date.UTC(raw.year, 0, 1);
	const monthOf = (i) => new Date(origin + i * DAY).getUTCMonth();
	const days = raw.kcalMonths.map(
		(_, m) => raw.kcal.filter((v, i) => v > 0 && monthOf(i) === m).length,
	);
	const perDay = raw.kcalMonths.map((v, m) => (days[m] ? v / days[m] : 0));
	const logged = perDay
		.map((_, m) => m)
		.filter((m) => perDay[m] > 0)
		.sort((a, b) => perDay[a] - perDay[b]);
	const keep = new Set([logged[0], logged[logged.length - 1]]);

	raw.kcal = raw.kcal.map((v, i) => (keep.has(monthOf(i)) ? v : 0));

	for (const session of raw.exercise) {
		const day = Math.floor((session.start + session.offset - origin) / DAY);

		if (!keep.has(monthOf(day))) {
			session.kcal = 0;
		}
	}

	return raw;
}

function summarise(raw) {
	const daily = raw.heartDaily;

	delete raw.heartDaily;

	if (!daily) {
		return raw;
	}

	const seen = daily.count.map((_, i) => i).filter((i) => daily.count[i] > 0);

	if (!seen.length) {
		return raw;
	}

	const weight = seen.reduce((a, i) => a + daily.count[i], 0);
	const peakDay = seen.reduce((a, i) =>
		daily.max[i] > daily.max[a] ? i : a,
	);
	const lowDay = seen.reduce((a, i) => (daily.min[i] < daily.min[a] ? i : a));

	raw.heart = {
		average:
			seen.reduce((a, i) => a + daily.avg[i] * daily.count[i], 0) /
			weight,
		max: daily.max[peakDay],
		min: daily.min[lowDay],
		peakDay,
		lowDay,
		peakAt: daily.peakAt,
		lowAt: daily.lowAt,
		days: { first: seen[0], last: seen[seen.length - 1] },
		hours: seen.length * 24,
		seen: seen.length,
	};

	return raw;
}

export function rawFixtures(year = 2026) {
	return rawSets(year).map(([name, raw]) => [
		name,
		summarise(raw.kcalMonths.some((v) => v > 0) ? raw : months(raw)),
	]);
}

function rawSets(year) {
	return [
		["full", full(year)],
		["phone", edgeMonthsOnly(months(keepDays(full(year, 17), 0, 349)))],
		["leap", full(2028, 3)],
		["to-date", keepDays(full(year, 11), 0, 349)],
		["late-start", keepDays(full(year, 12), 140, 349)],
		["fortnight", keepDays(full(year, 13), 300, 314)],
		["steps-only", only(full(year, 14), ["steps"])],
		["no-resting", only(full(year, 15), ["steps", "metres", "heart"])],
		[
			"sleep-water",
			only(full(year, 16), ["sleep", "litres", "kcal", "exercise"]),
		],
		["nothing", emptyRaw(year)],
	];
}
