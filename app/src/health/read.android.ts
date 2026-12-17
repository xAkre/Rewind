import {
	type AggregateResultRecordType,
	aggregateGroupByDuration,
	aggregateGroupByPeriod,
	aggregateRecord,
	type RecordType,
	readRecords,
	SleepStageType,
} from "react-native-health-connect";
import { exerciseOf as kindOf } from "@/data/exercise";
import {
	bestOf,
	HOUR,
	type Hour,
	NEAR,
	type Sample,
	timeAverage,
} from "@/data/heart";
import {
	daysIn,
	type ExerciseRecord,
	emptyRaw,
	type Part,
	type Raw,
	type Report,
	type SleepRecord,
} from "@/data/raw";

const DAY = 86_400_000;
const PAGE = 5000;
const PAGE_LIMIT = 8;

const awakeStages = new Set<number>([
	SleepStageType.AWAKE,
	SleepStageType.OUT_OF_BED,
]);

type TimeRangeFilter = Parameters<typeof readRecords>[1]["timeRangeFilter"];

type Bucket = { startTime: string; result: Record<string, unknown> };

type Offset = { totalSeconds?: number } | null | undefined;

type Loose = {
	startTime: string;
	endTime: string;
	startZoneOffset?: Offset;
	endZoneOffset?: Offset;
	stages?: { startTime: string; endTime: string; stage: number }[];
	exerciseType?: number;
	samples?: { time: string; beatsPerMinute: number }[];
	metadata?: { id?: string; dataOrigin?: string };
	distance?: { inMeters?: number };
	energy?: { inKilocalories?: number };
};

type Workout = { record: ExerciseRecord; origin: string };

type Tally = { value: number; covered: number };

function between(start: number, end: number): TimeRangeFilter {
	return {
		operator: "between",
		startTime: new Date(start).toISOString(),
		endTime: new Date(end).toISOString(),
	};
}

function yearEnd(year: number) {
	return Math.min(Date.now(), new Date(year + 1, 0, 1).getTime());
}

function yearRange(year: number, lead = 0) {
	return between(new Date(year, 0, 1).getTime() - lead, yearEnd(year));
}

function num(value: unknown) {
	return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function unit(value: unknown, key: string) {
	return value && typeof value === "object"
		? num((value as Record<string, unknown>)[key])
		: 0;
}

function offsetOf(offset: Offset, at: number) {
	return offset?.totalSeconds !== undefined
		? offset.totalSeconds * 1000
		: -new Date(at).getTimezoneOffset() * 60_000;
}

function dayOf(year: number, local: string) {
	const [y, m, d] = local.slice(0, 10).split("-").map(Number);

	return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(year, 0, 1)) / DAY);
}

function localDay(year: number, at: number) {
	const date = new Date(at);

	return Math.round(
		(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) -
			Date.UTC(year, 0, 1)) /
			DAY,
	);
}

async function buckets(
	recordType: AggregateResultRecordType,
	timeRangeFilter: TimeRangeFilter,
	period: "DAYS" | "MONTHS",
) {
	try {
		const result = await aggregateGroupByPeriod({
			recordType,
			timeRangeFilter,
			timeRangeSlicer: { period, length: 1 },
		});

		return result as unknown as Bucket[];
	} catch {
		return [];
	}
}

async function perDay(
	year: number,
	recordType: AggregateResultRecordType,
	fill: (i: number, result: Record<string, unknown>) => void,
) {
	const days = daysIn(year);

	for (const bucket of await buckets(recordType, yearRange(year), "DAYS")) {
		const i = dayOf(year, bucket.startTime);

		if (i >= 0 && i < days) {
			fill(i, bucket.result);
		}
	}
}

async function perMonth(
	year: number,
	recordType: AggregateResultRecordType,
	fill: (m: number, result: Record<string, unknown>) => void,
) {
	for (const bucket of await buckets(recordType, yearRange(year), "MONTHS")) {
		const m = Number(bucket.startTime.slice(5, 7)) - 1;

		if (m >= 0 && m < 12) {
			fill(m, bucket.result);
		}
	}
}

async function eachPage(
	recordType: RecordType,
	timeRangeFilter: TimeRangeFilter,
	visit: (records: Loose[], more: boolean) => unknown,
) {
	let pageToken: string | undefined;

	try {
		do {
			const page = await readRecords(recordType, {
				timeRangeFilter,
				pageSize: PAGE,
				pageToken,
			});

			pageToken = page.pageToken || undefined;

			if (
				visit(page.records as unknown as Loose[], !!pageToken) === false
			) {
				return;
			}
		} while (pageToken);
	} catch {
		return;
	}
}

