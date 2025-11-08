import { TouchableOpacity, View, Text, TextInput } from "react-native";
import MaterialIcons from "@react-native-vector-icons/material-icons";
import { colors } from "@/utils";
import { useEffect, useRef, useState } from "react";

const Tags: React.FC<{
  label?: string;
  tags?: string[];
  maxTags?: number;
  onTags?: (tags: string[]) => void;
  placeholder?: string;
  onlyUnique?: boolean;
  minChars?: number;
  autoComplete?: string[];
  onlyAutocomplete?: boolean;
}> = ({
  label = "",
  tags = [],
  placeholder = "Add Tags",
  onlyUnique,
  autoComplete,
  onlyAutocomplete,
  minChars = 1,
  maxTags,
  onTags
}) => {
  const [currentTags, setCurrentTags] = useState(tags);
  const [inputText, setInputText] = useState("");
  const [inputReadOnly, setInputReadOnly] = useState(false);
  const [inputPlaceholder, setInputPlaceholder] = useState(placeholder);

  const handleAddTag = () => {
    if (inputText == "") return;
    if (maxTags && currentTags.length === maxTags) {
      setInputText("");
      return;
    }
    if (onlyUnique && currentTags.includes(inputText)) {
      setInputText("");
      return;
    }

    let cTags = [...currentTags, inputText];

    if (maxTags && cTags.length === maxTags) {
      setInputPlaceholder("");
      setInputReadOnly(true);
    }

    onTags?.(cTags);
    setCurrentTags(cTags);
    setInputText("");
  };

  const handleRemoveTag = (tagToRemove: string) => {
    const newTags = currentTags.filter((tag) => tag !== tagToRemove);

    if (maxTags && newTags.length < maxTags) {
      setInputPlaceholder(placeholder);
      setInputReadOnly(false);
    }

    setCurrentTags(newTags);
    onTags?.(newTags);
  };

  return (
    <View className={styles.container}>
      <Text className={styles.label}>{label}</Text>
      <View className={styles.input_container}>
        {currentTags.map((tag) => (
          <View className={styles.toast_container} key={tag}>
            <Text className={styles.toast_title}>{tag}</Text>
            <TouchableOpacity onPress={() => handleRemoveTag(tag)}>
              <MaterialIcons name="close" size={16} color={colors.iconsZinc500} />
            </TouchableOpacity>
          </View>
        ))}
        <TextInput
          className={styles.input_style}
          value={inputText}
          onChangeText={setInputText}
          placeholder={inputPlaceholder}
          onSubmitEditing={handleAddTag}
          readOnly={inputReadOnly}
        />
      </View>
    </View>
  );
};

const styles = {
  container: "flex w-full",
  label: "text-zinc-800 dark:text-zinc-200",
  input_container: "p-2 rounded-sm flex flex-row gap-2 w-full flex-wrap",
  input_style: "flex-1 text-lg text-zinc-800 dark:text-zinc-200",
  toast_container: "bg-zinc-200 dark:bg-zinc-800 rounded-full flex flex-row items-center gap-2 p-2",
  toast_title: "text-zinc-800 dark:text-zinc-200"
};

export default Tags;
