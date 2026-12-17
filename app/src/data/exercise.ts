export type Exercise = {
	name: string;
	kind: string;
	distance?: boolean;
};

const types: Record<number, Exercise> = {
	2: { name: "Badminton", kind: "badminton game" },
	4: { name: "Baseball", kind: "baseball game" },
	5: { name: "Basketball", kind: "basketball game" },
	8: { name: "Cycling", kind: "ride", distance: true },
	9: { name: "Indoor cycling", kind: "indoor ride" },
	10: { name: "Boot camp", kind: "boot camp" },
	11: { name: "Boxing", kind: "boxing session" },
	13: { name: "Calisthenics", kind: "calisthenics session" },
	14: { name: "Cricket", kind: "cricket match" },
	16: { name: "Dance", kind: "dance" },
	25: { name: "Elliptical", kind: "elliptical session" },
	26: { name: "Classes", kind: "class" },
	27: { name: "Fencing", kind: "fencing bout" },
	28: { name: "Football", kind: "football game" },
	29: { name: "Aussie rules", kind: "footy match" },
	31: { name: "Frisbee", kind: "frisbee game" },
	32: { name: "Golf", kind: "round of golf" },
	33: { name: "Breathing", kind: "breathing session" },
	34: { name: "Gymnastics", kind: "gymnastics session" },
	35: { name: "Handball", kind: "handball match" },
	36: { name: "HIIT", kind: "hiit" },
	37: { name: "Hiking", kind: "hike", distance: true },
	38: { name: "Ice hockey", kind: "hockey game" },
	39: { name: "Ice skating", kind: "skate" },
	41: { name: "Jump rope", kind: "skipping session" },
	44: { name: "Martial arts", kind: "martial arts class" },
	46: { name: "Paddling", kind: "paddle", distance: true },
	47: { name: "Paragliding", kind: "flight" },
	48: { name: "Pilates", kind: "pilates" },
	50: { name: "Racquetball", kind: "racquetball game" },
	51: { name: "Climbing", kind: "climb" },
	52: { name: "Roller hockey", kind: "hockey game" },
	53: { name: "Rowing", kind: "row", distance: true },
	54: { name: "Rowing machine", kind: "erg session" },
	55: { name: "Rugby", kind: "rugby match" },
	56: { name: "Running", kind: "run", distance: true },
	57: { name: "Treadmill", kind: "treadmill run" },
	58: { name: "Sailing", kind: "sail" },
	59: { name: "Diving", kind: "dive" },
	60: { name: "Skating", kind: "skate", distance: true },
	61: { name: "Skiing", kind: "day on skis" },
	62: { name: "Snowboarding", kind: "day on the board" },
	63: { name: "Snowshoeing", kind: "snowshoe walk", distance: true },
	64: { name: "Football", kind: "football match" },
	65: { name: "Softball", kind: "softball game" },
	66: { name: "Squash", kind: "squash game" },
	68: { name: "Stairs", kind: "stair climb" },
	69: { name: "Stair machine", kind: "stair session" },
	70: { name: "Strength", kind: "strength" },
	71: { name: "Stretching", kind: "stretch" },
	72: { name: "Surfing", kind: "surf" },
	73: { name: "Swimming", kind: "swim", distance: true },
	74: { name: "Swimming", kind: "swim", distance: true },
	75: { name: "Table tennis", kind: "table tennis game" },
	76: { name: "Tennis", kind: "tennis match" },
	78: { name: "Volleyball", kind: "volleyball game" },
	79: { name: "Walking", kind: "walk", distance: true },
	80: { name: "Water polo", kind: "water polo match" },
	81: { name: "Weights", kind: "weights" },
	82: { name: "Wheelchair", kind: "push", distance: true },
	83: { name: "Yoga", kind: "yoga" },
};

const strength = new Set([
	1, 3, 6, 7, 12, 15, 17, 18, 19, 20, 21, 22, 23, 24, 30, 40, 42, 43, 49, 67,
	77,
]);

export function exerciseOf(type: number): Exercise {
	if (strength.has(type)) {
		return { name: "Strength", kind: "strength" };
	}

	return types[type] ?? { name: "Other", kind: "workout" };
}

const SPORT: Record<string, string> = {
	Treadmill: "Running",
	Hiking: "Walking",
	Snowshoeing: "Walking",
	"Indoor cycling": "Cycling",
	Weights: "Strength",
	Calisthenics: "Strength",
	HIIT: "Strength",
	"Boot camp": "Strength",
	"Rowing machine": "Rowing",
	"Stair machine": "Stairs",
	"Ice skating": "Skating",
	"Roller hockey": "Ice hockey",
};

function sportOf(type: number) {
	const { name } = exerciseOf(type);

	return name === "Other" ? null : (SPORT[name] ?? name);
}

export function sameSport(a: number, b: number) {
	const x = sportOf(a);
	const y = sportOf(b);

	return !x || !y || x === y;
}

const bare: Record<string, string> = {
	yoga: "yoga",
	pilates: "Pilates",
	hiit: "HIIT",
	strength: "strength training",
	weights: "weights",
	dance: "a dance class",
};

export function duringPhrase(kind: string) {
	return bare[kind] ?? `${/^[aeiou]/.test(kind) ? "an" : "a"} ${kind}`;
}
