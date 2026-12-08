import { Stack } from "expo-router";

// Sorter (index), editor (edit) and presenter (present) of one deck.
// The editor and presenter follow the phone's orientation (nothing is rotated on open), so the editor
// uses the normal slide animation and the presenter fades in.
export default function DeckLayout() {
    return (
        <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="index" />
            <Stack.Screen name="edit" />
            <Stack.Screen name="present" options={{ animation: "fade" }} />
        </Stack>
    );
}
