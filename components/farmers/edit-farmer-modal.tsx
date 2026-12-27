import { BottomSheetModal } from "@/components/ui/bottom-sheet-modal";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { trpc } from "@/lib/trpc";
import { Hash, MapPin, Phone, User, X } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { ScrollView, TextInput, View } from "react-native";
import { toast } from "sonner-native";

interface EditFarmerModalProps {
    farmer: {
        id: string;
        name: string;
        location?: string | null;
        mobile?: string | null;
        code?: string | null;
        organizationId: string;
    };
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSuccess?: () => void;
}

export function EditFarmerModal({
    farmer,
    open,
    onOpenChange,
    onSuccess,
}: EditFarmerModalProps) {
    const [name, setName] = useState(farmer.name);
    const [location, setLocation] = useState(farmer.location || "");
    const [mobile, setMobile] = useState(farmer.mobile || "");
    const [code, setCode] = useState(farmer.code || "");
    const utils = trpc.useUtils();

    const nameRef = useRef<TextInput>(null);
    const locationRef = useRef<TextInput>(null);
    const mobileRef = useRef<TextInput>(null);
    const codeRef = useRef<TextInput>(null);

    useEffect(() => {
        if (open) {
            setName(farmer.name);
            setLocation(farmer.location || "");
            setMobile(farmer.mobile || "");
            setCode(farmer.code || "");
        }
    }, [open, farmer]);

    const mutation = trpc.officer.farmers.updateProfile.useMutation({
        onSuccess: () => {
            utils.officer.money.invalidate();
            onOpenChange(false);
            onSuccess?.();
        },
        onError: (err: any) => {
            toast.error(err.message);
        },
    });

    const handleSubmit = () => {
        if (name.length < 2) {
            toast.error("Name must be at least 2 characters");
            return;
        }
        mutation.mutate({
            id: farmer.id,
            name: name.toUpperCase(),
            orgId: farmer.organizationId,
            location: location || null,
            mobile: mobile || null,
            // Only send code when edited, so screens that don't load it never clear it.
            ...(code.trim() !== (farmer.code ?? "") ? { code: code.trim() || null } : {}),
        });
    };

    return (
        <BottomSheetModal open={open} onOpenChange={onOpenChange}>
            {/* Header */}
            <View className="p-6 pb-2 flex-row justify-between items-center border-b border-border/50">
                <View className="flex-row items-center gap-3">
                    <View className="w-10 h-10 rounded-full bg-primary/10 items-center justify-center">
                        <Icon as={User} size={20} className="text-primary" />
                    </View>
                    <View>
                        <Text className="text-xl font-bold text-foreground">Edit Profile</Text>
                        <Text className="text-xs text-muted-foreground mt-0.5">
                            Update farmer information
                        </Text>
                    </View>
                </View>
                <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full" onPress={() => onOpenChange(false)}>
                    <Icon as={X} size={18} className="text-muted-foreground" />
                </Button>
            </View>

            {/* Form */}
            <ScrollView className="p-6 space-y-6" bounces={false} keyboardShouldPersistTaps="handled">
                <View className="gap-2 mb-2">
                    <Text className="text-sm font-bold text-foreground ml-1">Full Name</Text>
                    <Input
                        ref={nameRef}
                        placeholder="Farmer Name"
                        value={name}
                        onChangeText={setName}
                        className="h-12 bg-muted/30 border-border/50"
                        returnKeyType="next"
                        onSubmitEditing={() => locationRef.current?.focus()}
                    />
                </View>

                <View className="gap-2 mb-2">
                    <View className="flex-row items-center gap-1 ml-1">
                        <Icon as={MapPin} size={14} className="text-muted-foreground" />
                        <Text className="text-sm font-bold text-foreground">Location</Text>
                    </View>
                    <Input
                        ref={locationRef}
                        placeholder="Village, Upazila"
                        value={location}
                        onChangeText={setLocation}
                        className="h-12 bg-muted/30 border-border/50"
                        returnKeyType="next"
                        onSubmitEditing={() => mobileRef.current?.focus()}
                    />
                </View>


                <View className="gap-2">
                    <View className="flex-row items-center gap-1 ml-1">
                        <Icon as={Phone} size={14} className="text-muted-foreground" />
                        <Text className="text-sm font-bold text-foreground">Mobile Number</Text>
                    </View>
                    <Input
                        ref={mobileRef}
                        placeholder="017XXXXXXXX"
                        keyboardType="phone-pad"
                        value={mobile}
                        onChangeText={setMobile}
                        className="h-12 bg-muted/30 border-border/50"
                        returnKeyType="next"
                        onSubmitEditing={() => codeRef.current?.focus()}
                    />
                    <Text className="text-[10px] text-muted-foreground ml-1">
                        Format: 013XXXXXXXX to 019XXXXXXXX
                    </Text>
                </View>

                <View className="gap-2 mt-6">
                    <View className="flex-row items-center gap-1 ml-1">
                        <Icon as={Hash} size={14} className="text-muted-foreground" />
                        <Text className="text-sm font-bold text-foreground">Farmer code</Text>
                    </View>
                    <Input
                        ref={codeRef}
                        placeholder="e.g. 3014 (leave empty if none)"
                        value={code}
                        onChangeText={setCode}
                        autoCapitalize="characters"
                        className="h-12 bg-muted/30 border-border/50"
                        returnKeyType="done"
                        onSubmitEditing={handleSubmit}
                    />
                </View>



                <View className="flex-row gap-3 pt-6 pb-6">
                    <Button
                        variant="outline"
                        className="flex-1 h-12 rounded-xl"
                        onPress={() => onOpenChange(false)}
                    >
                        <Text className="font-bold">Cancel</Text>
                    </Button>
                    <Button
                        className="flex-1 h-12 bg-primary rounded-xl shadow-none"
                        onPress={handleSubmit}
                        disabled={mutation.isPending}
                    >
                        <Text className="text-primary-foreground font-bold">
                            {mutation.isPending ? "Saving..." : "Save Changes"}
                        </Text>
                    </Button>
                </View>
            </ScrollView>
        </BottomSheetModal>
    );
}
