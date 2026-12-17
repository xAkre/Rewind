import type { ExerciseRecord, Raw } from "./raw";

function same(a: ExerciseRecord, b: ExerciseRecord) {
	const overlap = Math.min(a.end, b.end) - Math.max(a.start, b.start);

	return overlap >= 0.5 * Math.max(a.end - a.start, b.end - b.start);
}

function larger(a: number[], b: number[]) {
	return a.map((value, i) => Math.max(value, b[i] ?? 0));
}

function heartOf(base: Raw["heart"], extra: Raw["heart"]): Raw["heart"] {
	if (!(extra.average > 0)) {
		return base;
	}

	if (!(base.average > 0)) {
		return extra;
	}

	const peak = extra.max > base.max ? extra : base;
	const low =
		extra.min > 0 && !(base.min > 0 && base.min <= extra.min)
			? extra
			: base;

	return {
		average: extra.average,
		max: peak.max,
		peakDay: peak.peakDay,
		peakAt: peak.peakAt,
		min: low.min,
		lowDay: low.lowDay,
		lowAt: low.lowAt,
	};
}

function exerciseOf(base: ExerciseRecord[], extra: ExerciseRecord[]) {
	const merged = base.map((record) => {
		const twin = extra.find((other) => same(record, other));

		return twin
			? {
					...record,
					km: Math.max(record.km, twin.km),
					kcal: Math.max(record.kcal, twin.kcal),
				}
			: record;
	});

	for (const record of extra) {
		if (!base.some((other) => same(record, other))) {
			merged.push(record);
		}
	}

	return merged;
}

export function mergeRaw(base: Raw, extra: Raw | null): Raw {
	if (!extra || extra.year !== base.year) {
		return base;
	}

	return {
		year: base.year,
		steps: larger(base.steps, extra.steps),
		metres: larger(base.metres, extra.metres),
		kcal: larger(base.kcal, extra.kcal),
		kcalMonths: larger(base.kcalMonths, extra.kcalMonths),
		litres: larger(base.litres, extra.litres),
		heart: heartOf(base.heart, extra.heart),
		resting: base.resting.map((value, m) => value || extra.resting[m] || 0),
		sleep: [...base.sleep, ...extra.sleep],
		exercise: exerciseOf(base.exercise, extra.exercise),
	};
}
