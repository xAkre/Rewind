import { router } from "expo-router";
import { useState } from "react";
import { Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { Brand } from "@/components/Brand";
import { InkButton } from "@/components/InkButton";
import { Paper } from "@/components/Paper";
import { choice, choose, type Folder } from "@/data/source";
import { rewindYear } from "@/data/year";
import { madeOn } from "@/samsung/client";
import { pickExport } from "@/samsung/folder";
import { ink } from "@/theme/ink";
import { rise } from "@/theme/motion";
import { type } from "@/theme/type";

const steps = [
	"In Samsung Health, open Settings and tap Download personal data.",
	"Come back here and choose the folder it saved, in Download › Samsung Health.",
	"Rewind reads it right here on your phone. Nothing is uploaded.",
];

const ISSUES = "https://github.com/xAkre/Health-Connect-Rewind/issues";

type State = "idle" | "picking" | { failed: string };

async function use(folder: Folder) {
	await choose({ source: "samsung", folder });
	router.replace("/gather");
}

export default function Samsung() {
	const year = rewindYear();
	const remembered = choice().folder;
	const [state, setState] = useState<State>("idle");

	async function pick() {
		setState("picking");

		try {
			const folder = await pickExport();

			if (!folder) {
				setState("idle");

				return;
			}

			await use(folder);
		} catch (error) {
			setState({
				failed: error instanceof Error ? error.message : String(error),
			});
		}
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
					Samsung Health
				</Animated.Text>
				<Animated.Text
					entering={rise(220)}
					style={[type.headline, styles.headline]}
				>
					Bring in your{"\n"}
					<Text style={type.headlineItalic}>whole history.</Text>
				</Animated.Text>
				<Animated.Text
					entering={rise(340)}
					style={[type.body, styles.lede]}
				>
					Samsung Health only shares data with Health Connect from the
					day you linked them. Its own export has everything.
				</Animated.Text>
				<View style={styles.steps}>
					{steps.map((step, index) => (
						<Animated.View
							key={step}
							entering={rise(460 + index * 90)}
							style={styles.step}
						>
							<Text style={styles.number}>{index + 1}</Text>
							<Text style={styles.stepText}>{step}</Text>
						</Animated.View>
					))}
				</View>
				<Animated.Text
					entering={rise(760)}
					style={[type.note, styles.caveat]}
				>
					Samsung doesn’t document this export, so a Samsung Health
					update could change it. If something looks wrong,{" "}
					<Text
						style={styles.link}
						onPress={() => Linking.openURL(ISSUES)}
					>
						open an issue on GitHub
					</Text>
					.
				</Animated.Text>
			</ScrollView>
			<Animated.View entering={rise(800)} style={styles.foot}>
				{typeof state === "object" ? (
					<Text style={[type.note, styles.failed]}>
						{state.failed}
					</Text>
				) : null}
				{remembered ? (
					<>
						<InkButton
							label={`Use the export from ${madeOn(remembered.name)}`}
							disabled={state === "picking"}
							onPress={() => use(remembered)}
						/>
						<InkButton
							label="Choose another export"
							variant="line"
							busy={state === "picking"}
							onPress={pick}
						/>
					</>
				) : (
					<InkButton
						label="Choose the export folder"
						busy={state === "picking"}
						onPress={pick}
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
	lede: {
		marginTop: 8,
	},
	steps: {
		marginTop: 28,
		gap: 18,
	},
	step: {
		flexDirection: "row",
		gap: 16,
	},
	number: {
		...type.kicker,
		width: 14,
		paddingTop: 5,
		color: ink.black,
	},
	stepText: {
		...type.body,
		flex: 1,
		fontSize: 17,
		lineHeight: 24,
	},
	caveat: {
		marginTop: 32,
	},
	link: {
		color: ink.black,
		textDecorationLine: "underline",
	},
	foot: {
		gap: 12,
		paddingTop: 12,
		paddingBottom: 28,
	},
	failed: {
		textAlign: "center",
		color: ink.oxblood,
	},
});
