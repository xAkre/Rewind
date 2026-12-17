import { router, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useMemo } from "react";
import { InkButton } from "@/components/InkButton";
import { Message } from "@/components/Message";
import { Paper } from "@/components/Paper";
import { StoryPlayer } from "@/components/StoryPlayer";
import { choice } from "@/data/source";
import { rewindYear } from "@/data/year";
import { useYearData } from "@/hooks/useYearData";
import { applyCase } from "@/story/cases";
import { sampleYear } from "@/story/sample";

type Params = {
	slide?: string;
	case?: string;
	sample?: string;
	at?: string;
	hold?: string;
};

export default function Story() {
	const params = useLocalSearchParams<Params>();
	const sample = params.case !== undefined || params.sample !== undefined;
	const year = rewindYear();
	const real = useYearData(year, !sample);
	const data = useMemo(
		() => (sample ? applyCase(sampleYear(), params.case) : real.data),
		[sample, params.case, real.data],
	);
	const at = params.at === undefined ? undefined : Number(params.at);

	if (real.error && !sample) {
		return (
			<Paper>
				<Message
					kicker={
						choice().source === "samsung"
							? "Samsung Health"
							: "Health Connect"
					}
					title="Couldn’t read"
					accent="your year."
					body={real.error}
				>
					<InkButton label="Try again" onPress={real.retry} />
					<InkButton
						label="Back"
						variant="line"
						onPress={() => router.back()}
					/>
				</Message>
			</Paper>
		);
	}

	if (!data) {
		return <Paper>{null}</Paper>;
	}

	return (
		<>
			<StatusBar hidden />
			<StoryPlayer
				key={`${params.slide}-${params.case}-${params.at}`}
				data={data}
				start={params.slide}
				at={at}
				hold={params.hold !== undefined}
			/>
		</>
	);
}
