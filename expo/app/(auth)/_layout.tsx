import { user } from "@/components/AppProvider";
import { Redirect, Stack } from "expo-router";

const AuthLayout: React.FC = () => {
  if (user.value) return <Redirect href="/media" />;
  else return <Stack screenOptions={{ headerShown: false }} />;
};

export default AuthLayout;