async function readAll(
	recordType: RecordType,
	timeRangeFilter: TimeRangeFilter,
) {
	const records: Loose[] = [];

	await eachPage(recordType, timeRangeFilter, (page) => {
		records.push(...page);
	});

	return records;
}

async function sleepOf(year: number): Promise<SleepRecord[]> {
	const records = await readAll("SleepSession", yearRange(year, DAY));

	return records.map((record) => {
		const start = Date.parse(record.startTime);
		const end = Date.parse(record.endTime);
		const awake = (record.stages ?? [])
			.filter((stage) => awakeStages.has(stage.stage))
			.reduce(
				(sum, stage) =>
					sum +
					(Date.parse(stage.endTime) - Date.parse(stage.startTime)) /
						60_000,
				0,
			);

		return {
			start,
			end,
			offset: offsetOf(record.endZoneOffset, end),
			awake,
			staged: (record.stages?.length ?? 0) > 0,
		};
	});
}

async function exerciseOf(year: number): Promise<Workout[]> {
	const records = await readAll("ExerciseSession", yearRange(year));

	return records.map((record) => {
		const start = Date.parse(record.startTime);

		return {
			record: {
				start,
				end: Date.parse(record.endTime),
				offset: offsetOf(record.startZoneOffset, start),
				type: record.exerciseType ?? 0,
				km: 0,
				kcal: 0,
			},
			origin: record.metadata?.dataOrigin ?? "",
		};
	});
}

async function logged(recordType: RecordType, year: number) {
	return readRecords(recordType, {
		timeRangeFilter: yearRange(year),
		pageSize: 1,
	}).then(
		(result) => result.records.length > 0,
		() => false,
	);
}

function dayStart(year: number, i: number) {
	return new Date(year, 0, 1 + i).getTime();
}

function daysSoFar(year: number) {
	return Math.min(daysIn(year), localDay(year, yearEnd(year) - 1) + 1);
}

type Note = (label: string) => void;

