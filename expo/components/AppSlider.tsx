import { FlatList, Image, View, Text } from "react-native";

const AppSlider: React.FC<{ data: string[]; className: string; edit?: boolean }> = ({
  data,
  className,
  edit
}) => {
  return (
    <View className={` ${className}`}>
      <FlatList
        data={data}
        renderItem={({ item, index }) => (
          <Image
            key={index}
            source={{
              uri: item
            }}
            className="h-40 w-40"
            resizeMode="contain"
          />
        )}
        ListEmptyComponent={
          <Text className=" text-lg text-zinc-800 dark:text-zinc-200">No Artwork</Text>
        }
        horizontal
        showsHorizontalScrollIndicator={false}
        pagingEnabled
      />
    </View>
  );
};

export default AppSlider;
