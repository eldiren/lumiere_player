import MaterialIcons from "@react-native-vector-icons/material-icons";
import { useState } from "react";
import { Alert } from "react-native";
import Toast from "react-native-toast-message";
import { useFetchGraphQL } from "@/hooks/useFetchGraphQL";
import { useAppProvider } from "@/components/AppProvider";
import { colors } from "@/utils";
import { Checkbox } from "expo-checkbox";

import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  View,
  Text,
  TextInput,
  TouchableOpacity
} from "react-native";

const Preferences: React.FC = () => {
  const { apiUrl, setApiUrl } = useFetchGraphQL();
  const { listenBrainzToken, setListenBrainzToken, showAdultContent, setShowAdultContent } =
    useFetchGraphQL();
  const { clearDatabase } = useAppProvider();
  const [localApiUrl, setLocalApiUrl] = useState(apiUrl);
  const [localListenBrainzToken, setLocalListenBrainzToken] = useState(listenBrainzToken);

  const confirmClearStore = () => {
    Alert.alert(
      "Clear local store",
      "This removes all media, playlists and pending changes cached on this device. Your account is not affected.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clear",
          style: "destructive",
          onPress: () => {
            clearDatabase();
            Toast.show({
              type: "success",
              text1: "Local store cleared",
              topOffset: 160
            });
          }
        }
      ]
    );
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? 64 : 0}>
      <ScrollView className="flex flex-grow p-6" showsVerticalScrollIndicator={false}>
        <View className={` mb-8 gap-4`}>
          <View className="relative flex flex-row">
            <TextInput
              className="flex-1 border-b-2 border-zinc-800 px-5 py-4 text-lg text-zinc-800 dark:border-b-zinc-200 dark:text-zinc-200"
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
              className="flex-1 border-b-2 border-zinc-800 px-5 py-4 text-lg text-zinc-800 dark:border-b-zinc-200 dark:text-zinc-200"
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
          <View className="flex flex-row items-center gap-3 px-5 py-2">
            <Checkbox
              value={showAdultContent}
              onValueChange={setShowAdultContent}
              color={showAdultContent ? colors.iconsActive : undefined}
            />
            <Text className="flex-1 text-lg text-zinc-800 dark:text-zinc-200">
              Show adult content in search
            </Text>
          </View>
          <TouchableOpacity
            className="mt-4 flex flex-row items-center justify-center gap-2 rounded-md border border-red-400 px-5 py-4"
            onPress={confirmClearStore}>
            <MaterialIcons name="delete-outline" size={24} color={colors.iconsRed400} />
            <Text className="text-lg font-bold text-red-400">Clear local store</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

export default Preferences;
