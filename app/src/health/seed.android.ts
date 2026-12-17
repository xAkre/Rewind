import {
	deleteRecordsByTimeRange,
	ExerciseType,
	type HealthConnectRecord,
	initialize,
	insertRecords,
	type RecordType,
	requestPermission,
	SleepStageType,
} from "react-native-health-connect";
import {
	caseDay,
	type Hours,
	SLEEP_MONTH,
	sleepCases,
	WORKOUT_MONTH,
	workoutCases,
} from "./cases";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const BATCH = 1000;
const HEART_BATCH = 100;

type Kind = {
	type: number;
	bpm: number;
	kcal: number;
	steps: number;
	minutes: [number, number];
	hour: number;
};

const KINDS: Record<string, Kind> = {
	run: {
		type: ExerciseType.RUNNING,
		bpm: 156,
		kcal: 11,
		steps: 165,
		minutes: [25, 65],
		hour: 7,
	},
	ride: {
		type: ExerciseType.BIKING,
		bpm: 136,
		kcal: 9,
		steps: 0,
		minutes: [45, 150],
		hour: 9,
	},
	strength: {
		type: ExerciseType.STRENGTH_TRAINING,
		bpm: 118,
		kcal: 6,
		steps: 8,
		minutes: [35, 70],
		hour: 18,
	},
	walk: {
		type: ExerciseType.WALKING,
		bpm: 100,
		kcal: 4.5,
		steps: 110,
		minutes: [30, 95],
		hour: 16,
	},
	swim: {
		type: ExerciseType.SWIMMING_POOL,
		bpm: 130,
		kcal: 9,
		steps: 0,
		minutes: [30, 55],
		hour: 19,
	},
};

const WEEK = [
	["walk"],
	["run"],
	["strength"],
	["swim"],
	["run"],
	["strength"],
	["ride", "walk"],
];

const TYPES: RecordType[] = [
	"Steps",
	"Distance",
	"ActiveCaloriesBurned",
	"TotalCaloriesBurned",
	"SleepSession",
	"ExerciseSession",
	"Hydration",
	"RestingHeartRate",
	"HeartRate",
];

const RESTING_HOUR = 1650 / 24;

const ACTIVE_HOURS = [
	0, 0, 0, 0, 0, 0, 0, 0.6, 1.4, 0.8, 0.6, 0.7, 1.3, 1, 0.6, 0.7, 0.9, 1.4,
	1.1, 0.8, 0.6, 0.4, 0.2, 0,
];

