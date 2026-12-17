import {
	bestOf,
	HOUR,
	type Hour,
	NEAR,
	type Sample,
	timeAverage,
} from "@/data/heart";
import { emptyRaw, type Raw } from "@/data/raw";
import { parseTable, type Table } from "./csv";
import { exerciseType } from "./exercise";

export type Source = {
	table: (name: string) => Promise<string | null>;
	json: (folder: string, file: string) => Promise<unknown>;
};

type Note = (label: string) => void;

type Years = Map<number, Raw>;

type Pulse = {
	start: number;
	end: number;
	offset: number;
	bpm: number;
	max: number;
	min: number;
	file: string;
};

type Bucket = Hour & { offset: number; sum: number; count: number };

const DAY = 86_400_000;
const COMBINED = "-2";
const AWAKE = "40001";
const HEART = "com.samsung.shealth.tracker.heart_rate";

const tables = {
	steps: "com.samsung.shealth.step_daily_trend",
	calories: "com.samsung.shealth.calories_burned.details",
	exercise: "com.samsung.shealth.exercise",
	sleep: "com.samsung.shealth.sleep",
	stages: "com.samsung.health.sleep_stage",
	water: "com.samsung.health.water_intake",
	heart: HEART,
};

function num(text: string | undefined) {
	const value = Number(text);

	return Number.isFinite(value) ? value : 0;
}

function timeOf(text: string | undefined) {
	const m =
		/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?/.exec(
			text ?? "",
		);

	if (!m) {
		return Number.NaN;
	}

	return Date.UTC(
		Number(m[1]),
		Number(m[2]) - 1,
		Number(m[3]),
		Number(m[4]),
		Number(m[5]),
		Number(m[6]),
		Number((m[7] ?? "0").padEnd(3, "0")),
	);
}

function offsetOf(text: string | undefined, at: number) {
	const m = /([+-])(\d{2}):?(\d{2})/.exec(text ?? "");

	if (!m) {
		return -new Date(at).getTimezoneOffset() * 60_000;
	}

	const ms = (Number(m[2]) * 60 + Number(m[3])) * 60_000;

	return m[1] === "-" ? -ms : ms;
}

function place(years: Years, local: number) {
	const year = new Date(local).getUTCFullYear();
	let raw = years.get(year);

	if (!raw) {
		raw = emptyRaw(year);
		years.set(year, raw);
	}

	return { raw, i: Math.floor((local - Date.UTC(year, 0, 1)) / DAY) };
}

async function tableOf(
	source: Source,
	name: string,
	keep?: (line: string) => boolean,
) {
	const text = await source.table(name);

	return text === null ? null : parseTable(text, keep);
}

function stepsOf(table: Table, years: Years) {
	const day = table.col("day_time");
	const count = table.col("count");
	const distance = table.col("distance");
	const source = table.col("source_type");
	const best = new Map<
		number,
		{ combined: boolean; steps: number; metres: number }
	>();

	for (const row of table.rows) {
		const at = timeOf(row[day]);

		if (Number.isNaN(at)) {
			continue;
		}

		const combined = row[source] === COMBINED;
		const steps = num(row[count]);
		const known = best.get(at);

		if (
			!known ||
			(combined && !known.combined) ||
			(combined === known.combined && steps > known.steps)
		) {
			best.set(at, { combined, steps, metres: num(row[distance]) });
		}
	}

	for (const [at, value] of best) {
		const { raw, i } = place(years, at);

		raw.steps[i] = value.steps;
		raw.metres[i] = value.metres;
	}
}

function caloriesOf(table: Table, years: Years) {
	const day = table.col("day_time");
	const parts = ["rest_calorie", "active_calorie", "tef_calorie"].map(
		table.col,
	);

	for (const row of table.rows) {
		const at = timeOf(row[day]);

		if (Number.isNaN(at)) {
			continue;
		}

		const { raw, i } = place(years, at);
		const total = parts.reduce((sum, c) => sum + num(row[c]), 0);

		raw.kcal[i] = Math.max(raw.kcal[i], total);
	}

	for (const raw of years.values()) {
		raw.kcal.forEach((kcal, i) => {
			raw.kcalMonths[
				new Date(Date.UTC(raw.year, 0, 1 + i)).getUTCMonth()
			] += kcal;
		});
	}
}

