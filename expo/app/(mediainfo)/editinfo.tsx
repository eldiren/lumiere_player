import { useAppProvider } from "@/components/AppProvider";
import DismissPlayerSymbol from "@/components/DismissPlayerSymbol";
import { colors } from "@/utils";
import Separator from "@/components/Separator";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import MaterialIcons from "@react-native-vector-icons/material-icons";
import { ReactNode, useEffect, useState } from "react";
import { useStore } from "@/components/AppStore";
import { useAuthStore } from "@/hooks/useAuthStore";
import { Checkbox } from "expo-checkbox";
import Tags from "@/components/Tags";
import AppSlider from "@/components/AppSlider";
import { Picker } from "@react-native-picker/picker";

import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  TextInput
} from "react-native";

import {
  CollectionPositionType,
  MediaArt,
  MediaType,
  MediaUpdateInput,
  MediaUpdateType,
  Role
} from "@/interfaces/types";

const MediaEditInfo: React.FC = () => {
  const insets = useSafeAreaInsets();
  const { editMedia } = useAppProvider();
  const [collectionSelect, setCollectionSelect] = useState("");
  const [collectionPosition, setCollectionPosition] = useState("");
  const [userSelect, setUserSelect] = useState("");
  const [recursive, setRecursive] = useState(false);
  const [newPermissions, setNewPermissions] = useState<string[]>([]);
  const [newMetadataName, setNewMetadataName] = useState("");
  const [artList, setArtList] = useState<MediaArt[]>([]);
  const [formValues, setFormValues] = useState<{ [index: string]: MediaUpdateInput }>({});
  const { user } = useAuthStore();
  const frozenMeta = ["location", "playDate", "playCount", "size", "totalTime", "kind"];

  const {
    data: collections,
    addCollection,
    deleteCollection,
    updateMedia,
    setPermissions,
    getUsers,
    getCollections,
    loading,
    refreshing,
    usersList
  } = useStore();

  useEffect(() => {
    getUsers();
    getCollections();

    if (editMedia.length && editMedia[0]._id) {
      setArtList(
        editMedia[0].artwork.map((a) => ({
          fileName: a,
          file: null,
          fileData: "",
          edit: MediaUpdateType.Unchanged
        }))
      );

      let newFormValues: { [index: string]: MediaUpdateInput } = {};

      newFormValues["tags"] = {
        name: "tags",
        value: editMedia[0].tags,
        edit: MediaUpdateType.Unchanged
      };

      newFormValues["name"] = {
        name: "name",
        value: editMedia[0].name,
        edit: MediaUpdateType.Unchanged
      };

      newFormValues["description"] = {
        name: "description",
        value: editMedia[0].description,
        edit: MediaUpdateType.Unchanged
      };

      for (let idx = 0; idx < editMedia[0].metadata.length; idx++) {
        const m = editMedia[0].metadata[idx];
        newFormValues[m.name] = {
          name: m.name,
          value: m.value,
          edit: MediaUpdateType.Unchanged
        };
      }

      setFormValues(newFormValues);
    }
  }, []);

  const handleInputChange = (name: string, value: any) => {
    let newFormValues = { ...formValues };
    if (!(newFormValues[name].edit === MediaUpdateType.Add))
      newFormValues[name].edit = MediaUpdateType.Edit;

    newFormValues[name].value = value;
    setFormValues(newFormValues);
  };

  const handleInputDelete = (name: string) => {
    const dataIdx = editMedia[0].metadata.findIndex((m) => m.name === name);

    if (dataIdx === -1) {
      const nValues = { ...formValues };
      delete nValues[name];
      setFormValues(nValues);
    } else {
      const nValues = { ...formValues };
      nValues[name].edit =
        nValues[name].edit === MediaUpdateType.Delete
          ? MediaUpdateType.Edit
          : MediaUpdateType.Delete;

      setFormValues(nValues);
    }
  };

  const handleCollectionAdd = () => {
    addCollection({
      collectionID: collectionSelect,
      mediaID: editMedia.map((m) => m._id),
      position: Number(collectionPosition)
    });
  };

  const handleCollectionDelete = (id: string) => {
    deleteCollection({
      mediaID: editMedia.map((m) => m._id),
      collectionID: id
    });
  };

  const handleSetPermissions = () => {
    setPermissions({
      principleID: userSelect,
      mediaID: editMedia.map((m) => m._id),
      recursive: recursive,
      roles: newPermissions.map((p) => {
        switch (p) {
          case "admin":
            return Role.ADMIN;
          case "edit":
            return Role.EDIT;
          case "read":
            return Role.READ;
          default:
            return Role.READ;
        }
      })
    });
  };

  const handleInputAdd = () => {
    const nemName =
      newMetadataName.charAt(0) === "@" ? newMetadataName.substring(1) : newMetadataName;

    let nValues = { ...formValues };
    if (!nValues[nemName]) {
      nValues[nemName] = {
        name: nemName,
        value: newMetadataName.charAt(0) === "@" ? [] : "",
        edit: MediaUpdateType.Add
      };
    }

    setNewMetadataName("");
    setFormValues(nValues);
  };

  const editSubmit = () => {
    const updates = Object.entries(formValues)
      .map((m) => m[1])
      .filter((m) => m.edit !== MediaUpdateType.Unchanged);

    if (artList.length !== editMedia[0].artwork.length) {
      updates.push({
        name: "artwork",
        edit: MediaUpdateType.Edit,
        value: artList.reduce((acc, cval) => {
          if (cval.edit === MediaUpdateType.Unchanged) {
            let fName = cval.fileName.split("/artwork/").slice(-1)[0];
            acc.push(`/artwork/${fName}`);
          }

          return acc;
        }, [] as string[])
      });
    }

    updateMedia({
      mediaID: editMedia.map((m) => m._id),
      updates
    });
  };

  const generateMeta = () => {
    {
      return Object.entries(formValues).map((m) => {
        let mInput: ReactNode;

        if (Array.isArray(m[1].value))
          mInput = (
            <View className="flex flex-1 flex-col">
              <Text className={styles.metaName}>{m[1].name}</Text>
              <Tags
                tags={m[1].value}
                onTags={(tags) => {
                  handleInputChange(m[1].name, tags);
                }}
                onlyUnique
                placeholder={`Add ${m[1].name}`}
                minChars={3}
              />
            </View>
          );
        else if (m[1].name === "description")
          mInput = (
            <View className="flex w-full flex-col">
              <Text className={styles.metaName}>{m[1].name}</Text>
              <TextInput
                className="rounded-md border-2 border-zinc-800 p-2 text-zinc-800 dark:text-zinc-200"
                multiline
                value={m[1].value}
                onChangeText={(val) => handleInputChange(m[1].name, val)}
                onSubmitEditing={(e) => handleInputChange(m[1].name, e.nativeEvent.text)}
                editable={!frozenMeta.includes(m[1].name)}
              />
            </View>
          );
        else
          mInput = (
            <View className="flex flex-1 flex-col">
              <Text
                className={`text-base font-normal ${
                  frozenMeta.includes(m[1].name) ? "text-zinc-500" : "dark:text-zinc-400"
                }`}>
                {m[1].name}
              </Text>
              <TextInput
                className={`${styles.input} ${
                  frozenMeta.includes(m[1].name)
                    ? "text-zinc-500 dark:text-zinc-500"
                    : "text-black dark:text-zinc-200"
                } ${m[1].edit === MediaUpdateType.Delete ? "line-through" : "no-underline"}`}
                keyboardType={typeof m[1].value === "string" ? "default" : "numeric"}
                value={typeof m[1].value === "string" ? m[1].value : m[1].value.toString()}
                onChangeText={(val) => handleInputChange(m[1].name, val)}
                onSubmitEditing={(e) => handleInputChange(m[1].name, e.nativeEvent.text)}
                editable={!frozenMeta.includes(m[1].name)}
              />
            </View>
          );

        return (
          <View className={styles.metaContainer} key={m[1].name}>
            {mInput}
            {!["name", "tags", "description", "artwork", ...frozenMeta].includes(m[1].name) ? (
              <TouchableOpacity
                className="flex h-8 w-8 items-center justify-center rounded-full p-2"
                onPress={() => {
                  handleInputDelete(m[1].name);
                }}>
                <MaterialIcons
                  name={m[1].edit === MediaUpdateType.Delete ? "restore_from_trash" : "delete"}
                  size={16}
                  color={colors.iconsZinc500}
                />
              </TouchableOpacity>
            ) : null}
          </View>
        );
      });
    }
  };

  return (
    <View
      className="flex flex-1 bg-neutral-200 p-4 dark:bg-neutral-900"
      style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <DismissPlayerSymbol />
      <View className="mt-8 flex-1">
        <Text className="py-2.5 text-xl font-bold text-zinc-800 dark:text-zinc-200">
          Editing {editMedia[0].name}
        </Text>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          className="flex-1">
          <ScrollView>
            <View className={styles.marginContainer}>
              <Text className="text-xs text-zinc-400">Collections</Text>
              {editMedia[0].parents.length > 0 ? (
                editMedia[0].parents
                  .filter((p) => p.parent.mediaType === MediaType.ALBUM)
                  .map((p) => (
                    <View className="flex flex-row items-center" key={p.parent.name}>
                      <Text className="text-zinc-800 dark:text-zinc-200">{p.parent.name}</Text>
                      <TouchableOpacity
                        className="flex h-8 w-8 items-center justify-center rounded-full p-2"
                        onPress={() => handleCollectionDelete(p.parent._id)}>
                        <MaterialIcons name="delete" size={16} color={colors.iconsZinc500} />
                      </TouchableOpacity>
                    </View>
                  ))
              ) : (
                <Text className="text-zinc-800 dark:text-zinc-200">Not in a Collection</Text>
              )}
            </View>
            <Separator />
            <View className="marginContainer">
              <Text className="py-2 text-xs text-zinc-400">Add to Collection</Text>
              <View className="flex flex-row items-center gap-2">
                <Picker
                  style={{ width: "66%" }}
                  selectedValue={collectionSelect}
                  onValueChange={(val) => setCollectionSelect(val)}>
                  {collections.map((c) => (
                    <Picker.Item label={c.name} value={c._id} key={c._id} />
                  ))}
                </Picker>
                <Picker
                  style={{ width: "33%" }}
                  selectedValue={collectionPosition}
                  onValueChange={(val) => setCollectionPosition(val)}>
                  <Picker.Item value={CollectionPositionType.Front.toString()} label="Front" />
                  <Picker.Item value={CollectionPositionType.Back.toString()} label="Back" />
                </Picker>
                <TouchableOpacity
                  className="flex h-8 w-8 items-center justify-center rounded-full p-2"
                  onPress={handleCollectionAdd}>
                  <MaterialIcons name="add" size={16} color={colors.iconsZinc500} />
                </TouchableOpacity>
              </View>
            </View>
            <Separator />
            {user && user.isAdmin && (
              <View className={styles.marginContainer}>
                <Text className="py-2 text-xs text-zinc-400">Add User Permissions</Text>
                <View className="flex flex-col">
                  <View className="flex flex-row items-center">
                    <Picker
                      style={{ width: "50%" }}
                      selectedValue={userSelect}
                      onValueChange={(val) => setUserSelect(val)}>
                      {usersList.map((u) => (
                        <Picker.Item value={u._id} label={u.username} key={u._id} />
                      ))}
                    </Picker>
                  </View>
                  <View className="flex flex-row items-center gap-2">
                    <View className="flex w-1/2">
                      <Text className="text-xs text-zinc-400">Permissions</Text>
                      <Tags
                        onTags={(tags) => {
                          setNewPermissions(tags);
                        }}
                        maxTags={5}
                        onlyUnique
                        placeholder={"Add permissions"}
                        minChars={3}
                        onlyAutocomplete
                        autoComplete={["read", "write", "admin"]}
                      />
                    </View>
                    <View>
                      <View className="flex flex-row items-center gap-2 space-x-3">
                        <Checkbox id="recursive" value={recursive} onValueChange={setRecursive} />
                        <Text className="text-zinc-800 dark:text-zinc-200">Recursive</Text>
                      </View>
                      <TouchableOpacity
                        className="m-2.5 rounded-md bg-zinc-400 px-4 py-1 text-black"
                        onPress={handleSetPermissions}>
                        <Text>Set Permissions</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              </View>
            )}
            <Separator />
            <View className="m-2 flex flex-row items-center gap-4">
              <Text className="text-xs text-zinc-400">Artwork</Text>
              <AppSlider
                className="mt-4 flex items-center"
                data={artList.map((a) => a.fileName)}
                edit
              />
            </View>
            <Separator />
            <View className="flex flex-row items-center gap-1.5">
              <Text className="text-xs text-zinc-400">Metadata</Text>
              <TextInput
                className="border-b-2 border-zinc-800 px-5 py-4 text-lg text-zinc-800 dark:border-b-zinc-200 dark:text-zinc-200"
                placeholder="New Field"
                placeholderTextColor={colors.iconsZinc500}
                value={newMetadataName}
                onChangeText={setNewMetadataName}
                onSubmitEditing={handleInputAdd}
                autoCapitalize="none"
              />
              <TouchableOpacity
                className="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
                onPress={handleInputAdd}>
                <MaterialIcons name="add" size={16} color={colors.iconsZinc500} />
              </TouchableOpacity>
            </View>
            <View className="flex flex-col gap-4 p-2.5">{generateMeta()}</View>
          </ScrollView>
        </KeyboardAvoidingView>
        <TouchableOpacity className="rounded-md bg-zinc-400 px-5 py-4 " onPress={editSubmit}>
          <Text className="text-center text-lg font-bold text-zinc-200 dark:text-zinc-800">
            Update
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = {
  marginContainer: "my-2",
  metaContainer: "flex flex-row items-center gap-1.5 w-full",
  metaName: "text-zinc-400 text-base font-normal",
  input:
    "w-full border-b-2 border-zinc-800 px-2 py-4 text-lg text-zinc-800 dark:border-b-zinc-200 dark:text-zinc-200"
};

export default MediaEditInfo;
