export type Hours = [number, number];

export type SleepCase = {
	id: string;
	label: string;
	sleeps: { at: Hours; stages?: boolean; awake?: number }[];
};

export type WorkoutCase = {
	id: string;
	label: string;
	workouts: { at: Hours; type: number }[];
	distance?: { at: Hours; km: number }[];
};

const OTHER = 0;
const BIKING = 8;
const HIKING = 37;
const RUNNING = 56;
const TREADMILL = 57;
const STRENGTH = 70;
const WALKING = 79;
const WEIGHTS = 81;
const MIN = 1 / 60;

export const SLEEP_MONTH = 9;
export const WORKOUT_MONTH = 8;

export const sleepCases: SleepCase[] = [
	{
		id: "S1",
		label: "one night, stages, 20 min awake",
		sleeps: [{ at: [-1, 7], stages: true, awake: 20 }],
	},
	{
		id: "S2",
		label: "one night, no stages",
		sleeps: [{ at: [-1, 7] }],
	},
	{
		id: "S3",
		label: "phone 22:30-07:30 and watch 22:45-07:10",
		sleeps: [
			{ at: [-1.5, 7.5] },
			{ at: [-1.25, 7 + 10 * MIN], stages: true, awake: 15 },
		],
	},
	{
		id: "S4",
		label: "three apps on one night",
		sleeps: [
			{ at: [-1.5, 7.5] },
			{ at: [-1.25, 7 + 10 * MIN], stages: true, awake: 15 },
			{ at: [-1, 7] },
		],
	},
	{
		id: "S5",
		label: "the same night written twice",
		sleeps: [
			{ at: [-1, 7], stages: true, awake: 20 },
			{ at: [-1, 7], stages: true, awake: 20 },
		],
	},
	{
		id: "S6",
		label: "phone 22-07, watch died at 01:00",
		sleeps: [{ at: [-2, 7] }, { at: [-1, 1], stages: true }],
	},
	{
		id: "S7",
		label: "phone 22-07, watch put on at 02:00",
		sleeps: [{ at: [-2, 7] }, { at: [2, 7], stages: true }],
	},
	{
		id: "S8",
		label: "couch 21:30-23:00, bed 23:15-07:00",
		sleeps: [{ at: [-2.5, -1], stages: true }, { at: [-0.75, 7] }],
	},
	{
		id: "S9",
		label: "watch on the couch 21:30-23:00, phone 22-07",
		sleeps: [{ at: [-2.5, -1], stages: true }, { at: [-2, 7] }],
	},
	{
		id: "S10",
		label: "up for 40 minutes at 03:00",
		sleeps: [
			{ at: [-1, 3], stages: true },
			{ at: [3 + 40 * MIN, 7], stages: true },
		],
	},
	{
		id: "S11",
		label: "up for 90 minutes at 02:00",
		sleeps: [{ at: [-1, 2] }, { at: [3.5, 7.5] }],
	},
	{
		id: "S12",
		label: "afternoon nap only",
		sleeps: [{ at: [14, 15.5] }],
	},
	{
		id: "S13",
		label: "night and an afternoon nap",
		sleeps: [{ at: [-1, 7], stages: true }, { at: [14, 15] }],
	},
	{
		id: "S14",
		label: "phone writes two overlapping parts",
		sleeps: [{ at: [-2, 3] }, { at: [2.5, 7] }],
	},
	{
		id: "S15",
		label: "phone left running to noon, watch 23-07",
		sleeps: [{ at: [-1, 12] }, { at: [-1, 7], stages: true, awake: 10 }],
	},
	{
		id: "S16",
		label: "two watches, one stops at 06:30",
		sleeps: [
			{ at: [-1, 7], stages: true },
			{ at: [-0.8, 6.5], stages: true },
		],
	},
	{
		id: "S17",
		label: "late sleeper 01:00-09:00",
		sleeps: [{ at: [1, 9] }],
	},
	{
		id: "S18",
		label: "early sleeper 20:00-04:00",
		sleeps: [{ at: [-4, 4] }],
	},
];

