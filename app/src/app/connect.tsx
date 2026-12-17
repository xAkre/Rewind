import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { Brand } from "@/components/Brand";
import { ChapterRow } from "@/components/ChapterRow";
import { InkButton } from "@/components/InkButton";
import { Message } from "@/components/Message";
import { Paper } from "@/components/Paper";
import { YearBoard } from "@/components/YearBoard";
import { choice, choose } from "@/data/source";
import { rewindYear } from "@/data/year";
import { chapters } from "@/health/chapters";
import { health } from "@/health/client";
import { useOnForeground } from "@/hooks/useOnForeground";
import { ink } from "@/theme/ink";
import { rise } from "@/theme/motion";
import { type } from "@/theme/type";

type State =
	"checking" | "available" | "asking" | "update" | "unavailable" | "denied";

async function readFromHealthConnect() {
	await choose({ ...choice(), source: "health" });
	router.replace("/gather");
}

export default function Connect() {
	const year = rewindYear();
	const [state, setState] = useState<State>("checking");
	const asking = useRef(false);

	const check = useCallback(async () => {
		if (asking.current) {
			return;
		}

		const availability = await health.availability();

		if (availability !== "available") {
			setState(availability);

			return;
		}

		const access = await health.currentAccess();

		if (access.granted.length > 0) {
			await readFromHealthConnect();

			return;
		}

		setState((current) => (current === "denied" ? current : "available"));
	}, []);

	useEffect(() => {
		check();
	}, [check]);

	useOnForeground(check);

	async function ask() {
		asking.current = true;
		setState("asking");
		const access = await health.requestAccess().catch(() => null);
		asking.current = false;

		if (!access || access.granted.length === 0) {
			setState("denied");

			return;
		}

		await readFromHealthConnect();
	}

	return (
		<Paper>
			<Brand year={year} />
			{state === "update" ? (
				<Message
					kicker="One thing first"
					title="Health Connect"
					accent="needs an update."
					body="Rewind reads your year from Health Connect. Update it from the Play Store, then come back here."
					art={<YearBoard year={year} empty />}
				>
					<InkButton
						label="Update Health Connect"
						onPress={health.openUpdate}
					/>
					<InkButton
						label="Check again"
						variant="line"
						onPress={check}
					/>
				</Message>
			) : state === "unavailable" ? (
				<Message
					kicker="Not on this phone"
					title="Health Connect"
					accent="isn’t here."
					body="Health Connect isn’t available on this phone. If you use Samsung Health, Rewind can read its export instead."
					art={<YearBoard year={year} empty />}
				>
					<InkButton
						label="Use Samsung Health"
						onPress={() => router.replace("/samsung")}
					/>
					<InkButton
						label="Check again"
						variant="line"
						onPress={check}
					/>
				</Message>
			) : state === "denied" ? (
				<Message
					kicker="Nothing shared"
					title="There’s nothing"
					accent="to play back yet."
					body="Rewind can only tell the story of what you share. Pick at least one thing, like steps or sleep."
					art={<YearBoard year={year} empty />}
				>
					<InkButton label="Choose what to share" onPress={ask} />
					<InkButton
						label="Open Health Connect"
						variant="line"
						onPress={health.openSettings}
					/>
				</Message>
			) : (
				<>
					<ScrollView
						style={styles.scroll}
						contentContainerStyle={styles.content}
						showsVerticalScrollIndicator={false}
					>
						<Animated.Text entering={rise(100)} style={type.kicker}>
							Health Connect
						</Animated.Text>
						<Animated.Text
							entering={rise(220)}
							style={[type.headline, styles.headline]}
						>
							Here’s what{"\n"}
							<Text style={type.headlineItalic}>
								Rewind reads.
							</Text>
						</Animated.Text>
						<View style={styles.list}>
							{chapters.map((chapter, index) => (
								<ChapterRow
									key={chapter.id}
									name={chapter.name}
									color={chapter.ink}
									detail={chapter.reads}
									delay={360 + index * 70}
								/>
							))}
							<ChapterRow
								name="Your whole year"
								color={ink.black}
								detail="past data"
								delay={360 + chapters.length * 70}
							/>
						</View>
						<Animated.Text
							entering={rise(900)}
							style={[type.note, styles.note]}
						>
							Health Connect asks next: first what to share, then
							your past data. Anything you leave off, Rewind
							simply skips. Without past data, it only sees the
							last 30 days.
						</Animated.Text>
					</ScrollView>
					<Animated.View entering={rise(1000)} style={styles.foot}>
						<InkButton
							label="Continue to Health Connect"
							busy={state === "asking" || state === "checking"}
							onPress={ask}
						/>
					</Animated.View>
				</>
			)}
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
	note: {
		marginTop: 20,
	},
	foot: {
		paddingTop: 12,
		paddingBottom: 28,
	},
});