function exerciseOf(table: Table, years: Years) {
	const start = table.col("start_time");
	const end = table.col("end_time");
	const duration = table.col("duration");
	const offset = table.col("time_offset");
	const type = table.col("exercise_type");
	const distance = table.col("distance");
	const calorie = table.col("calorie");

	for (const row of table.rows) {
		const from = timeOf(row[start]);
		const to = timeOf(row[end]) || from + num(row[duration]);

		if (!(to > from)) {
			continue;
		}

		const shift = offsetOf(row[offset], from);
		const { raw } = place(years, from + shift);

		raw.exercise.push({
			start: from,
			end: to,
			offset: shift,
			type: exerciseType(num(row[type])),
			km: num(row[distance]) / 1000,
			kcal: num(row[calorie]),
		});
	}
}

function awakeOf(table: Table | null) {
	const awake = new Map<string, number>();

	if (!table) {
		return awake;
	}

	const id = table.col("sleep_id");
	const stage = table.col("stage");
	const start = table.col("start_time");
	const end = table.col("end_time");

	for (const row of table.rows) {
		if (row[stage] !== AWAKE) {
			continue;
		}

		const minutes = (timeOf(row[end]) - timeOf(row[start])) / 60_000;

		if (minutes > 0) {
			awake.set(row[id], (awake.get(row[id]) ?? 0) + minutes);
		}
	}

	return awake;
}

function sleepOf(table: Table, stages: Table | null, years: Years) {
	const awake = awakeOf(stages);
	const start = table.col("start_time");
	const end = table.col("end_time");
	const offset = table.col("time_offset");
	const id = table.col("datauuid");

	for (const row of table.rows) {
		const from = timeOf(row[start]);
		const to = timeOf(row[end]);

		if (!(to > from)) {
			continue;
		}

		const shift = offsetOf(row[offset], to);
		const { raw } = place(years, to + shift);

		raw.sleep.push({
			start: from,
			end: to,
			offset: shift,
			awake: awake.get(row[id]) ?? 0,
		});
	}
}

function waterOf(table: Table, years: Years) {
	const start = table.col("start_time");
	const offset = table.col("time_offset");
	const amount = table.col("amount");

	for (const row of table.rows) {
		const at = timeOf(row[start]);
		const ml = num(row[amount]);

		if (Number.isNaN(at) || !(ml > 0)) {
			continue;
		}

		const { raw, i } = place(years, at + offsetOf(row[offset], at));

		raw.litres[i] += ml / 1000;
	}
}

function pulsesOf(table: Table) {
	const start = table.col("start_time");
	const end = table.col("end_time");
	const offset = table.col("time_offset");
	const rate = table.col("heart_rate");
	const max = table.col("max");
	const min = table.col("min");
	const file = table.col("binning_data");
	const pulses: Pulse[] = [];

	for (const row of table.rows) {
		const from = timeOf(row[start]);
		const bpm = num(row[rate]);

		if (Number.isNaN(from) || !(bpm > 0)) {
			continue;
		}

		pulses.push({
			start: from,
			end: Math.max(from, timeOf(row[end]) || from),
			offset: offsetOf(row[offset], from),
			bpm,
			max: num(row[max]) || bpm,
			min: num(row[min]) || bpm,
			file: row[file] ?? "",
		});
	}

	return pulses;
}

function bucketsOf(pulses: Pulse[]) {
	const buckets = new Map<number, Bucket>();
	const near = new Map<number, Pulse[]>();

	for (const pulse of pulses) {
		const start = Math.floor(pulse.start / HOUR) * HOUR;
		const bucket = buckets.get(start) ?? {
			start,
			average: 0,
			max: 0,
			min: Number.POSITIVE_INFINITY,
			offset: pulse.offset,
			sum: 0,
			count: 0,
		};

		bucket.sum += pulse.bpm;
		bucket.count++;
		bucket.average = bucket.sum / bucket.count;
		bucket.max = Math.max(bucket.max, pulse.max);
		bucket.min = Math.min(bucket.min, pulse.min);
		buckets.set(start, bucket);

		const list = near.get(start);

		if (list) {
			list.push(pulse);
		} else {
			near.set(start, [pulse]);
		}
	}

	return { buckets, near };
}

