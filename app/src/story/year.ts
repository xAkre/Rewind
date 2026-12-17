export type DayValue = { date: string; value: number };

export type Workout = {
	name: string;
	minutes: number;
	sessions: number;
	km?: number;
	monthly?: number[];
};

export type DayWorkout = { kind: string; minutes: number };

export type Best = { date: string; value: number; kind?: string };

export type Progression = { type?: string; marks: Best[] };

export type Records = {
	distance?: Progression;
	duration?: Progression;
	calories?: Progression;
};

export type Range = { first: number; last: number; from: string; to: string };

export type Year = {
	year: number;
	months: string[];
	daysInMonth: number[];
	monthStart: number[];
	steps: {
		total: number;
		dailyAvg: number;
		topPercent: number;
		activeDays: number;
		distanceKm: number;
		distanceLike: string;
		first: DayValue;
		best: DayValue;
		monthly: number[];
		monthlyAvg: number;
		peak: {
			month: string;
			index: number;
			value: number;
			vsAverage: number;
		};
		quietest: { month: string; index: number; value: number };
		daily: number[];
		activeMonthly?: number[];
	};
	heart: {
		restingStart: number;
		restingEnd: number;
		restingMonthly: (number | null)[];
		peak: { value: number; date: string; during: string };
		lowest: { value: number; during: string; date?: string };
		average?: number;
		days?: number;
		hours?: number;
		seen?: number;
	};
	sleep: {
		hours: number;
		fullDays: number;
		avgNight: string;
		avgNightHours: number;
		longest: { date: string; value: string };
		shortest: { date: string; value: string; hours: number };
		bedtime: string;
		wake: string;
		type: string;
		nightly: number[];
	};
	water: {
		litres: number;
		dailyAvg: number;
		best: DayValue;
		glasses: number;
		glassesPerDay: number;
		bathtubs: number;
	};
	streak: {
		days: number;
		from: string;
		to: string;
		fromIndex: number;
		toIndex: number;
		goal: number;
		nextBest: { days: number; from: string; to: string } | null;
		goalDays: number;
	};
	workouts: {
		minutes: number;
		sessions: number;
		avgMinutes: number;
		longest: { value: string; date: string; kind: string };
		top: Workout[];
		daily?: number[];
		kinds?: number;
	};
	energy: {
		totalKcal: number;
		activeKcal: number;
		activeDailyAvg: number;
		activeMonthly: number[];
		best: {
			date: string;
			kcal: number;
			total?: number;
			why?: string;
			workouts?: DayWorkout[];
		};
		pizzas: number;
		marathons: number;
	};
	verdict: {
		type: string;
		traits: string[];
		reason: string;
	};
	records?: Records;
	today?: number;
	span?: Range;
	spans?: Partial<Record<string, Range>>;
};
