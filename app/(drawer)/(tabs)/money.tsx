import { ScreenHeader } from "@/components/screen-header";
import { Text } from "@/components/ui/text";
import { View } from "react-native";

export default function MoneyScreen() {
    return (
        <View className="flex-1 bg-background">
            <ScreenHeader title="Money" />
            <Text className="p-4 text-muted-foreground">Loading…</Text>
        </View>
    );
}