function entries(value: unknown) {
	return Array.isArray(value)
		? (value as Record<string, unknown>[]).filter(
				(entry) => entry && typeof entry === "object",
			)
		: [];
}

function samplerOf(source: Source, near: Map<number, Pulse[]>) {
	const files = new Map<string, Promise<Record<string, unknown>[]>>();
	const read = (file: string) => {
		let known = files.get(file);

		if (!known) {
			known = source.json(HEART, file).then(entries, () => []);
			files.set(file, known);
		}

		return known;
	};

	return async (hour: Hour): Promise<Sample[]> => {
		const from = hour.start - NEAR;
		const to = hour.start + HOUR + NEAR;
		const samples: Sample[] = [];

		for (let h = hour.start - 2 * HOUR; h <= hour.start + HOUR; h += HOUR) {
			for (const pulse of near.get(h) ?? []) {
				if (pulse.end < from || pulse.start > to) {
					continue;
				}

				if (!pulse.file) {
					samples.push({ time: pulse.start, bpm: pulse.bpm });
					continue;
				}

				for (const entry of await read(pulse.file)) {
					const time = Number(entry.start_time);
					const bpm = Number(entry.heart_rate);

					if (Number.isFinite(time) && bpm > 0) {
						samples.push({ time, bpm });
					}
				}
			}
		}

		return samples;
	};
}

async function heartOf(source: Source, table: Table, years: Years, note: Note) {
	const { buckets, near } = bucketsOf(pulsesOf(table));
	const sampler = samplerOf(source, near);
	const byYear = new Map<number, Bucket[]>();

	for (const bucket of buckets.values()) {
		const year = new Date(bucket.start + bucket.offset).getUTCFullYear();
		const list = byYear.get(year);

		if (list) {
			list.push(bucket);
		} else {
			byYear.set(year, [bucket]);
		}
	}

	const shiftAt = (time: number) =>
		buckets.get(Math.floor(time / HOUR) * HOUR)?.offset ??
		-new Date(time).getTimezoneOffset() * 60_000;

	for (const [year, hours] of [...byYear].sort((a, b) => b[0] - a[0])) {
		note(`heart rate in ${year}`);
		const { raw } = place(years, Date.UTC(year, 0, 1));
		const heart = raw.heart;
		const peak = await bestOf(hours, true, sampler);
		const low = await bestOf(hours, false, sampler);

		heart.average = timeAverage(hours);

		if (peak) {
			heart.max = peak.bpm;
			heart.peakDay = place(years, peak.time + shiftAt(peak.time)).i;
			heart.peakAt = peak.time;
		}

		if (low) {
			heart.min = low.bpm;
			heart.lowDay = place(years, low.time + shiftAt(low.time)).i;
			heart.lowAt = low.time;
		}
	}
}

export async function readExport(source: Source, note: Note) {
	const years: Years = new Map();

	note("steps");
	const steps = await tableOf(source, tables.steps);

	if (steps) {
		stepsOf(steps, years);
	}

	note("workouts");
	const exercise = await tableOf(source, tables.exercise);

	if (exercise) {
		exerciseOf(exercise, years);
	}

	note("sleep");
	const sleep = await tableOf(source, tables.sleep);

	if (sleep) {
		const stages = await tableOf(source, tables.stages, (line) =>
			line.includes(AWAKE),
		);

		sleepOf(sleep, stages, years);
	}

	note("water");
	const water = await tableOf(source, tables.water);

	if (water) {
		waterOf(water, years);
	}

	note("calories");
	const calories = await tableOf(source, tables.calories);

	if (calories) {
		caloriesOf(calories, years);
	}

	note("heart rate");
	const heart = await tableOf(source, tables.heart);

	if (heart) {
		await heartOf(source, heart, years, note);
	}

	if (!steps && !exercise && !sleep && !heart && !calories && !water) {
		throw new Error("That folder isn’t a Samsung Health export.");
	}

	return [...years.values()].sort((a, b) => a.year - b.year);
}
