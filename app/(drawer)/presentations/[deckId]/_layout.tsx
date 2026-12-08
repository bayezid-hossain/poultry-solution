import { Stack } from "expo-router";

// Sorter (index), editor (edit) and presenter (present) of one deck.
export default function DeckLayout() {
    return <Stack screenOptions={{ headerShown: false }} />;
}
