import { useTheme } from "@/context/theme-context";
import { trpc } from "@/lib/trpc";
import { Tabs } from "expo-router";
import { ClipboardList, Home, LayoutDashboard, Repeat, ShoppingCart, Users, Wallet } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";


export default function TabsLayout() {
    const { colorScheme } = useTheme();
    const { data: orgStatus } = trpc.auth.getMyMembership.useQuery();
    const insets = useSafeAreaInsets();

    const orgMode = orgStatus?.activeMode || "OFFICER";
    const isManagement = orgMode === "MANAGEMENT";

    return (
        <Tabs
            screenOptions={{
                headerShown: false,
                tabBarStyle: {
                    backgroundColor: colorScheme === "dark" ? "#09090b" : "#ffffff",
                    borderTopColor: colorScheme === "dark" ? "#27272a" : "#e4e4e7",
                    height: 60 + insets.bottom,
                    paddingBottom: insets.bottom + 8,
                    paddingTop: 8,
                },
                tabBarActiveTintColor: colorScheme === "dark" ? "#fafafa" : "#18181b",
                tabBarInactiveTintColor: colorScheme === "dark" ? "#a1a1aa" : "#71717a",
                tabBarLabelStyle: {
                    fontSize: 10,
                    fontWeight: "600",
                    marginTop: 2,
                },
            }}
        >
            <Tabs.Screen
                name="index"
                options={{
                    title: "Home",
                    // Home lives in the drawer as "Dashboard"; the route stays, only the tab is hidden.
                    href: null,
                    tabBarIcon: ({ color, size }) => <Home color={color} size={size} />,
                }}
            />
            <Tabs.Screen
                name="overview"
                options={{
                    title: "Overview",
                    href: isManagement ? "/overview" : null,
                    tabBarIcon: ({ color, size }) => <LayoutDashboard color={color} size={size} />,
                }}
            />
            <Tabs.Screen
                name="cycles"
                options={{
                    title: "Cycles",
                    tabBarIcon: ({ color, size }) => <Repeat color={color} size={size} />,
                }}
            />
            <Tabs.Screen
                name="farmers"
                options={{
                    title: "Farmers",
                    tabBarIcon: ({ color, size }) => <Users color={color} size={size} />,
                }}
            />
            <Tabs.Screen
                name="orders"
                options={{
                    title: "Orders",
                    tabBarIcon: ({ color, size }) => <ClipboardList color={color} size={size} />,
                }}
            />
            <Tabs.Screen
                name="sales"
                options={{
                    title: "Sales",
                    tabBarIcon: ({ color, size }) => <ShoppingCart color={color} size={size} />,
                }}
            />
            <Tabs.Screen
                name="money"
                options={{
                    title: "Money",
                    tabBarIcon: ({ color, size }) => <Wallet color={color} size={size} />,
                }}
            />
        </Tabs>
    );
}
