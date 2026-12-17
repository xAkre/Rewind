import { File, Paths } from "expo-file-system";

export type SourceId = "health" | "samsung";

export type Folder = { uri: string; name: string };

export type Choice = { source: SourceId; folder?: Folder };

let cached: Choice | null = null;

function stored() {
	return new File(Paths.document, "source.json");
}

export function choice(): Choice {
	if (!cached) {
		try {
			const file = stored();

			cached = file.exists ? JSON.parse(file.textSync()) : null;
		} catch {
			cached = null;
		}
	}

	return cached ?? { source: "health" };
}

export async function choose(next: Choice) {
	cached = next;
	await stored().write(JSON.stringify(next));
}
