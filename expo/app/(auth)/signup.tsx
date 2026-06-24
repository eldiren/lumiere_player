import { useState } from "react";
import { useAuthStore } from "@/hooks/useAuthStore";
import MaterialIcons from "@react-native-vector-icons/material-icons";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors } from "@/utils";
import { RegisterInput } from "@/interfaces/types";
import Toast from "react-native-toast-message";

import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  Image,
  Dimensions,
  ActivityIndicator
} from "react-native";

const SignUp: React.FC = () => {
  const [username, setUserName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasword, setShowPasword] = useState(false);
  const [showConfirmPasword, setShowConfirmPasword] = useState(false);

  const { user, signUp, loading } = useAuthStore();
  const insets = useSafeAreaInsets();
  const { height } = Dimensions.get("window");

  const handleSignUpUser = () => {
    signUp({
      username,
      email,
      password,
      confirmPassword
    })
      .then(() => {})
      .catch((err) => {
        console.log(err);
        const vErrs = JSON.parse(err.message) as RegisterInput & { general: string };

        Object.entries(vErrs).forEach(([k, v]) =>
          Toast.show({
            type: "error",
            text1: `${k}: ${v}`,
            topOffset: 160,
            text1Style: { color: "black" }
          })
        );
      });
  };

  return (
    <View
      className="flex flex-1 justify-center bg-neutral-200 dark:bg-neutral-900"
      style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <TouchableOpacity className="self-end p-4" onPress={() => router.navigate("/preferences")}>
        <MaterialIcons name="settings" size={24} color={colors.iconsZinc500} />
      </TouchableOpacity>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 64 : 0}>
        <ScrollView className="flex flex-grow p-6" showsVerticalScrollIndicator={false}>
          <View className={`h-[${height * 0.3}px] mb-8 items-center justify-center`}>
            <Image
              source={require("@/assets/images/icon.png")}
              className="h-40 w-40 object-contain"
            />
          </View>
          <View className={`h-[${height * 0.3}px] mb-8 gap-4`}>
            <View className="relative">
              <TextInput
                className="border-b-2 border-zinc-800 px-5 py-4 text-lg text-zinc-800 dark:border-b-zinc-200 dark:text-zinc-200"
                placeholder="Username"
                placeholderTextColor={colors.iconsZinc500}
                value={username}
                onChangeText={setUserName}
                textContentType="username"
                autoComplete="username"
                autoCapitalize="none"></TextInput>
            </View>
            <View className="relative">
              <TextInput
                className="border-b-2 border-zinc-800 px-5 py-4 text-lg text-zinc-800 dark:border-b-zinc-200 dark:text-zinc-200"
                placeholder="Email"
                placeholderTextColor={colors.iconsZinc500}
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                textContentType="emailAddress"
                autoComplete="email"
                autoCapitalize="none"></TextInput>
            </View>
            <View className="relative">
              <TextInput
                className="border-b-2 border-zinc-800 px-5 py-4 text-lg text-zinc-800 dark:border-b-zinc-200 dark:text-zinc-200"
                placeholder="Password"
                placeholderTextColor={colors.iconsZinc500}
                secureTextEntry={!showPasword}
                value={password}
                onChangeText={setPassword}
                textContentType="newPassword"
                autoComplete="new-password"></TextInput>
              <TouchableOpacity
                className="absolute right-4 top-4 p-1"
                onPress={() => setShowPasword(!showPasword)}>
                <MaterialIcons
                  name={showPasword ? "visibility" : "visibility-off"}
                  size={24}
                  color={colors.iconsZinc500}
                />
              </TouchableOpacity>
            </View>
            <View className="relative">
              <TextInput
                className="border-b-2 border-zinc-800 px-5 py-4 text-lg text-zinc-800 dark:border-b-zinc-200 dark:text-zinc-200"
                placeholder="Confirm Password"
                placeholderTextColor={colors.iconsZinc500}
                secureTextEntry={!showConfirmPasword}
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                textContentType="newPassword"
                autoComplete="new-password"></TextInput>
              <TouchableOpacity
                className="absolute right-4 top-4 p-1"
                onPress={() => setShowConfirmPasword(!showConfirmPasword)}>
                <MaterialIcons
                  name={showConfirmPasword ? "visibility" : "visibility-off"}
                  size={24}
                  color={colors.iconsZinc500}
                />
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              className="rounded-md bg-zinc-800 px-5 py-4 dark:bg-zinc-200"
              onPress={handleSignUpUser}>
              <Text className="text-center text-lg font-bold text-zinc-200 dark:text-zinc-800">
                Login
              </Text>
            </TouchableOpacity>
          </View>
          {loading && (
            <View className="flex items-center justify-center">
              <ActivityIndicator size="large" color={colors.iconsZinc500} />
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
};

export default SignUp;
