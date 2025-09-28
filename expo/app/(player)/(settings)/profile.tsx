import { TouchableHighlight, Text, View } from "react-native";
import { router } from "expo-router";
import { useAuthStore } from "@/hooks/useAuthStore";

const Profile: React.FC = () => {
  const { logout } = useAuthStore();
  return (
    <View className="flex flex-1 justify-center bg-neutral-200 dark:bg-neutral-900">
      <TouchableHighlight onPress={() => router.push("/preferences")}>
        <View className="p-4">
          <Text className="text-zinc-800 dark:text-zinc-200">Preferences</Text>
        </View>
      </TouchableHighlight>
      <TouchableHighlight onPress={() => logout()}>
        <View className="p-4">
          <Text className="text-red-400">Logout</Text>
        </View>
      </TouchableHighlight>
    </View>
  );
};
export default Profile;
