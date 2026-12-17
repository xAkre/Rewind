import { emptyRaw, type Raw, type Report } from "@/data/raw";
import { choice } from "@/data/source";
import { chapters } from "@/health/chapters";
import type { Scan } from "@/health/types";
import { openExport } from "./folder";
import { chapterTables, readExport } from "./read";

function opened() {
	const folder = choice().folder;

	if (!folder) {
		throw new Error("Choose your Samsung Health export first.");
	}

	return openExport(folder);
}

export function madeOn(name: string) {
	const m = /(\d{4})(\d{2})(\d{2})\d{6}$/.exec(name);

	if (!m) {
		return "your export";
	}

	return new Date(
		Number(m[1]),
		Number(m[2]) - 1,
		Number(m[3]),
	).toLocaleDateString("en-GB", {
		day: "numeric",
		month: "short",
		year: "numeric",
	});
}

function madeIn(name: string) {
	const m = /(\d{4})\d{10}$/.exec(name);

	return m ? Number(m[1]) : Number.POSITIVE_INFINITY;
}

export const samsung = {
	async scan(year: number): Promise<Scan> {
		const found = opened();
		const late = madeIn(choice().folder?.name ?? "") < year;

		return Object.fromEntries(
			chapters.map((chapter) => [
				chapter.id,
				!late && found.has(chapterTables[chapter.id])
					? "found"
					: "empty",
			]),
		) as Scan;
	},

	async read(year: number, report: Report): Promise<Raw> {
		if (!choice().folder) {
			return emptyRaw(year);
		}

		return readExport(opened().source, year, report);
	},
};
