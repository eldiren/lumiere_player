import { useAppProvider, apiUrl, storageUrl } from "@/components/AppProvider";
import MaterialIcons from "@react-native-vector-icons/material-icons";
import { useState } from "react";

import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  View,
  TextInput,
  TouchableOpacity
} from "react-native";

const Preferences: React.FC = () => {
  const [localApiUrl, setLocalApiUrl] = useState(apiUrl.value);
  const [localStorageUrl, setLocalStorageUrl] = useState(storageUrl.value);

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? 64 : 0}
    >
      <ScrollView className="flex flex-grow p-6" showsVerticalScrollIndicator={false}>
        <View className={` mb-8 gap-4`}>
          <View className="relative flex flex-row">
            <TextInput
              className="flex-grow border-b-2 border-zinc-800 px-5 py-4 text-lg text-zinc-800 dark:border-b-zinc-200 dark:text-zinc-200"
              placeholder="API URL"
              placeholderTextColor="#71717a"
              value={localApiUrl}
              onChangeText={setLocalApiUrl}
              autoCapitalize="none"
            ></TextInput>
            <TouchableOpacity
              className="rounded-md px-5 py-4"
              onPress={() => (apiUrl.value = localApiUrl)}
            >
              <MaterialIcons name="save" size={24} color="#71717a" />
            </TouchableOpacity>
          </View>
          <View className="relative flex flex-row">
            <TextInput
              className="flex-grow border-b-2 border-zinc-800 px-5 py-4 text-lg text-zinc-800 dark:border-b-zinc-200 dark:text-zinc-200"
              placeholder="Storage URL"
              placeholderTextColor="#71717a"
              value={localStorageUrl}
              onChangeText={setLocalStorageUrl}
              autoCapitalize="none"
            ></TextInput>
            <TouchableOpacity
              className="rounded-md px-5 py-4"
              onPress={() => (storageUrl.value = localStorageUrl)}
            >
              <MaterialIcons name="save" size={24} color="#71717a" />
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

export default Preferences;
