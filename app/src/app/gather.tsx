import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { Brand } from "@/components/Brand";
import { ChapterRow } from "@/components/ChapterRow";
import { InkButton } from "@/components/InkButton";
import { Message } from "@/components/Message";
import { Paper } from "@/components/Paper";
import { YearBoard } from "@/components/YearBoard";
import { readerOf } from "@/data/load";
import type { Part } from "@/data/raw";
import { choice } from "@/data/source";
import { rewindYear } from "@/data/year";
import { type ChapterId, chapters } from "@/health/chapters";
import { health } from "@/health/client";
import type { Presence, Scan } from "@/health/types";
import { useOnForeground } from "@/hooks/useOnForeground";
import { useYearData } from "@/hooks/useYearData";
import { muted } from "@/theme/ink";
import { rise } from "@/theme/motion";
import { type } from "@/theme/type";

const labels: Record<Presence, string> = {
	found: "reading",
	empty: "nothing logged",
	blocked: "not shared",
};

const parts: Record<ChapterId, Part[]> = {
	steps: ["steps", "distance"],
	sleep: ["sleep"],
	heart: ["resting", "heart"],
	water: ["water"],
	workouts: ["workouts", "workoutKm", "workoutKcal"],
	energy: ["calories"],
};

const slow: ChapterId[] = ["heart", "energy"];

export default function Gather() {
	const year = rewindYear();
	const [scan, setScan] = useState<Scan | null>(null);
	const [history, setHistory] = useState(true);
	const [lost, setLost] = useState(false);
	const source = choice().source;
	const samsung = source === "samsung";

	const look = useCallback(async () => {
		const [result, access] = await Promise.all([
			readerOf(source)
				.scan(year)
				.catch(() => null),
			source === "health" ? health.currentAccess() : null,
		]);

		setLost(!result && source === "samsung");
		setScan(result);
		setHistory(access?.history ?? true);
	}, [year, source]);

	useEffect(() => {
		look();
	}, [look]);

	useOnForeground(look);

	async function allowHistory() {
		const access = await health.requestAccess().catch(() => null);

		if (!access?.history) {
			health.openSettings();
		}

		look();
	}

	const found = scan
		? chapters.filter((chapter) => scan[chapter.id] === "found").length
		: 0;
	const load = useYearData(year, found > 0, true);
	const isRead = (id: ChapterId) =>
		parts[id].every((part) => load.done.includes(part));
	const noteOf = (id: ChapterId) =>
		parts[id]
			.filter((part) => !load.done.includes(part))
			.map((part) => load.notes[part])
			.find(Boolean);
	const reading = chapters.filter(
		(chapter) => scan?.[chapter.id] === "found" && !isRead(chapter.id),
	);
	const ready = !!load.data;
	const waitingOnSlow =
		!samsung &&
		!ready &&
		reading.length > 0 &&
		reading.every((chapter) => slow.includes(chapter.id));

	if (lost) {
		return (
			<Paper>
				<Brand year={year} />
				<Message
					kicker="Samsung Health"
					title="Can’t open"
					accent="your export."
					body="Rewind can no longer read the export folder. It may have been moved or deleted. Choose it again to carry on."
					art={<YearBoard year={year} empty />}
				>
					<InkButton
						label="Choose the export"
						onPress={() => router.replace("/samsung")}
					/>
				</Message>
			</Paper>
		);
	}

	if (scan && found === 0) {
		return (
			<Paper>
				<Brand year={year} />
				{samsung ? (
					<Message
						kicker={`Nothing found in ${year}`}
						title="Nothing to"
						accent="play back yet."
						body={`This Samsung Health export has nothing from ${year} that Rewind can read. A newer export might.`}
						art={<YearBoard year={year} empty />}
					>
						<InkButton
							label="Choose another export"
							onPress={() => router.replace("/samsung")}
						/>
					</Message>
				) : (
					<Message
						kicker={`Nothing found in ${year}`}
						title="Nothing to"
						accent="play back yet."
						body="Health Connect has nothing from this year that Rewind can read. Check which apps write to it, or what you’ve shared."
						art={<YearBoard year={year} empty />}
					>
						<InkButton
							label="Open Health Connect"
							onPress={health.openSettings}
						/>
						<InkButton
							label="Check again"
							variant="line"
							onPress={look}
						/>
					</Message>
				)}
			</Paper>
		);
	}

	return (
		<Paper>
			<Brand year={year} />
			<ScrollView
				style={styles.scroll}
				contentContainerStyle={styles.content}
				showsVerticalScrollIndicator={false}
			>
				<Animated.Text entering={rise(100)} style={type.kicker}>
					Putting your year together
				</Animated.Text>
				<Animated.Text
					entering={rise(220)}
					style={[type.headline, styles.headline]}
				>
					Your {year},{"\n"}
					<Text style={type.headlineItalic}>in chapters.</Text>
				</Animated.Text>
				<View style={styles.list}>
					{chapters.map((chapter, index) => {
						const presence = scan?.[chapter.id];
						const found = presence === "found";
						const read = found && isRead(chapter.id);

						return (
							<ChapterRow
								key={`${chapter.id}-${presence ?? "looking"}`}
								name={chapter.name}
								color={chapter.ink}
								detail={
									read
										? "ready"
										: found
											? (noteOf(chapter.id) ?? "reading")
											: presence
												? labels[presence]
												: "looking"
								}
								detailColor={read ? chapter.ink : muted}
								dim={presence !== undefined && !found}
								reading={found && !read && !load.error}
								ready={read}
								delay={
									presence ? index * 120 : 360 + index * 70
								}
							/>
						);
					})}
				</View>
				{waitingOnSlow ? (
					<Animated.Text
						entering={rise(0)}
						style={[type.note, styles.slow]}
					>
						Heart rate and calories take Health Connect the longest,
						up to a minute.
					</Animated.Text>
				) : null}
				{load.error ? (
					<Animated.Text
						entering={rise(0)}
						style={[type.note, styles.slow]}
					>
						{load.error}
					</Animated.Text>
				) : null}
				{scan && !history ? (
					<Animated.View entering={rise(900)} style={styles.history}>
						<Text style={type.note}>
							Rewind can only see your last 30 days. Allow past
							data to see the whole year.
						</Text>
						<InkButton
							label="Allow past data"
							variant="line"
							onPress={allowHistory}
						/>
					</Animated.View>
				) : null}
			</ScrollView>
			<Animated.View entering={rise(1000)} style={styles.foot}>
				{load.error ? (
					<InkButton label="Try again" onPress={load.retry} />
				) : (
					<InkButton
						label={`Play your ${year}`}
						busy={!ready}
						onPress={() => router.push("/story")}
					/>
				)}
			</Animated.View>
		</Paper>
	);
}

const styles = StyleSheet.create({
	scroll: {
		flex: 1,
	},
	content: {
		paddingTop: 36,
		paddingBottom: 24,
	},
	headline: {
		marginTop: 14,
	},
	list: {
		marginTop: 28,
	},
	slow: {
		marginTop: 18,
	},
	history: {
		marginTop: 24,
		gap: 14,
	},
	foot: {
		paddingTop: 12,
		paddingBottom: 28,
	},
});
