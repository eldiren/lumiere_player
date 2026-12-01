import { useAppProvider } from "@/components/AppProvider";
import DismissPlayerSymbol from "@/components/DismissPlayerSymbol";
import { colors, objectId } from "@/utils";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import MaterialIcons from "@react-native-vector-icons/material-icons";
import { ReactNode, useEffect, useState } from "react";
import { useStore } from "@/components/AppStore";
import { useAuthStore } from "@/hooks/useAuthStore";
import { useFetchGraphQL } from "@/hooks/useFetchGraphQL";
import { createArtUrlsMutation, getMediaQuery } from "@/gql";
import { Checkbox } from "expo-checkbox";
import * as ImagePicker from "expo-image-picker";
import Toast from "react-native-toast-message";
import Tags from "@/components/Tags";
import AppSlider from "@/components/AppSlider";
import AppSelect from "@/components/AppSelect";

import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  TextInput,
  ActivityIndicator
} from "react-native";

import {
  CollectionPositionType,
  CreateArtUrlsMutationData,
  CreateArtUrlsMutationVars,
  GetMediaQueryData,
  GetMediaQueryVars,
  MediaArt,
  MediaItemType,
  MediaType,
  MediaUpdateInput,
  MediaUpdateType,
  NotificationOperationType,
  Role
} from "@/interfaces/types";

const buildArtList = (media: MediaItemType | null): MediaArt[] =>
  media
    ? media.artwork.map((a) => ({
        fileName: a,
        file: null,
        fileData: "",
        edit: MediaUpdateType.Unchanged
      }))
    : [];

// name/tags/description live on the document itself, the rest of the fields come from
// its metadata array — the form edits them all through one map.
const buildFormValues = (media: MediaItemType | null) => {
  const values: { [index: string]: MediaUpdateInput } = {};

  if (!media) return values;

  values["tags"] = { name: "tags", value: media.tags, edit: MediaUpdateType.Unchanged };
  values["name"] = { name: "name", value: media.name, edit: MediaUpdateType.Unchanged };
  values["description"] = {
    name: "description",
    value: media.description,
    edit: MediaUpdateType.Unchanged
  };

  for (let idx = 0; idx < media.metadata.length; idx++) {
    const m = media.metadata[idx];
    values[m.name] = { name: m.name, value: m.value, edit: MediaUpdateType.Unchanged };
  }

  return values;
};

// Card wrapper so each block of the form owns its own space — the sections used to
// share one flat column and their controls ran into each other.
const Section: React.FC<{ title: string; children: ReactNode; className?: string }> = ({
  title,
  children,
  className = ""
}) => (
  <View className={`mb-3 rounded-lg bg-neutral-100 p-3 dark:bg-neutral-800 ${className}`}>
    <Text className="mb-2 text-xs uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
      {title}
    </Text>
    {children}
  </View>
);

