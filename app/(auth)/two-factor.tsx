import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { authClient } from "@/lib/auth-client";
import { queryClient } from "@/lib/trpc";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
    ActivityIndicator,
    KeyboardAvoidingView,
    Platform,
    Pressable,
    ScrollView,
    TextInput,
    View,
} from "react-native";

const OTP_LENGTH = 6;

type Method = "email" | "authenticator" | "backup";

// Second step of sign-in for accounts with two-factor authentication. The password step already
// stored better-auth's short-lived two-factor cookie, so these calls only need the code.
export default function TwoFactorScreen() {
    const { email, methods } = useLocalSearchParams<{ email?: string; methods?: string }>();
    const router = useRouter();
    const hasAuthenticator = (methods ?? "").split(",").includes("totp");

    const [method, setMethod] = useState<Method>("email");
    const [otp, setOtp] = useState<string[]>(Array(OTP_LENGTH).fill(""));
    const [backupCode, setBackupCode] = useState("");
    const [trustDevice, setTrustDevice] = useState(false);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
    const [sending, setSending] = useState(false);
    const [sent, setSent] = useState(false);
    const inputRefs = useRef<(TextInput | null)[]>([]);
    const autoSent = useRef(false);

    const resetCode = () => {
        setOtp(Array(OTP_LENGTH).fill(""));
        setBackupCode("");
        setError("");
    };

    const sendEmailCode = async () => {
        setSending(true);
        setSent(false);
        setError("");
        try {
            const result = await authClient.twoFactor.sendOtp();
            if (result.error) {
                setError(result.error.message ?? "Could not send the code. Please try again.");
            } else {
                setSent(true);
                inputRefs.current[0]?.focus();
            }
        } catch {
            setError("Could not send the code. Please try again.");
        } finally {
            setSending(false);
        }
    };

    // Email the code as soon as the screen opens; the user can still switch to another method.
    useEffect(() => {
        if (autoSent.current) return;
        autoSent.current = true;
        sendEmailCode();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const handleOtpChange = (value: string, index: number) => {
        if (value.length > 1) {
            // Handle paste: spread digits across inputs
            const digits = value.replace(/\D/g, "").slice(0, OTP_LENGTH).split("");
            const newOtp = [...otp];
            digits.forEach((d, i) => {
                if (index + i < OTP_LENGTH) newOtp[index + i] = d;
            });
            setOtp(newOtp);
            const nextIndex = Math.min(index + digits.length, OTP_LENGTH - 1);
            inputRefs.current[nextIndex]?.focus();
            return;
        }

        const newOtp = [...otp];
        newOtp[index] = value.replace(/\D/g, "");
        setOtp(newOtp);

        if (value && index < OTP_LENGTH - 1) {
            inputRefs.current[index + 1]?.focus();
        }
    };

    const handleKeyPress = (key: string, index: number) => {
        if (key === "Backspace" && !otp[index] && index > 0) {
            inputRefs.current[index - 1]?.focus();
        }
    };

    const handleVerify = async () => {
        const code = method === "backup" ? backupCode.trim() : otp.join("");
        if (method !== "backup" && code.length !== OTP_LENGTH) {
            setError("Please enter the complete 6-digit code.");
            return;
        }
        if (method === "backup" && !code) {
            setError("Please enter one of your backup codes.");
            return;
        }
        setError("");
        setLoading(true);
        try {
            const result =
                method === "email"
                    ? await authClient.twoFactor.verifyOtp({ code, trustDevice })
                    : method === "authenticator"
                        ? await authClient.twoFactor.verifyTotp({ code, trustDevice })
                        : await authClient.twoFactor.verifyBackupCode({ code, trustDevice });
            if (result.error) {
                setError(result.error.message ?? "That code didn't work. Please try again.");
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

    const switchMethod = (next: Method) => {
        setMethod(next);
        resetCode();
        setSent(false);
    };

    const title =
        method === "email" ? "Check Your Email" : method === "authenticator" ? "Authenticator Code" : "Use a Backup Code";
    const subtitle =
        method === "email"
            ? "We sent a 6-digit sign-in code to"
            : method === "authenticator"
                ? "Enter the 6-digit code from your authenticator app"
                : "Enter one of the backup codes you saved when you turned on 2FA";

    return (
        <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            className="flex-1 bg-background"
        >
            <ScrollView
                contentContainerClassName="flex-1 justify-center px-6 py-12"
                keyboardShouldPersistTaps="handled"
            >
                {/* Header */}
                <View className="items-center mb-10">
                    <Text className="text-5xl mb-4">🔐</Text>
                    <Text className="text-3xl font-bold mb-2">{title}</Text>
                    <Text variant="muted" className="text-base text-center">
                        {subtitle}
                    </Text>
                    {method === "email" && email ? (
                        <Text className="text-base text-primary font-semibold mt-1">{email}</Text>
                    ) : null}
                </View>

                {/* Error Banner */}
                {error ? (
                    <View className="bg-destructive/10 border border-destructive/20 rounded-xl p-3 mb-4">
                        <Text className="text-destructive text-sm text-center">{error}</Text>
                    </View>
                ) : null}

                {/* Sent Banner */}
                {method === "email" && sent && !error ? (
                    <View className="bg-primary/10 border border-primary/20 rounded-xl p-3 mb-4">
                        <Text className="text-primary text-sm text-center">
                            Code sent! Check your inbox.
                        </Text>
                    </View>
                ) : null}

                {/* Code Input */}
                {method === "backup" ? (
                    <TextInput
                        className="h-14 bg-card border border-input rounded-xl text-foreground text-lg text-center font-bold mb-6"
                        value={backupCode}
                        onChangeText={setBackupCode}
                        placeholder="xxxxx-xxxxx"
                        placeholderTextColor="#64748b"
                        autoCapitalize="none"
                        autoCorrect={false}
                    />
                ) : (
                    <View className="flex-row justify-center gap-3 mb-6">
                        {otp.map((digit, index) => (
                            <TextInput
                                key={index}
                                ref={(ref) => {
                                    inputRefs.current[index] = ref;
                                }}
                                className="w-12 h-14 bg-card border border-input rounded-xl text-foreground text-xl text-center font-bold"
                                value={digit}
                                onChangeText={(v) => handleOtpChange(v, index)}
                                onKeyPress={({ nativeEvent: { key } }) => handleKeyPress(key, index)}
                                keyboardType="number-pad"
                                maxLength={1}
                                selectTextOnFocus
                            />
                        ))}
                    </View>
                )}

                {/* Trust Device */}
                <Pressable
                    onPress={() => setTrustDevice((v) => !v)}
                    className="flex-row items-center gap-3 mb-6"
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: trustDevice }}
                >
                    <View
                        className={`w-5 h-5 rounded border items-center justify-center ${trustDevice ? "bg-primary border-primary" : "border-input"}`}
                    >
                        {trustDevice ? <Text className="text-primary-foreground text-xs font-bold">✓</Text> : null}
                    </View>
                    <Text className="text-sm text-foreground">Trust this device for 30 days</Text>
                </Pressable>

                {/* Verify Button */}
                <Button onPress={handleVerify} disabled={loading} className="rounded-xl" size="lg">
                    {loading ? (
                        <ActivityIndicator color="#ffffff" />
                    ) : (
                        <Text className="text-primary-foreground text-base font-bold">Verify</Text>
                    )}
                </Button>

                {/* Resend (email only) */}
                {method === "email" ? (
                    <View className="items-center mt-6">
                        <Text variant="muted" className="text-sm mb-2">
                            Didn&apos;t receive the code?
                        </Text>
                        <Pressable onPress={sendEmailCode} disabled={sending}>
                            {sending ? (
                                <ActivityIndicator color="#10b981" />
                            ) : (
                                <Text className="text-primary text-sm font-bold">Resend Code</Text>
                            )}
                        </Pressable>
                    </View>
                ) : null}

                {/* Other methods */}
                <View className="items-center mt-8 gap-3">
                    {method !== "email" ? (
                        <Pressable onPress={() => switchMethod("email")}>
                            <Text className="text-primary text-sm font-semibold">Email me a code instead</Text>
                        </Pressable>
                    ) : null}
                    {hasAuthenticator && method !== "authenticator" ? (
                        <Pressable onPress={() => switchMethod("authenticator")}>
                            <Text className="text-primary text-sm font-semibold">Use my authenticator app</Text>
                        </Pressable>
                    ) : null}
                    {method !== "backup" ? (
                        <Pressable onPress={() => switchMethod("backup")}>
                            <Text className="text-primary text-sm font-semibold">Use a backup code</Text>
                        </Pressable>
                    ) : null}
                    <Pressable onPress={() => router.replace("/(auth)/sign-in")}>
                        <Text variant="muted" className="text-sm">Back to sign in</Text>
                    </Pressable>
                </View>
            </ScrollView>
        </KeyboardAvoidingView>
    );
}
