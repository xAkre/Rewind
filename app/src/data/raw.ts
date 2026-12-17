export type Span = {
	start: number;
	end: number;
	offset: number;
};

export type Days = { first: number; last: number };

export type SleepRecord = Span & {
	awake: number;
	staged: boolean;
};

export type ExerciseRecord = Span & {
	type: number;
	km: number;
	kcal: number;
};

export type Raw = {
	year: number;
	steps: number[];
	metres: number[];
	kcal: number[];
	kcalMonths: number[];
	kcalDays: Days | null;
	litres: number[];
	heart: {
		average: number;
		max: number;
		min: number;
		peakDay: number;
		lowDay: number;
		peakAt: number | null;
		lowAt: number | null;
		days: Days | null;
		hours: number;
		seen: number;
	};
	resting: number[];
	sleep: SleepRecord[];
	exercise: ExerciseRecord[];
};

export type Part =
	| "steps"
	| "distance"
	| "sleep"
	| "workouts"
	| "water"
	| "resting"
	| "heart"
	| "calories"
	| "workoutKm"
	| "workoutKcal";

export type Report = {
	done: (part: Part) => void;
	progress: (part: Part, label: string) => void;
};

export function daysIn(year: number) {
	return (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / 86_400_000;
}

export function emptyRaw(year: number): Raw {
	const days = daysIn(year);
	const zeros = () => Array<number>(days).fill(0);

	return {
		year,
		steps: zeros(),
		metres: zeros(),
		kcal: zeros(),
		kcalMonths: Array<number>(12).fill(0),
		kcalDays: null,
		litres: zeros(),
		heart: {
			average: 0,
			max: 0,
			min: 0,
			peakDay: -1,
			lowDay: -1,
			peakAt: null,
			lowAt: null,
			days: null,
			hours: 0,
			seen: 0,
		},
		resting: Array<number>(12).fill(0),
		sleep: [],
		exercise: [],
	};
}