function random(seed: number) {
	let a = seed;

	return () => {
		a = (a + 0x6d2b79f5) | 0;

		let t = Math.imul(a ^ (a >>> 15), 1 | a);

		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;

		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function iso(at: number) {
	return new Date(at).toISOString();
}

type Workout = { kind: Kind; start: number; end: number };

type Day = {
	start: number;
	sleepStart: number;
	sleepEnd: number;
	workouts: Workout[];
	records: HealthConnectRecord[];
};

function planDay(year: number, d: number, rand: () => number): Day {
	const start = new Date(year, 0, 1 + d).getTime();
	const weekday = new Date(start).getDay();
	const late = weekday === 5 || weekday === 6;
	const sleepStart =
		start - HOUR * (late ? 0.3 : 1) + (rand() - 0.5) * 80 * MINUTE;
	const sleepEnd =
		sleepStart +
		HOUR * (7.2 + (late ? 0.8 : 0)) +
		(rand() - 0.5) * 100 * MINUTE;
	const season = Math.sin(((d - 80) / 365) * 2 * Math.PI);
	const workouts = WEEK[weekday]
		.filter(() => rand() < 0.72 + 0.12 * season)
		.map((name) => {
			const kind = KINDS[name];
			const [low, high] = kind.minutes;
			const minutes = low + rand() * (high - low);
			const begin = start + (kind.hour + rand() * 1.5) * HOUR;

			return { kind, start: begin, end: begin + minutes * MINUTE };
		});

	return { start, sleepStart, sleepEnd, workouts, records: [] };
}

function during(day: Day, at: number) {
	return day.workouts.find((w) => at >= w.start && at < w.end);
}

function addMovement(day: Day, d: number, rand: () => number) {
	const season = Math.sin(((d - 80) / 365) * 2 * Math.PI);
	const lazy = rand() < 0.08;
	const target = lazy
		? 1500 + rand() * 2500
		: 6200 + 1800 * season + (rand() - 0.3) * 4200;
	const weight = ACTIVE_HOURS.reduce((a, b) => a + b, 0);

	for (let h = 0; h < 24; h++) {
		const from = day.start + h * HOUR;
		const to = from + HOUR;
		let steps = (target * ACTIVE_HOURS[h] * (0.6 + 0.8 * rand())) / weight;
		let kcal = steps * 0.045;

		for (const w of day.workouts) {
			const overlap = Math.max(
				0,
				Math.min(to, w.end) - Math.max(from, w.start),
			);

			steps += (overlap / MINUTE) * w.kind.steps;
			kcal += (overlap / MINUTE) * w.kind.kcal;
		}

		steps = Math.round(steps);

		if (steps > 0) {
			day.records.push(
				{
					recordType: "Steps",
					startTime: iso(from),
					endTime: iso(to),
					count: steps,
				},
				{
					recordType: "Distance",
					startTime: iso(from),
					endTime: iso(to),
					distance: { value: steps * 0.76, unit: "meters" },
				},
			);
		}

		if (kcal >= 1) {
			day.records.push({
				recordType: "ActiveCaloriesBurned",
				startTime: iso(from),
				endTime: iso(to),
				energy: { value: Math.round(kcal), unit: "kilocalories" },
			});
		}

		day.records.push({
			recordType: "TotalCaloriesBurned",
			startTime: iso(from),
			endTime: iso(to),
			energy: {
				value: Math.round(RESTING_HOUR + kcal),
				unit: "kilocalories",
			},
		});
	}

	for (const w of day.workouts) {
		day.records.push({
			recordType: "ExerciseSession",
			startTime: iso(w.start),
			endTime: iso(w.end),
			exerciseType: w.kind.type,
		});
	}
}

function addSleep(day: Day, rand: () => number) {
	const stages: { startTime: string; endTime: string; stage: number }[] = [];
	let at = day.sleepStart;
	let cycle = 0;

	while (at < day.sleepEnd) {
		const parts: [number, number][] = [
			[SleepStageType.LIGHT, 20 + rand() * 20],
			[
				SleepStageType.DEEP,
				cycle < 2 ? 25 + rand() * 20 : 5 + rand() * 10,
			],
			[SleepStageType.LIGHT, 10 + rand() * 15],
			[SleepStageType.REM, 10 + cycle * 6 + rand() * 10],
		];

		if (rand() < 0.35) {
			parts.push([SleepStageType.AWAKE, 2 + rand() * 8]);
		}

		for (const [stage, minutes] of parts) {
			const end = Math.min(day.sleepEnd, at + minutes * MINUTE);

			if (end > at) {
				stages.push({ startTime: iso(at), endTime: iso(end), stage });
			}

			at = end;
		}

		cycle++;
	}

	day.records.push({
		recordType: "SleepSession",
		startTime: iso(day.sleepStart),
		endTime: iso(day.sleepEnd),
		stages,
	});
}

function addWater(day: Day, rand: () => number) {
	if (rand() < 0.12) {
		return;
	}

	const glasses = 3 + Math.floor(rand() * 5);

	for (let g = 0; g < glasses; g++) {
		const at = day.start + (8 + g * 2 + rand()) * HOUR;

		day.records.push({
			recordType: "Hydration",
			startTime: iso(at),
			endTime: iso(at + MINUTE),
			volume: { value: 0.25 + rand() * 0.25, unit: "liters" },
		});
	}
}

function addHeart(day: Day, d: number, days: number, rand: () => number) {
	const resting = 61 - (4 * d) / days + (rand() - 0.5) * 2;

	day.records.push({
		recordType: "RestingHeartRate",
		time: iso(day.sleepEnd + 10 * MINUTE),
		beatsPerMinute: Math.round(resting),
	});

	let drift = 0;

	for (let h = 0; h < 24; h++) {
		const from = day.start + h * HOUR;
		const samples: { time: string; beatsPerMinute: number }[] = [];

		for (let m = 0; m < 60; m++) {
			const at = from + m * MINUTE;
			const workout = during(day, at);
			const asleep =
				(at >= day.sleepStart && at < day.sleepEnd) ||
				at >= day.start + DAY - HOUR;

			drift = drift * 0.9 + (rand() - 0.5) * 3;

			let bpm = asleep
				? resting - 8 + drift
				: resting + 8 + ACTIVE_HOURS[h] * 14 + drift * 2;

			if (workout) {
				const into =
					(at - workout.start) / (workout.end - workout.start);

				bpm =
					workout.kind.bpm * (0.82 + 0.18 * Math.min(1, into * 4)) +
					drift * 3 +
					(rand() < 0.002 ? 22 : 0);
			}

			samples.push({ time: iso(at), beatsPerMinute: Math.round(bpm) });
		}

		day.records.push({
			recordType: "HeartRate",
			startTime: iso(from),
			endTime: iso(from + HOUR),
			samples,
		});
	}
}

async function ready() {
	await initialize();
	await requestPermission(
		TYPES.map((recordType) => ({
			accessType: "write" as const,
			recordType,
		})),
	);
}

async function clear(year: number) {
	const range = {
		operator: "between" as const,
		startTime: iso(new Date(year, 0, 1).getTime() - 2 * DAY),
		endTime: iso(Date.now() + DAY),
	};

	for (const type of TYPES) {
		await deleteRecordsByTimeRange(type, range);
	}
}

function stagesOf(from: number, to: number, awake = 0) {
	if (!awake) {
		return [
			{
				startTime: iso(from),
				endTime: iso(to),
				stage: SleepStageType.LIGHT,
			},
		];
	}

	const mid = from + (to - from) / 2;

	return [
		{
			startTime: iso(from),
			endTime: iso(mid),
			stage: SleepStageType.LIGHT,
		},
		{
			startTime: iso(mid),
			endTime: iso(mid + awake * MINUTE),
			stage: SleepStageType.AWAKE,
		},
		{
			startTime: iso(mid + awake * MINUTE),
			endTime: iso(to),
			stage: SleepStageType.DEEP,
		},
	];
}

export async function seedCases(year: number) {
	await ready();
	await clear(year);

	const records: HealthConnectRecord[] = [];
	const span = (month: number, k: number, [a, b]: Hours) => {
		const midnight = new Date(year, month, caseDay(k)).getTime();

		return [midnight + a * HOUR, midnight + b * HOUR];
	};

	sleepCases.forEach((c, k) => {
		for (const sleep of c.sleeps) {
			const [from, to] = span(SLEEP_MONTH, k, sleep.at);

			records.push({
				recordType: "SleepSession",
				startTime: iso(from),
				endTime: iso(to),
				title: c.id,
				...(sleep.stages
					? { stages: stagesOf(from, to, sleep.awake) }
					: {}),
			});
		}
	});

	workoutCases.forEach((c, k) => {
		for (const workout of c.workouts) {
			const [from, to] = span(WORKOUT_MONTH, k, workout.at);

			records.push({
				recordType: "ExerciseSession",
				startTime: iso(from),
				endTime: iso(to),
				exerciseType: workout.type,
				title: c.id,
			});
		}

		for (const distance of c.distance ?? []) {
			const [from, to] = span(WORKOUT_MONTH, k, distance.at);

			records.push({
				recordType: "Distance",
				startTime: iso(from),
				endTime: iso(to),
				distance: { value: distance.km * 1000, unit: "meters" },
			});
		}
	});

	for (const type of TYPES) {
		const same = records.filter((r) => r.recordType === type);

		if (same.length) {
			await insertRecords(same);
		}
	}
}

export async function seedYear(
	year: number,
	progress: (day: number, days: number) => void,
	last = Number.POSITIVE_INFINITY,
) {
	await ready();

	const first = new Date(year, 0, 1).getTime();
	const now = Date.now();
	const days = Math.min(
		Math.floor((now - first) / DAY),
		Math.round((new Date(year + 1, 0, 1).getTime() - first) / DAY),
	);
	await clear(year);

	const rand = random(2026);
	const pending = new Map<RecordType, HealthConnectRecord[]>(
		TYPES.map((type) => [type, []]),
	);
	const flush = async (all: boolean) => {
		for (const [type, records] of pending) {
			const limit = type === "HeartRate" ? HEART_BATCH : BATCH;

			if (records.length && (all || records.length >= limit)) {
				await insertRecords(records);
				pending.set(type, []);
			}
		}
	};

	const from = Math.max(0, days - last);

	for (let d = from; d < days; d++) {
		const day = planDay(year, d, rand);

		addMovement(day, d, rand);
		addSleep(day, rand);
		addWater(day, rand);
		addHeart(day, d, days, rand);

		for (const record of day.records) {
			pending.get(record.recordType as RecordType)?.push(record);
		}

		await flush(false);
		progress(d + 1 - from, days - from);
	}

	await flush(true);
}
