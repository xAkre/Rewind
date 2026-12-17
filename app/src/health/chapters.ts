import type { RecordType } from "react-native-health-connect";
import { ink } from "@/theme/ink";

export type Chapter = {
	id: string;
	name: string;
	reads: string;
	ink: string;
	records: RecordType[];
};

export const chapters = [
	{
		id: "steps",
		name: "Steps",
		reads: "steps and distance",
		ink: ink.sepia,
		records: ["Steps", "Distance"],
	},
	{
		id: "sleep",
		name: "Sleep",
		reads: "sleep sessions",
		ink: ink.indigo,
		records: ["SleepSession"],
	},
	{
		id: "heart",
		name: "Heart",
		reads: "heart rate",
		ink: ink.oxblood,
		records: ["HeartRate", "RestingHeartRate"],
	},
	{
		id: "water",
		name: "Water",
		reads: "water you log",
		ink: ink.teal,
		records: ["Hydration"],
	},
	{
		id: "workouts",
		name: "Workouts",
		reads: "exercise sessions",
		ink: ink.forest,
		records: ["ExerciseSession"],
	},
	{
		id: "energy",
		name: "Energy",
		reads: "calories burned",
		ink: ink.rust,
		records: ["TotalCaloriesBurned"],
	},
] satisfies Chapter[];

export type ChapterId = (typeof chapters)[number]["id"];

export const recordTypes = [
	...new Set(chapters.flatMap((chapter) => chapter.records)),
] as RecordType[];
