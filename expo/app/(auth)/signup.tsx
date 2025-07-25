import { useState } from "react";
import { useAppProvider } from "@/components/AppProvider";
import MaterialIcons from "@react-native-vector-icons/material-icons";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  Image,
  Dimensions
} from "react-native";

const SignUp: React.FC = () => {
  const [username, setUserName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasword, setShowPasword] = useState(false);

  const context = useAppProvider();
  const insets = useSafeAreaInsets();
  const emailregx: RegExp = /^[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+$/;
  const { height } = Dimensions.get("window");

  const handleSignUpUser = () => {
    if (!username || !password || !confirmPassword)
      Alert.alert("Please enter username/email and password");

    if (emailregx.test(username)) context.signUp(username, "", password, confirmPassword);
    else context.signUp("", username, password, confirmPassword);
  };

  return (
    <View
      className="flex flex-1 justify-center bg-neutral-200 dark:bg-neutral-900"
      style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
    >
      <TouchableOpacity className="self-end p-4" onPress={() => router.navigate("/preferences")}>
        <MaterialIcons name="settings" size={24} color="#71717a" />
      </TouchableOpacity>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 64 : 0}
      >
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
                placeholderTextColor="#71717a"
                value={username}
                onChangeText={setUserName}
                keyboardType="email-address"
                autoCapitalize="none"
              ></TextInput>
            </View>
            <View className="relative">
              <TextInput
                className="border-b-2 border-zinc-800 px-5 py-4 text-lg text-zinc-800 dark:border-b-zinc-200 dark:text-zinc-200"
                placeholder="Password"
                placeholderTextColor="#71717a"
                secureTextEntry={!showPasword}
                value={password}
                onChangeText={setPassword}
              ></TextInput>
              <TouchableOpacity
                className="absolute right-4 top-4 p-1"
                onPress={() => setShowPasword(!showPasword)}
              >
                <MaterialIcons
                  name={showPasword ? "visibility" : "visibility-off"}
                  size={24}
                  color="#71717a"
                />
              </TouchableOpacity>
            </View>
            <View className="relative">
              <TextInput
                className="border-b-2 border-zinc-800 px-5 py-4 text-lg text-zinc-800 dark:border-b-zinc-200 dark:text-zinc-200"
                placeholder="Password"
                placeholderTextColor="#71717a"
                secureTextEntry={!showPasword}
                value={confirmPassword}
                onChangeText={setConfirmPassword}
              ></TextInput>
              <TouchableOpacity
                className="absolute right-4 top-4 p-1"
                onPress={() => setShowPasword(!showPasword)}
              >
                <MaterialIcons
                  name={showPasword ? "visibility" : "visibility-off"}
                  size={24}
                  color="#71717a"
                />
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              className="rounded-md bg-zinc-800 px-5 py-4 dark:bg-zinc-200"
              onPress={handleSignUpUser}
            >
              <Text className="text-center text-lg font-bold text-zinc-200 dark:text-zinc-800">
                Login
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
};

export default SignUp;
