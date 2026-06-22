import { useState } from "react";
import { FlatList, Image, View, Text } from "react-native";

const AppSlider: React.FC<{ data: string[]; className: string; edit?: boolean }> = ({
  data,
  className,
  edit
}) => {
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);

  const imageSize = width * 0.6;

  return (
    <View className={` ${className}`} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <FlatList
        data={data}
        keyExtractor={(item, i) => `${i}`}
        renderItem={({ item }) =>
          width ? (
            <View style={{ width }} className="items-center">
              <Image
                source={{ uri: item }}
                style={{ width: imageSize, height: imageSize }}
                resizeMode="contain"
              />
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