export const workoutCases: WorkoutCase[] = [
	{
		id: "W1",
		label: "one run with GPS",
		workouts: [{ at: [18, 19], type: RUNNING }],
		distance: [{ at: [18, 19], km: 10 }],
	},
	{
		id: "W2",
		label: "the same run from two apps",
		workouts: [
			{ at: [18, 19], type: RUNNING },
			{ at: [18 + MIN, 19 - MIN], type: RUNNING },
		],
		distance: [{ at: [18, 19], km: 10 }],
	},
	{
		id: "W3",
		label: "three apps, one as a generic workout",
		workouts: [
			{ at: [18, 19], type: RUNNING },
			{ at: [18 + MIN, 19 - MIN], type: RUNNING },
			{ at: [18, 19 + MIN], type: OTHER },
		],
		distance: [{ at: [18, 19], km: 10 }],
	},
	{
		id: "W4",
		label: "60 min run, GPS on 5 minutes of it",
		workouts: [
			{ at: [18, 19], type: RUNNING },
			{ at: [18.5, 18.5 + 5 * MIN], type: RUNNING },
		],
		distance: [{ at: [18.5, 18.5 + 5 * MIN], km: 1 }],
	},
	{
		id: "W5",
		label: "watch 18-19, phone left running to 21:00",
		workouts: [
			{ at: [18, 19], type: RUNNING },
			{ at: [18, 21], type: RUNNING },
		],
		distance: [{ at: [18, 19], km: 10 }],
	},
	{
		id: "W6",
		label: "treadmill run inside a gym session",
		workouts: [
			{ at: [18, 19], type: STRENGTH },
			{ at: [18 + 10 * MIN, 18 + 40 * MIN], type: TREADMILL },
		],
		distance: [{ at: [18 + 10 * MIN, 18 + 40 * MIN], km: 5 }],
	},
	{
		id: "W7",
		label: "warm-up walk, then a run, 2 min overlap",
		workouts: [
			{ at: [17.8, 18 + 2 * MIN], type: WALKING },
			{ at: [18, 18.75], type: RUNNING },
		],
		distance: [
			{ at: [17.8, 18], km: 1 },
			{ at: [18, 18.75], km: 8 },
		],
	},
	{
		id: "W8",
		label: "two runs on one day",
		workouts: [
			{ at: [7, 7.5], type: RUNNING },
			{ at: [18, 18.75], type: RUNNING },
		],
		distance: [
			{ at: [7, 7.5], km: 5 },
			{ at: [18, 18.75], km: 8 },
		],
	},
	{
		id: "W9",
		label: "run over midnight",
		workouts: [{ at: [23.5, 24.5], type: RUNNING }],
		distance: [{ at: [23.5, 24.5], km: 10 }],
	},
	{
		id: "W10",
		label: "generic workout and a run",
		workouts: [
			{ at: [18, 19], type: OTHER },
			{ at: [18 + 2 * MIN, 19 - 2 * MIN], type: RUNNING },
		],
		distance: [{ at: [18 + 2 * MIN, 19 - 2 * MIN], km: 9 }],
	},
	{
		id: "W11",
		label: "a walk logged as a walk and a hike",
		workouts: [
			{ at: [10, 11], type: WALKING },
			{ at: [10 + 5 * MIN, 11 + 5 * MIN], type: HIKING },
		],
		distance: [{ at: [10, 11 + 5 * MIN], km: 4 }],
	},
	{
		id: "W12",
		label: "strength and weights, different lengths",
		workouts: [
			{ at: [18, 19], type: STRENGTH },
			{ at: [18 + 3 * MIN, 18.9], type: WEIGHTS },
		],
	},
	{
		id: "W13",
		label: "hike with two auto-detected walks inside",
		workouts: [
			{ at: [9, 13], type: HIKING },
			{ at: [9.5, 10.5], type: WALKING },
			{ at: [11, 12], type: WALKING },
		],
		distance: [{ at: [9, 13], km: 15 }],
	},
	{
		id: "W14",
		label: "gym, then a run straight after",
		workouts: [
			{ at: [18, 19], type: STRENGTH },
			{ at: [19, 19.5], type: RUNNING },
		],
		distance: [{ at: [19, 19.5], km: 5 }],
	},
	{
		id: "W15",
		label: "ride with a short run inside",
		workouts: [
			{ at: [8, 12], type: BIKING },
			{ at: [12 - 20 * MIN, 12], type: RUNNING },
		],
		distance: [{ at: [8, 12 - 20 * MIN], km: 70 }],
	},
];

export const caseDay = (k: number) => 2 + 2 * k;
