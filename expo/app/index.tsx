import { user } from "@/components/AppProvider";
import { Redirect } from "expo-router";

const Index = () => {
  if (user.value) return <Redirect href="/media" />;
  else return <Redirect href="/login" />;
};

export default Index;
