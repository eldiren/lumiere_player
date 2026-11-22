import { useState } from "react";
import { FlatList, Image, View, Text, TouchableOpacity } from "react-native";
import MaterialIcons from "@react-native-vector-icons/material-icons";
import { authSource, colors } from "@/utils";

const AppSlider: React.FC<{
  data: string[];
  className: string;
  edit?: boolean;
  onDelete?: (index: number) => void;
}> = ({ data, className, edit, onDelete }) => {
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);

  const imageSize = width * 0.6;

  return (
    <View className={` ${className}`} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <FlatList
        data={data}
        extraData={edit}
        keyExtractor={(item, i) => `${i}`}
        renderItem={({ item, index: itemIdx }) =>
          width ? (
            <View style={{ width }} className="items-center">
              <View style={{ width: imageSize, height: imageSize }}>
                <Image
                  source={authSource(item)}
                  style={{ width: imageSize, height: imageSize }}
                  resizeMode="contain"
                />
                {edit && onDelete ? (
                  <TouchableOpacity
                    className="absolute right-0 top-0 h-9 w-9 items-center justify-center rounded-full bg-black/60"
                    onPress={() => {
                      // Keep the visible page inside the shrunken list.
                      setIndex((cur) => (cur > data.length - 2 && data.length > 1 ? cur - 1 : cur));
                      onDelete(itemIdx);
                    }}>
                    <MaterialIcons name="delete" size={20} color={colors.textDarkZinc200} />
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          ) : null
        }
        ListEmptyComponent={
          <Text className=" text-lg text-zinc-800 dark:text-zinc-200">No Artwork</Text>
        }
        horizontal
        showsHorizontalScrollIndicator={false}
        pagingEnabled
        onMomentumScrollEnd={(e) =>
          width && setIndex(Math.round(e.nativeEvent.contentOffset.x / width))
        }
      />
      {data.length > 1 && (
        <View className="mt-2 flex-row justify-center gap-1.5">
          {data.map((_, i) => (
            <View
              key={i}
              className={`h-2 w-2 rounded-full ${
                i === index ? "bg-zinc-800 dark:bg-zinc-200" : "bg-zinc-400 dark:bg-zinc-600"
              }`}
            />
          ))}
        </View>
      )}
    </View>
  );
};

export default AppSlider;
