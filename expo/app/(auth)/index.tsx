import { useState } from "react";
import { useAuthStore } from "@/hooks/useAuthStore";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import MaterialIcons from "@react-native-vector-icons/material-icons";
import { Link, router } from "expo-router";
import { colors } from "@/utils";
import Toast from "react-native-toast-message";
import { AuthInput } from "@/interfaces/types";

import {
  Text,
  KeyboardAvoidingView,
  TextInput,
  View,
  Platform,
  ScrollView,
  Dimensions,
  Image,
  TouchableOpacity,
  ActivityIndicator
} from "react-native";

const Login: React.FC = () => {
  const { height } = Dimensions.get("window");
  const [username, setUserName] = useState("");
  const [password, setPassword] = useState("");
  const [showPasword, setShowPasword] = useState(false);
  const insets = useSafeAreaInsets();
  const { signIn, loading } = useAuthStore();

  const emailregx: RegExp = /^[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+$/;

  const handleLoginUser = () => {
    let inputValues: AuthInput = {} as AuthInput;

    emailregx.test(username)
      ? (inputValues["email"] = username)
      : (inputValues["username"] = username);
    inputValues["password"] = password;

    signIn(inputValues)
      .then(() => {
        setUserName("");
        setPassword("");
      })
      .catch((err) => {
        const vErrs = JSON.parse(err.message) as AuthInput & { general: string };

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
                placeholder="Email or username"
                placeholderTextColor={colors.iconsZinc500}
                value={username}
                onChangeText={setUserName}
                keyboardType="email-address"
                textContentType="username"
                autoComplete="username"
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
                textContentType="password"
                autoComplete="password"></TextInput>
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

            <TouchableOpacity
              className="rounded-md bg-zinc-800 px-5 py-4 dark:bg-zinc-200"
              onPress={handleLoginUser}>
              <Text className="text-center text-lg font-bold text-zinc-200 dark:text-zinc-800">
                Login
              </Text>
            </TouchableOpacity>
            <Link href="/signup" className="rounded-md bg-cyan-500 px-5 py-4 dark:bg-cyan-300">
              <Text className="text-center text-lg font-bold text-zinc-200 dark:text-zinc-800">
                Sign Up
              </Text>
            </Link>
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

export default Login;