const months = [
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

function dayName(year: number, i: number) {
	const date = new Date(year, 0, 1 + i);

	return `${date.getDate()} ${months[date.getMonth()]}`;
}

async function hourly(start: number, end: number) {
	try {
		const result = await aggregateGroupByDuration({
			recordType: "HeartRate",
			timeRangeFilter: between(start, end),
			timeRangeSlicer: { duration: "HOURS", length: 1 },
		});

		return result as unknown as Bucket[];
	} catch {
		return [];
	}
}

async function samplesNear(start: number): Promise<Sample[]> {
	const records = await readAll(
		"HeartRate",
		between(start - NEAR, start + HOUR + NEAR),
	);

	return records.flatMap((record) =>
		(record.samples ?? []).map((sample) => ({
			time: Date.parse(sample.time),
			bpm: sample.beatsPerMinute,
		})),
	);
}

async function heartOf(year: number, heart: Raw["heart"], note: Note) {
	const end = yearEnd(year);
	const hours: Hour[] = [];

	for (let m = 0; m < 12; m++) {
		const start = new Date(year, m, 1).getTime();

		if (start >= end) {
			break;
		}

		note(months[m]);
		const stop = Math.min(end, new Date(year, m + 1, 1).getTime());

		for (const bucket of await hourly(start, stop)) {
			if (num(bucket.result.MEASUREMENTS_COUNT) > 0) {
				hours.push({
					start: Date.parse(bucket.startTime),
					average: num(bucket.result.BPM_AVG),
					max: num(bucket.result.BPM_MAX),
					min: num(bucket.result.BPM_MIN),
				});
			}
		}
	}

	if (!hours.length) {
		return;
	}

	heart.average = timeAverage(hours);
	const days = hours.map((hour) => localDay(year, hour.start));

	heart.days = { first: Math.min(...days), last: Math.max(...days) };
	heart.hours = hours.length;
	heart.seen = new Set(days).size;
	const near = (label: string) => (hour: Hour) => {
		note(`${label} ${dayName(year, localDay(year, hour.start))}`);

		return samplesNear(hour.start);
	};
	const peak = await bestOf(hours, true, near("peak"));
	const low = await bestOf(hours, false, near("low"));

	if (peak) {
		heart.max = peak.bpm;
		heart.peakDay = localDay(year, peak.time);
		heart.peakAt = peak.time;
	}

	if (low) {
		heart.min = low.bpm;
		heart.lowDay = localDay(year, low.time);
		heart.lowAt = low.time;
	}
}

function topDays(values: number[], count: number, lowest = false) {
	return values
		.map((_, i) => i)
		.filter((i) => values[i] > 0)
		.sort((a, b) =>
			lowest ? values[a] - values[b] : values[b] - values[a],
		)
		.slice(0, count);
}

async function calorieDay(year: number, first: boolean) {
	const result = await readRecords("TotalCaloriesBurned", {
		timeRangeFilter: yearRange(year),
		pageSize: 1,
		ascendingOrder: first,
	}).catch(() => null);
	const record = result?.records[0];

	if (!record) {
		return null;
	}

	return first
		? localDay(year, Date.parse(record.startTime))
		: localDay(year, Date.parse(record.endTime) - 1);
}

async function caloriesOf(
	year: number,
	raw: Raw,
	kcal: Promise<boolean>,
	note: Note,
) {
	if (!(await kcal)) {
		return;
	}

	const first = await calorieDay(year, true);
	const latest = await calorieDay(year, false);

	if (first === null || latest === null) {
		return;
	}

	const today =
		Date.now() < new Date(year + 1, 0, 1).getTime()
			? daysSoFar(year) - 1
			: -1;
	const last = latest === today && latest > first ? latest - 1 : latest;

	const from = dayStart(year, first);
	const to = Math.min(yearEnd(year), dayStart(year, last + 1));

	raw.kcalDays = { first, last };

	note("by month");

	for (let m = 0; m < 12; m++) {
		const start = Math.max(from, new Date(year, m, 1).getTime());
		const end = Math.min(to, new Date(year, m + 1, 1).getTime());

		if (start >= end) {
			continue;
		}

		try {
			const result = await aggregateRecord({
				recordType: "TotalCaloriesBurned",
				timeRangeFilter: between(start, end),
			});

			raw.kcalMonths[m] = unit(result.ENERGY_TOTAL, "inKilocalories");
		} catch {}
	}

	if (!raw.kcalMonths.some((v) => v > 0)) {
		return;
	}

	const days = daysSoFar(year);
	const moving = Array<number>(days).fill(0);

	for (const session of raw.exercise) {
		const i = localDay(year, session.start);

		if (i >= 0 && i < days) {
			moving[i] += session.end - session.start;
		}
	}

	const inside = (values: number[]) =>
		values.map((v, i) => (i >= first && i <= last ? v : 0));
	const whole = raw.steps.slice(0, days - 1);
	const picks = new Set([
		...topDays(inside(raw.steps), 3),
		...topDays(inside(moving), 3),
		...topDays(inside(whole), 3, true),
	]);

	if (!picks.size) {
		picks.add(Math.floor((first + last) / 2));
	}

	for (const i of [...picks].sort((a, b) => a - b)) {
		note(dayName(year, i));

		try {
			const result = await aggregateRecord({
				recordType: "TotalCaloriesBurned",
				timeRangeFilter: between(
					dayStart(year, i),
					dayStart(year, i + 1),
				),
			});

			raw.kcal[i] = unit(result.ENERGY_TOTAL, "inKilocalories");
		} catch {}
	}
}

function reach(record: ExerciseRecord) {
	return Math.max(HOUR, 1.5 * (record.end - record.start));
}

function dateOf(at: number) {
	const date = new Date(at);

	return `${date.getDate()} ${months[date.getMonth()]}`;
}

function byDay(list: Workout[]) {
	const out: { label: string; from: number; to: number }[] = [];

	for (const { record } of list) {
		const label = dateOf(record.start);
		const from = record.start - reach(record);
		const last = out[out.length - 1];

		if (last && last.label === label) {
			last.from = Math.min(last.from, from);
			last.to = Math.max(last.to, record.end);
			continue;
		}

		out.push({ label, from, to: record.end });
	}

	return out;
}

async function perWorkout(
	workouts: Workout[],
	recordType: RecordType,
	amount: (record: Loose) => number,
	store: (record: ExerciseRecord, value: number) => void,
	note: Note,
) {
	const list = [...workouts].sort((a, b) => a.record.start - b.record.start);

	if (!list.length) {
		return;
	}

	const tallies = list.map(() => new Map<string, Tally>());
	const longest = Math.max(
		...list.map(({ record }) => record.end - record.start),
	);
	const seen = new Set<string>();
	const firstAfter = (at: number) => {
		let lo = 0;
		let hi = list.length;

		while (lo < hi) {
			const mid = (lo + hi) >> 1;

			if (list[mid].record.start < at) {
				lo = mid + 1;
			} else {
				hi = mid;
			}
		}

		return lo;
	};
	const visit = (records: Loose[]) => {
		for (const item of records) {
			const id = item.metadata?.id;

			if (id) {
				if (seen.has(id)) {
					continue;
				}

				seen.add(id);
			}

			const a = Date.parse(item.startTime);
			const b = Date.parse(item.endTime);
			const value = amount(item);
			const origin = item.metadata?.dataOrigin ?? "";

			if (!(value > 0) || !(b > a)) {
				continue;
			}

			for (
				let i = firstAfter(a - longest);
				i < list.length && list[i].record.start < b;
				i++
			) {
				const { record } = list[i];
				const overlap =
					Math.min(b, record.end) - Math.max(a, record.start);

				if (overlap <= 0 || b - a > reach(record)) {
					continue;
				}

				const tally = tallies[i].get(origin) ?? {
					value: 0,
					covered: 0,
				};

				tally.value += (value * overlap) / (b - a);
				tally.covered += overlap;
				tallies[i].set(origin, tally);
			}
		}
	};
	const from = Math.min(
		...list.map(({ record }) => record.start - reach(record)),
	);
	const to = Math.max(...list.map(({ record }) => record.end));
	let reached = from;
	let dense = false;

	note(`${dateOf(from)}–${dateOf(to)}`);
	await eachPage(recordType, between(from, to), (records, more) => {
		visit(records);

		if (!more || !records.length) {
			return;
		}

		const next = Date.parse(records[records.length - 1].startTime);
		const pages = (to - from) / Math.max(1, next - reached);

		reached = next;

		if (pages > PAGE_LIMIT) {
			dense = true;

			return false;
		}

		note(`${dateOf(reached)}–${dateOf(to)}`);
	});

	if (dense) {
		const days = byDay(list.filter(({ record }) => record.end > reached));
		const read = async () => {
			for (let day = days.shift(); day; day = days.shift()) {
				note(day.label);
				await eachPage(recordType, between(day.from, day.to), visit);
			}
		};

		await Promise.all([read(), read()]);
	}

	list.forEach(({ record, origin }, i) => {
		const half = 0.5 * (record.end - record.start);
		const own = tallies[i].get(origin);
		const best =
			own && own.covered >= half
				? own
				: [...tallies[i].values()].sort(
						(x, y) => y.covered - x.covered || y.value - x.value,
					)[0];

		if (best && best.covered >= half) {
			store(record, best.value);
		}
	});
}

async function workoutKm(workouts: Workout[], note: Note) {
	await perWorkout(
		workouts.filter(({ record }) => kindOf(record.type).distance),
		"Distance",
		(item) => num(item.distance?.inMeters),
		(record, metres) => {
			record.km = metres / 1000;
		},
		note,
	);
}

async function workoutKcal(
	workouts: Workout[],
	kcal: Promise<boolean>,
	note: Note,
) {
	if (!(await kcal)) {
		return;
	}

	await perWorkout(
		workouts,
		"TotalCaloriesBurned",
		(item) => num(item.energy?.inKilocalories),
		(record, value) => {
			record.kcal = value;
		},
		note,
	);
}

export async function readYear(year: number, report: Report): Promise<Raw> {
	const raw = emptyRaw(year);
	const note = (part: Part) => (label: string) =>
		report.progress(part, label);
	const workouts = exerciseOf(year);
	const kcal = logged("TotalCaloriesBurned", year);
	const each = workouts.then((list) =>
		Promise.all([
			workoutKm(list, (label) =>
				report.progress("workoutKm", `distance ${label}`),
			).then(() => report.done("workoutKm")),
			workoutKcal(list, kcal, (label) =>
				report.progress("workoutKcal", `calories ${label}`),
			).then(() => report.done("workoutKcal")),
		]),
	);

	report.progress("resting", "resting by month");
	report.progress("calories", "waiting");
	await Promise.all([
		sleepOf(year).then((sleep) => {
			raw.sleep = sleep;
			report.done("sleep");
		}),
		workouts.then((list) => {
			raw.exercise = list.map(({ record }) => record);
			report.done("workouts");
		}),
		perDay(year, "Steps", (i, r) => {
			raw.steps[i] = num(r.COUNT_TOTAL);
		}).then(() => report.done("steps")),
		perDay(year, "Distance", (i, r) => {
			raw.metres[i] = unit(r.DISTANCE, "inMeters");
		}).then(() => report.done("distance")),
		perDay(year, "Hydration", (i, r) => {
			raw.litres[i] = unit(r.VOLUME_TOTAL, "inLiters");
		}).then(() => report.done("water")),
		perMonth(year, "RestingHeartRate", (m, r) => {
			raw.resting[m] = num(r.BPM_AVG);
		}).then(() => report.done("resting")),
	]);
	await Promise.all([
		heartOf(year, raw.heart, note("heart")).then(() =>
			report.done("heart"),
		),
		caloriesOf(year, raw, kcal, note("calories")).then(() =>
			report.done("calories"),
		),
		each,
	]);

	return raw;
}
