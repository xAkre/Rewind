import {
	bestOf,
	HOUR,
	type Hour,
	NEAR,
	type Sample,
	timeAverage,
} from "@/data/heart";
import { emptyRaw, type Part, type Raw, type Report } from "@/data/raw";
import type { ChapterId } from "@/health/chapters";
import { parseTable, type Table } from "./csv";
import { exerciseType } from "./exercise";

export type Source = {
	table: (name: string) => Promise<string | null>;
	json: (folder: string, file: string) => Promise<unknown>;
};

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

export const chapterTables: Record<ChapterId, string> = {
	steps: tables.steps,
	sleep: tables.sleep,
	heart: tables.heart,
	water: tables.water,
	workouts: tables.exercise,
	energy: tables.calories,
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

function dayIn(raw: Raw, local: number) {
	const i = Math.floor((local - Date.UTC(raw.year, 0, 1)) / DAY);

	return i >= 0 && i < raw.steps.length ? i : -1;
}

async function tableOf(
	source: Source,
	name: string,
	keep?: (line: string) => boolean,
) {
	const text = await source.table(name);

	return text === null ? null : parseTable(text, keep);
}

function stepsOf(table: Table, raw: Raw) {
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
		const i = dayIn(raw, at);

		if (i < 0) {
			continue;
		}

		raw.steps[i] = value.steps;
		raw.metres[i] = value.metres;
	}
}

function caloriesOf(table: Table, raw: Raw) {
	const day = table.col("day_time");
	const parts = ["rest_calorie", "active_calorie", "tef_calorie"].map(
		table.col,
	);

	for (const row of table.rows) {
		const i = dayIn(raw, timeOf(row[day]));

		if (i < 0) {
			continue;
		}

		const total = parts.reduce((sum, c) => sum + num(row[c]), 0);

		raw.kcal[i] = Math.max(raw.kcal[i], total);
	}

	raw.kcal.forEach((kcal, i) => {
		raw.kcalMonths[new Date(Date.UTC(raw.year, 0, 1 + i)).getUTCMonth()] +=
			kcal;
	});
}

function exerciseOf(table: Table, raw: Raw) {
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

		if (dayIn(raw, from + shift) < 0) {
			continue;
		}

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

function sleepOf(table: Table, stages: Table | null, raw: Raw) {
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

		if (dayIn(raw, to + shift) < 0) {
			continue;
		}

		raw.sleep.push({
			start: from,
			end: to,
			offset: shift,
			awake: awake.get(row[id]) ?? 0,
			staged: awake.has(row[id]),
		});
	}
}

function waterOf(table: Table, raw: Raw) {
	const start = table.col("start_time");
	const offset = table.col("time_offset");
	const amount = table.col("amount");

	for (const row of table.rows) {
		const at = timeOf(row[start]);
		const ml = num(row[amount]);

		if (Number.isNaN(at) || !(ml > 0)) {
			continue;
		}

		const i = dayIn(raw, at + offsetOf(row[offset], at));

		if (i >= 0) {
			raw.litres[i] += ml / 1000;
		}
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

async function heartOf(
	source: Source,
	table: Table,
	raw: Raw,
	note: (label: string) => void,
) {
	const { buckets, near } = bucketsOf(pulsesOf(table));
	const hours = [...buckets.values()].filter(
		(bucket) => dayIn(raw, bucket.start + bucket.offset) >= 0,
	);

	if (!hours.length) {
		return;
	}

	const sampler = samplerOf(source, near);
	const dayOf = (time: number) =>
		dayIn(
			raw,
			time +
				(buckets.get(Math.floor(time / HOUR) * HOUR)?.offset ??
					-new Date(time).getTimezoneOffset() * 60_000),
		);
	const heart = raw.heart;
	const days = hours.map((bucket) =>
		dayIn(raw, bucket.start + bucket.offset),
	);

	heart.average = timeAverage(hours);
	heart.days = { first: Math.min(...days), last: Math.max(...days) };
	heart.hours = hours.length;
	heart.seen = new Set(days).size;
	note("peak");
	const peak = await bestOf(hours, true, sampler);
	note("low");
	const low = await bestOf(hours, false, sampler);

	if (peak) {
		heart.max = peak.bpm;
		heart.peakDay = dayOf(peak.time);
		heart.peakAt = peak.time;
	}

	if (low) {
		heart.min = low.bpm;
		heart.lowDay = dayOf(low.time);
		heart.lowAt = low.time;
	}
}

async function step(
	report: Report,
	parts: Part[],
	work: (note: (label: string) => void) => Promise<unknown>,
) {
	await work((label) => report.progress(parts[0], label)).catch(() => {});

	for (const part of parts) {
		report.done(part);
	}
}

export async function readExport(
	source: Source,
	year: number,
	report: Report,
): Promise<Raw> {
	const raw = emptyRaw(year);

	await step(report, ["steps", "distance"], async () => {
		const table = await tableOf(source, tables.steps);

		if (table) {
			stepsOf(table, raw);
		}
	});
	await step(report, ["workouts", "workoutKm", "workoutKcal"], async () => {
		const table = await tableOf(source, tables.exercise);

		if (table) {
			exerciseOf(table, raw);
		}
	});
	await step(report, ["sleep"], async (note) => {
		const table = await tableOf(source, tables.sleep);

		if (!table) {
			return;
		}

		note("stages");
		const stages = await tableOf(source, tables.stages, (line) =>
			line.includes(AWAKE),
		);

		sleepOf(table, stages, raw);
	});
	await step(report, ["water"], async () => {
		const table = await tableOf(source, tables.water);

		if (table) {
			waterOf(table, raw);
		}
	});
	await step(report, ["calories"], async () => {
		const table = await tableOf(source, tables.calories);

		if (table) {
			caloriesOf(table, raw);
		}
	});
	await step(report, ["heart", "resting"], async (note) => {
		const table = await tableOf(source, tables.heart);

		if (table) {
			note("hour by hour");
			await heartOf(source, table, raw, note);
		}
	});

	return raw;
}
