import { Stack } from "expo-router";

// Sorter (index), editor (edit) and presenter (present) of one deck.
// The editor and presenter rotate to landscape, so they appear without a slide animation: an animation
// running while the window rotates draws the screens at the wrong size. Their orientation gates
// (lib/presentation/orientation.ts) show a plain background until the rotation has settled.
export default function DeckLayout() {
    return (
        <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="index" />
            <Stack.Screen name="edit" options={{ animation: "none" }} />
            <Stack.Screen name="present" options={{ animation: "none" }} />
        </Stack>
    );
}
