import MaterialIcons from "@react-native-vector-icons/material-icons";
import { useState } from "react";
import Toast from "react-native-toast-message";
import { useFetchGraphQL } from "@/hooks/useFetchGraphQL";
import { colors } from "@/utils";

import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  View,
  TextInput,
  TouchableOpacity
} from "react-native";

const Preferences: React.FC = () => {
  const { apiUrl, setApiUrl } = useFetchGraphQL();
  const { listenBrainzToken, setListenBrainzToken } = useFetchGraphQL();
  const [localApiUrl, setLocalApiUrl] = useState(apiUrl);
  const [localListenBrainzToken, setLocalListenBrainzToken] = useState(listenBrainzToken);

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? 64 : 0}>
      <ScrollView className="flex flex-grow p-6" showsVerticalScrollIndicator={false}>
        <View className={` mb-8 gap-4`}>
          <View className="relative flex flex-row">
            <TextInput
              className="flex-grow border-b-2 border-zinc-800 px-5 py-4 text-lg text-zinc-800 dark:border-b-zinc-200 dark:text-zinc-200"
              placeholder="API URL"
              placeholderTextColor={colors.iconsZinc500}
              value={localApiUrl}
              onChangeText={setLocalApiUrl}
              autoCapitalize="none"></TextInput>
            <TouchableOpacity
              className="rounded-md px-5 py-4"
              onPress={() => {
                setApiUrl(localApiUrl);
                Toast.show({
                  type: "success",
                  text1: "API URL updated",
                  topOffset: 160
                });
              }}>
              <MaterialIcons name="save" size={24} color={colors.iconsZinc500} />
            </TouchableOpacity>
          </View>
          <View className="relative flex flex-row">
            <TextInput
              className="flex-grow border-b-2 border-zinc-800 px-5 py-4 text-lg text-zinc-800 dark:border-b-zinc-200 dark:text-zinc-200"
              placeholder="ListenBrainz Token"
              placeholderTextColor={colors.iconsZinc500}
              value={localListenBrainzToken}
              onChangeText={setLocalListenBrainzToken}
              autoCapitalize="none"></TextInput>
            <TouchableOpacity
              className="rounded-md px-5 py-4"
              onPress={() => {
                setListenBrainzToken(localListenBrainzToken);
                Toast.show({
                  type: "success",
                  text1: "ListenBrainz Token updated",
                  topOffset: 160
                });
              }}>
              <MaterialIcons name="save" size={24} color={colors.iconsZinc500} />
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

export default Preferences;
