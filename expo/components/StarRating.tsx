import { TouchableOpacity, View } from "react-native";
import MaterialIcons from "@react-native-vector-icons/material-icons";

const StarRating: React.FC<{
  value: number;
  activeColor?: string;
  inactiveColor?: string;
  onChange: (newRating: number) => void;
  className?: string;
}> = ({ value, activeColor = "#ff9800", inactiveColor = "#000", className = "", onChange }) => {
  return (
    <View className={`flex w-fit flex-row ${className}`}>
      {[...Array(5)].map((_, idx) => (
        <TouchableOpacity key={idx} onPress={() => onChange(idx + 1)}>
          <MaterialIcons
            name="star"
            size={40}
            color={idx < value ? `${activeColor}` : `${inactiveColor}`}
          />
        </TouchableOpacity>
      ))}
    </View>
  );
};

export default StarRating;
