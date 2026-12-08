import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BirdyLoader } from "@/components/ui/loading-state";
import { Separator } from "@/components/ui/separator";
import { Text } from "@/components/ui/text";
import { authClient } from "@/lib/auth-client";
import { setSocialAuthInProgress } from "@/lib/social-auth-flag";
import { queryClient } from "@/lib/trpc";
import { Link, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import {
    ActivityIndicator,
    KeyboardAvoidingView,
    Platform,
    Pressable,
    ScrollView,
    View,
} from "react-native";


export default function SignInScreen() {
    const router = useRouter();
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
    const [googleLoading, setGoogleLoading] = useState(false);

    useEffect(() => {
        if (Platform.OS === 'android') {
            WebBrowser.warmUpAsync().catch(() => { });
            return () => {
                WebBrowser.coolDownAsync().catch(() => { });
            };
        }
    }, []);

    const handleSignIn = async () => {
        if (!email || !password) {
            setError("Please fill in all fields.");
            return;
        }
        setError("");
        setLoading(true);
        try {
            const result = await authClient.signIn.email({
                email: email.trim().toLowerCase(),
                password,
            });
            if (result.error) {
                setError(result.error.message ?? "Sign in failed. Please try again.");
            } else if (result.data && "twoFactorRedirect" in result.data && result.data.twoFactorRedirect) {
                // Password was correct but the account has 2FA: finish sign-in on the code screen.
                const methods = "twoFactorMethods" in result.data && Array.isArray(result.data.twoFactorMethods)
                    ? result.data.twoFactorMethods.join(",")
                    : "";
                router.push({ pathname: "/two-factor", params: { email: email.trim().toLowerCase(), methods } });
            } else {
                queryClient.clear();
                router.replace("/");
            }
        } catch (e: any) {
            setError(e?.message ?? "An unexpected error occurred.");
        } finally {
            setLoading(false);
        }
    };

    const handleGoogleSignIn = async () => {
        setError("");
        setGoogleLoading(true);
        setSocialAuthInProgress(true);
        try {
            const result = await authClient.signIn.social({
                provider: "google",
                callbackURL: "/?social_auth=true",
                newUserCallbackURL: "/?social_auth=true",
                prompt: "select_account"
            } as any);
            if (result?.error) {
                console.error("Google sign-in error:", result.error);
                setError(result.error.message ?? "Google sign-in failed.");
                setGoogleLoading(false);
            }
        } catch (e: any) {
            console.error("Social login exception:", e);
            setError(e?.message ?? "An unexpected error occurred opening securely.");
            setGoogleLoading(false);
        }
    };

    return (
        <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            className="flex-1 bg-background"
        >
            {googleLoading && (
                <View className="absolute inset-0 z-50 bg-background items-center justify-center">
                    <BirdyLoader size={64} color="#10b981" />
                    <Text className="mt-4 font-bold text-lg text-foreground">Connecting securely...</Text>
                </View>
            )}
            <ScrollView
                contentContainerClassName="flex-1 justify-center px-6 py-12"
                keyboardShouldPersistTaps="handled"
            >
                {/* Header */}
                <View className="items-center mb-10">
                    <Text className="text-4xl font-bold mb-2">
                        🐔 Poultry Solution
                    </Text>
                    <Text variant="muted">
                        Sign in to your account
                    </Text>
                </View>

                {/* Error Banner */}
                {error ? (
                    <View className="bg-destructive/10 border border-destructive/20 rounded-xl p-3 mb-4">
                        <Text className="text-destructive text-sm text-center">{error}</Text>
                    </View>
                ) : null}

                {/* Form */}
                <View className="gap-4">
                    <View className="gap-1.5">
                        <Label>Email</Label>
                        <Input
                            placeholder="you@example.com"
                            value={email}
                            onChangeText={setEmail}
                            keyboardType="email-address"
                            autoCapitalize="none"
                            autoComplete="email"
                            autoCorrect={false}
                        />
                    </View>

                    <View className="gap-1.5">
                        <Label>Password</Label>
                        <Input
                            placeholder="••••••••"
                            value={password}
                            onChangeText={setPassword}
                            secureTextEntry
                            autoComplete="password"
                        />
                    </View>

                    {/* Forgot Password Link */}
                    <View className="items-end">
                        <Link href="/(auth)/forgot-password" asChild>
                            <Pressable>
                                <Text className="text-primary text-sm font-medium">
                                    Forgot password?
                                </Text>
                            </Pressable>
                        </Link>
                    </View>

                    {/* Sign In Button */}
                    <Button
                        onPress={handleSignIn}
                        disabled={loading}
                        className="rounded-xl mt-2"
                        size="lg"
                    >
                        {loading ? (
                            <ActivityIndicator color={"#ffffff"} />
                        ) : (
                            <Text className="text-primary-foreground text-base font-bold shrink-0">Sign In</Text>
                        )}
                    </Button>

                    {/* Divider */}
                    <View className="flex-row items-center my-2">
                        <Separator className="flex-1" />
                        <Text variant="muted" className="mx-4">or</Text>
                        <Separator className="flex-1" />
                    </View>

                    {/* Google Sign In */}
                    <Button
                        variant="outline"
                        onPress={handleGoogleSignIn}
                        disabled={googleLoading}
                        className="rounded-xl"
                        size="lg"
                    >
                        {googleLoading ? (
                            <ActivityIndicator color={"#10b981"} />
                        ) : (
                            <>
                                <Text className="text-foreground text-base font-semibold shrink-0 flex-1 text-center">
                                    Continue with Google
                                </Text>
                            </>
                        )}
                    </Button>
                </View>

                {/* Sign Up Link */}
                <View className="flex-row justify-center mt-8 gap-1">
                    <Text variant="muted" className="text-sm">
                        Don&apos;t have an account?
                    </Text>
                    <Link href="/(auth)/sign-up" asChild>
                        <Pressable>
                            <Text className="text-primary text-sm font-bold shrink-0">
                                Sign Up
                            </Text>
                        </Pressable>
                    </Link>
                </View>
            </ScrollView>
        </KeyboardAvoidingView>
    );
}
