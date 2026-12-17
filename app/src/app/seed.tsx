import { Redirect, router } from "expo-router";
import { useState } from "react";
import { InkButton } from "@/components/InkButton";
import { Message } from "@/components/Message";
import { Paper } from "@/components/Paper";
import { loadYear } from "@/data/load";
import { rewindYear } from "@/data/year";
import { seedCases, seedYear } from "@/health/seed";

export default function Seed() {
	const year = rewindYear();
	const [busy, setBusy] = useState(false);
	const [note, setNote] = useState(
		`Writes a made-up ${year} into Health Connect, replacing any earlier seed. For the emulator only.`,
	);

	async function start(last?: number) {
		setBusy(true);
		setNote("Clearing the earlier seed.");

		try {
			await seedYear(
				year,
				(day, days) => setNote(`Written ${day} of ${days} days.`),
				last,
			);
			loadYear(year, true);
			setNote("Done. Open the story to read it back.");
		} catch (error) {
			setNote(error instanceof Error ? error.message : String(error));
		} finally {
			setBusy(false);
		}
	}

	async function cases() {
		setBusy(true);
		setNote("Clearing the earlier seed.");

		try {
			await seedCases(year);
			loadYear(year, true);
			setNote("Done. Open the story to read it back.");
		} catch (error) {
			setNote(error instanceof Error ? error.message : String(error));
		} finally {
			setBusy(false);
		}
	}

	if (!__DEV__) {
		return <Redirect href="/" />;
	}

	return (
		<Paper>
			<Message
				kicker="Developer"
				title="Seed"
				accent="Health Connect."
				body={note}
			>
				<InkButton
					label="Seed a year"
					busy={busy}
					onPress={() => start()}
				/>
				<InkButton
					label="Seed the last week"
					variant="line"
					disabled={busy}
					onPress={() => start(7)}
				/>
				<InkButton
					label="Seed the overlap cases"
					variant="line"
					disabled={busy}
					onPress={cases}
				/>
				<InkButton
					label="Open the story"
					variant="line"
					disabled={busy}
					onPress={() => router.push("/story")}
				/>
			</Message>
		</Paper>
	);
}
