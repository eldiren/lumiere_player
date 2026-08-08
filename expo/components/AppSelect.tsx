import { useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import MaterialIcons from "@react-native-vector-icons/material-icons";
import { colors } from "@/utils";

// Dropdown equivalent of the web AppSelect: the trigger is a full width field so
// stacked selects never overlap, and the list opens in a modal instead of pushing
// the layout around.
const AppSelect: React.FC<{
  label: string;
  items: { label: string; value: string }[];
  value?: string;
  className?: string;
  onChange: (value: string) => void;
}> = ({ label, items, value = "", className = "", onChange }) => {
  const [open, setOpen] = useState(false);
  const selected = items.find((i) => i.value === value);

  return (
    <View className={className}>
      <Text className="text-xs text-zinc-500 dark:text-zinc-400">{label}</Text>
      <Pressable
        className="mt-1 flex-row items-center gap-2 rounded-md border border-zinc-400 px-3 py-3 dark:border-zinc-600"
        onPress={() => setOpen(true)}>
        <Text
          numberOfLines={1}
          className={`flex-1 ${
            selected ? "text-zinc-800 dark:text-zinc-200" : "text-zinc-500 dark:text-zinc-500"
          }`}>
          {selected ? selected.label : `Select ${label.toLowerCase()}`}
        </Text>
        <MaterialIcons name="arrow-drop-down" size={20} color={colors.iconsZinc500} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable className="flex-1 justify-center bg-black/60 p-6" onPress={() => setOpen(false)}>
          <View className="max-h-96 overflow-hidden rounded-lg bg-neutral-200 dark:bg-neutral-800">
            <Text className="border-b border-zinc-300 px-4 py-3 text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
              {label}
            </Text>
            <ScrollView keyboardShouldPersistTaps="handled">
              {items.length ? (
                items.map((item) => (
                  <Pressable
                    key={item.value}
                    className="flex-row items-center gap-2 px-4 py-3"
                    onPress={() => {
                      onChange(item.value);
                      setOpen(false);
                    }}>
                    <Text numberOfLines={1} className="flex-1 text-zinc-800 dark:text-zinc-200">
                      {item.label}
                    </Text>
                    {item.value === value ? (
                      <MaterialIcons name="check" size={18} color={colors.iconsActive} />
                    ) : null}
                  </Pressable>
                ))
              ) : (
                <Text className="px-4 py-3 text-zinc-500 dark:text-zinc-400">
                  Nothing to select
                </Text>
              )}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
};

export default AppSelect;