const MediaEditInfo: React.FC = () => {
  const insets = useSafeAreaInsets();
  const {
    editMedia,
    notificationManager: { addNotification, notifications }
  } = useAppProvider();
  const [collectionSelect, setCollectionSelect] = useState("");
  const [collectionPosition, setCollectionPosition] = useState(
    CollectionPositionType.Front.toString()
  );
  const [userSelect, setUserSelect] = useState("");
  const [recursive, setRecursive] = useState(false);
  const [newPermissions, setNewPermissions] = useState<string[]>([]);
  const [newMetadataName, setNewMetadataName] = useState("");
  const [newMetadataType, setNewMetadataType] = useState("text");
  const [grabbingArt, setGrabbingArt] = useState(false);
  const [uploadingArt, setUploadingArt] = useState(false);
  const { user } = useAuthStore();
  const { fetchGraphQL } = useFetchGraphQL();
  const frozenMeta = ["location", "playDate", "playCount", "size", "totalTime", "kind"];

  const {
    data: collections,
    addCollection,
    deleteCollection,
    updateMedia,
    setPermissions,
    getUsers,
    getCollections,
    usersList
  } = useStore();

  const media = editMedia.length ? editMedia[0] : null;
  const artworkKey = media ? media.artwork.join("|") : "";
  const [artList, setArtList] = useState<MediaArt[]>(() => buildArtList(media));
  const [formValues, setFormValues] = useState<{ [index: string]: MediaUpdateInput }>(() =>
    buildFormValues(media)
  );
  const [editedID, setEditedID] = useState(media?._id);
  const [syncedArtwork, setSyncedArtwork] = useState(artworkKey);

  // Rebuild the form when a different item becomes the one being edited.
  if (media?._id !== editedID) {
    setEditedID(media?._id);
    setSyncedArtwork(artworkKey);
    setArtList(buildArtList(media));
    setFormValues(buildFormValues(media));
  } else if (artworkKey !== syncedArtwork) {
    // The document's artwork changed under us — an upload finished, or a save went
    // through — so take the server's list as the new truth.
    setSyncedArtwork(artworkKey);
    setArtList(buildArtList(media));
  }

  // Albums are the auto-created parent of a track, so they aren't listed or removable
  // as collections — everything else the item hangs off is.
  const collectionParents = media
    ? media.parents.filter((p) => p.parent.mediaType !== MediaType.ALBUM)
    : [];
  const albumParent = media
    ? (media.parents.find((p) => p.parent.mediaType === MediaType.ALBUM) ?? null)
    : null;
  // Covers both halves of the round trip: asking for presigned URLs, then the queued upload.
  const uploadingArtwork =
    uploadingArt ||
    notifications.some((n) => !n.completed && !n.failed && n.extraInfo?.update === "artwork");

  useEffect(() => {
    getUsers();
    getCollections();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleInputChange = (name: string, value: any) => {
    let newFormValues = { ...formValues };
    if (!(newFormValues[name].edit === MediaUpdateType.Add))
      newFormValues[name].edit = MediaUpdateType.Edit;

    newFormValues[name].value = value;
    setFormValues(newFormValues);
  };

  const handleInputDelete = (name: string) => {
    if (!media) return;
    const dataIdx = media.metadata.findIndex((m) => m.name === name);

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
    if (!collectionSelect) return;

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
    if (!newMetadataName) return;

    // The type comes from the picker, or from a shortcut prefix on the name:
    // "@" for a list, "?" for a toggle.
    let nemName = newMetadataName.trim();
    let type = newMetadataType;

    if (nemName.charAt(0) === "@") {
      type = "list";
      nemName = nemName.substring(1);
    } else if (nemName.charAt(0) === "?") {
      type = "toggle";
      nemName = nemName.substring(1);
    }

    if (!nemName) return;

    let nValues = { ...formValues };
    if (!nValues[nemName]) {
      nValues[nemName] = {
        name: nemName,
        value: type === "list" ? [] : type === "toggle" ? false : "",
        edit: MediaUpdateType.Add
      };
    }

    setNewMetadataName("");
    setFormValues(nValues);
  };

  const handleArtDelete = (index: number) => {
    setArtList((prev) => prev.filter((_, i) => i !== index));
  };

  // Picked images go to S3 through presigned URLs, one upload notification each; the
  // media document is repointed at them by the notification queue once they land.
  const handleAddArtwork = async () => {
    if (!media) return;

    let picked: ImagePicker.ImagePickerResult;

    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        Toast.show({
          type: "error",
          text1: "Photo library access is needed to add artwork",
          topOffset: 160
        });
        return;
      }

      picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: true,
        quality: 1
      });
    } catch {
      Toast.show({ type: "error", text1: "Could not open the photo library", topOffset: 160 });
      return;
    }

    if (picked.canceled || !picked.assets.length) return;

    const pFiles = picked.assets.reduce(
      (acc, asset, idx) => {
        const assetMime = asset.mimeType ?? "image/jpeg";
        if (!assetMime.startsWith("image/")) return acc;

        // The API signs each URL with `image/<file extension>`, so the extension and the
        // Content-Type we send have to be derived from the same string or S3 rejects the PUT.
        const ext = assetMime.split("/")[1].split(";")[0].toLowerCase();
        const position = artList.length + idx;

        acc.push({
          fName:
            position < 1 ? `${media._id}_cover.${ext}` : `${media._id}_meta${position - 1}.${ext}`,
          uri: asset.uri,
          mimeType: `image/${ext}`
        });

        return acc;
      },
      [] as { fName: string; uri: string; mimeType: string }[]
    );

    if (!pFiles.length) return;

    setUploadingArt(true);

    fetchGraphQL<CreateArtUrlsMutationData, CreateArtUrlsMutationVars>(createArtUrlsMutation, {
      fileNames: pFiles.map((f) => f.fName)
    })
      .then((res) => {
        if (!res?.createArtUrls?.length) return;

        // Each notification carries the full artwork list as it will stand once that
        // upload lands, so a batch doesn't have earlier files overwritten by later ones.
        const pending = artList.map(
          (a) => `/artwork/${a.fileName.split("/artwork/").slice(-1)[0]}`
        );

        res.createArtUrls.forEach((url, idx) => {
          pending.push(`/artwork/queue/${pFiles[idx].fName}`);

          addNotification({
            id: objectId(),
            file: null,
            fileUri: pFiles[idx].uri,
            mimeType: pFiles[idx].mimeType,
            note: `Uploading artwork ${pFiles[idx].fName}`,
            operation: NotificationOperationType.Upload,
            url,
            extraInfo: {
              id: editMedia.map((m) => m._id),
              artList: [...pending],
              update: "artwork"
            },
            completed: false,
            loaded: 0,
            total: 0,
            failed: false
          });
        });
      })
      .catch(() =>
        Toast.show({ type: "error", text1: "Could not start the artwork upload", topOffset: 160 })
      )
      .finally(() => {
        setUploadingArt(false);
      });
  };

  // Tracks ripped without embedded art can borrow the cover off their album.
  const handleGrabAlbumArt = () => {
    if (!albumParent || grabbingArt) return;

    setGrabbingArt(true);

    fetchGraphQL<GetMediaQueryData, GetMediaQueryVars>(getMediaQuery, {
      mediaID: albumParent.parent._id
    })
      .then((res) => {
        const cover = res?.getMedia?.artwork?.[0];

        if (cover)
          setArtList((prev) => [
            ...prev,
            {
              fileName: cover,
              file: null,
              fileData: "",
              edit: MediaUpdateType.Unchanged
            }
          ]);
      })
      .catch(() =>
        Toast.show({ type: "error", text1: "Could not fetch the album artwork", topOffset: 160 })
      )
      .finally(() => {
        setGrabbingArt(false);
      });
  };

  const editSubmit = () => {
    if (!media) return;

    const updates = Object.entries(formValues)
      .map((m) => m[1])
      .filter((m) => m.edit !== MediaUpdateType.Unchanged);

    if (artList.length !== media.artwork.length) {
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
    return Object.entries(formValues).map((m) => {
      const name = m[1].name;
      const frozen = frozenMeta.includes(name);
      const deleted = m[1].edit === MediaUpdateType.Delete;
      const removable = !["name", "tags", "description", "artwork", ...frozenMeta].includes(name);
      let mInput: ReactNode;

      if (Array.isArray(m[1].value))
        mInput = (
          <View className="flex-1">
            <Text className={styles.metaName}>{name}</Text>
            <Tags
              tags={m[1].value}
              onTags={(tags) => {
                handleInputChange(name, tags);
              }}
              onlyUnique
              placeholder={`Add ${name}`}
              minChars={3}
            />
          </View>
        );
      else if (typeof m[1].value === "boolean")
        mInput = (
          <View className="flex-1 flex-row items-center gap-3 py-2">
            <Checkbox
              value={m[1].value}
              onValueChange={(val) => handleInputChange(name, val)}
              disabled={frozen}
              color={m[1].value ? colors.iconsActive : undefined}
            />
            <Text
              className={`flex-1 text-zinc-800 dark:text-zinc-200 ${
                deleted ? "line-through" : "no-underline"
              }`}>
              {name}
            </Text>
          </View>
        );
      else if (name === "description")
        mInput = (
          <View className="flex-1">
            <Text className={styles.metaName}>{name}</Text>
            <TextInput
              className={`${styles.textarea} ${deleted ? "line-through" : "no-underline"}`}
              multiline
              textAlignVertical="top"
              value={m[1].value}
              onChangeText={(val) => handleInputChange(name, val)}
              editable={!frozen}
            />
          </View>
        );
      else
        mInput = (
          <View className="flex-1">
            <Text className={`${styles.metaName} ${frozen ? "text-zinc-500" : ""}`}>{name}</Text>
            <TextInput
              className={`${styles.input} ${
                frozen ? "text-zinc-500 dark:text-zinc-500" : "text-zinc-800 dark:text-zinc-200"
              } ${deleted ? "line-through" : "no-underline"}`}
              keyboardType={typeof m[1].value === "string" ? "default" : "numeric"}
              value={typeof m[1].value === "string" ? m[1].value : String(m[1].value ?? "")}
              onChangeText={(val) => handleInputChange(name, val)}
              editable={!frozen}
            />
          </View>
        );

      // Keyed by item as well: Tags seeds its own state once, so a row has to remount
      // when the edited media changes.
      return (
        <View className={styles.metaContainer} key={`${editedID}-${name}`}>
          {mInput}
          {removable ? (
            <TouchableOpacity
              className="mb-1 h-9 w-9 items-center justify-center rounded-full"
              onPress={() => handleInputDelete(name)}>
              <MaterialIcons
                name={deleted ? "restore-from-trash" : "delete"}
                size={20}
                color={colors.iconsZinc500}
              />
            </TouchableOpacity>
          ) : null}
        </View>
      );
    });
  };

  if (!media?._id)
    return (
      <View
        className="flex-1 items-center justify-center bg-neutral-200 dark:bg-neutral-900"
        style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
        <DismissPlayerSymbol />
        <Text className="text-zinc-800 dark:text-zinc-200">No media selected</Text>
      </View>
    );

  return (
    <View
      className="flex-1 bg-neutral-200 dark:bg-neutral-900"
      style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <DismissPlayerSymbol />
      <View className="flex-1 px-4 pt-8">
        <Text
          numberOfLines={2}
          className="py-2.5 text-xl font-bold text-zinc-800 dark:text-zinc-200">
          Editing {media.name}
        </Text>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          keyboardVerticalOffset={insets.bottom + 24}
          className="flex-1">
          <ScrollView
            className="flex-1"
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: 24 }}>
            <Section title="Collections">
              {collectionParents.length > 0 ? (
                collectionParents.map((p) => (
                  <View className="flex-row items-center gap-2" key={p.parent._id}>
                    <Text numberOfLines={1} className="flex-1 text-zinc-800 dark:text-zinc-200">
                      {p.parent.name}
                    </Text>
                    <TouchableOpacity
                      className="h-9 w-9 items-center justify-center rounded-full"
                      onPress={() => handleCollectionDelete(p.parent._id)}>
                      <MaterialIcons name="delete" size={20} color={colors.iconsZinc500} />
                    </TouchableOpacity>
                  </View>
                ))
              ) : (
                <Text className="text-zinc-800 dark:text-zinc-200">Not in a Collection</Text>
              )}
            </Section>

            <Section title="Add to Collection">
              <AppSelect
                label="Collection"
                items={collections.map((c) => ({ value: c._id, label: c.name }))}
                value={collectionSelect}
                onChange={setCollectionSelect}
              />
              <AppSelect
                className="mt-3"
                label="Position"
                items={[
                  { value: CollectionPositionType.Front.toString(), label: "Front" },
                  { value: CollectionPositionType.Back.toString(), label: "Back" }
                ]}
                value={collectionPosition}
                onChange={setCollectionPosition}
              />
              <TouchableOpacity
                className={`mt-3 flex-row items-center justify-center gap-1 rounded-md bg-zinc-400 px-4 py-2 ${
                  collectionSelect ? "" : "opacity-50"
                }`}
                disabled={!collectionSelect}
                onPress={handleCollectionAdd}>
                <MaterialIcons name="add" size={18} color={colors.textLightZinc800} />
                <Text className="font-semibold text-zinc-800">Add</Text>
              </TouchableOpacity>
            </Section>

            {user && user.isAdmin && (
              <Section title="Add User Permissions">
                <AppSelect
                  label="User"
                  items={usersList.map((u) => ({ value: u._id, label: u.username }))}
                  value={userSelect}
                  onChange={setUserSelect}
                />
                <View className="mt-3">
                  <Text className="text-xs text-zinc-500 dark:text-zinc-400">Permissions</Text>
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
                <View className="mt-3 flex-row items-center gap-3">
                  <Checkbox
                    id="recursive"
                    value={recursive}
                    onValueChange={setRecursive}
                    color={recursive ? colors.iconsActive : undefined}
                  />
                  <Text className="flex-1 text-zinc-800 dark:text-zinc-200">Recursive</Text>
                </View>
                <TouchableOpacity
                  className={`mt-3 items-center rounded-md bg-zinc-400 px-4 py-2 ${
                    userSelect ? "" : "opacity-50"
                  }`}
                  disabled={!userSelect}
                  onPress={handleSetPermissions}>
                  <Text className="font-semibold text-zinc-800">Set Permissions</Text>
                </TouchableOpacity>
              </Section>
            )}

            <Section title="Artwork">
              <AppSlider
                className="flex items-center"
                data={artList.map((a) => a.fileName)}
                edit
                onDelete={handleArtDelete}
              />
              {uploadingArtwork ? (
                <View className="mt-3 flex-row items-center justify-center gap-2">
                  <ActivityIndicator size="small" color={colors.iconsZinc500} />
                  <Text className="text-zinc-500 dark:text-zinc-400">Uploading artwork…</Text>
                </View>
              ) : null}
              <View className="mt-3 flex-row gap-2">
                <TouchableOpacity
                  className={`flex-1 flex-row items-center justify-center gap-1 rounded-md bg-zinc-400 px-3 py-2 ${
                    uploadingArtwork ? "opacity-50" : ""
                  }`}
                  disabled={uploadingArtwork}
                  onPress={handleAddArtwork}>
                  <MaterialIcons
                    name="add-photo-alternate"
                    size={18}
                    color={colors.textLightZinc800}
                  />
                  <Text className="font-semibold text-zinc-800">Add artwork</Text>
                </TouchableOpacity>
                {albumParent && artList.length === 0 ? (
                  <TouchableOpacity
                    className={`flex-1 flex-row items-center justify-center gap-1 rounded-md bg-zinc-400 px-3 py-2 ${
                      grabbingArt ? "opacity-50" : ""
                    }`}
                    disabled={grabbingArt}
                    onPress={handleGrabAlbumArt}>
                    <MaterialIcons name="album" size={18} color={colors.textLightZinc800} />
                    <Text className="font-semibold text-zinc-800">Use album art</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </Section>

            <Section title="Metadata">
              <View className="flex-row items-end gap-2">
                <View className="flex-1">
                  <Text className="text-xs text-zinc-500 dark:text-zinc-400">New field</Text>
                  <TextInput
                    className={styles.input}
                    placeholder="New Field"
                    placeholderTextColor={colors.iconsZinc500}
                    value={newMetadataName}
                    onChangeText={setNewMetadataName}
                    onSubmitEditing={handleInputAdd}
                    autoCapitalize="none"
                  />
                </View>
                <AppSelect
                  className="w-28"
                  label="Type"
                  items={[
                    { value: "text", label: "Text" },
                    { value: "list", label: "List" },
                    { value: "toggle", label: "Toggle" }
                  ]}
                  value={newMetadataType}
                  onChange={setNewMetadataType}
                />
                <TouchableOpacity
                  className="mb-1 h-9 w-9 items-center justify-center rounded-full"
                  onPress={handleInputAdd}>
                  <MaterialIcons name="add" size={20} color={colors.iconsZinc500} />
                </TouchableOpacity>
              </View>
              <View className="mt-2 flex-col gap-4">{generateMeta()}</View>
            </Section>
          </ScrollView>
        </KeyboardAvoidingView>
        <TouchableOpacity className="my-3 rounded-md bg-zinc-400 px-5 py-4" onPress={editSubmit}>
          <Text className="text-center text-lg font-bold text-zinc-800">Update</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = {
  metaContainer: "flex flex-row items-end gap-2 w-full",
  metaName: "text-xs text-zinc-500 dark:text-zinc-400",
  input:
    "w-full border-b-2 border-zinc-400 px-1 py-2 text-lg text-zinc-800 dark:border-b-zinc-600 dark:text-zinc-200",
  textarea:
    "w-full min-h-24 rounded-md border border-zinc-400 p-2 text-base text-zinc-800 dark:border-zinc-600 dark:text-zinc-200"
};

export default MediaEditInfo;
