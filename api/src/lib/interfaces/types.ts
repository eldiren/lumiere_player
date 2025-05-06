import { ObjectId } from "mongodb";
import { z } from "zod";

function isInArray<T, Element extends T>(
  element: T,
  array: readonly Element[]
): element is Element {
  const arrayT: readonly T[] = array;
  return arrayT.includes(element);
}

export const Role = {
  ADMIN: 0,
  READ: 1,
  EDIT: 2
} as const;

export const MediaType = {
  TRACK: 0,
  VIDEO: 1,
  PLAYLIST: 2,
  ALBUM: 3,
  COLLECTION: 4,
  YOUTUBE: 5
} as const;

export const MediaUpdateType = {
  ADD: 0,
  EDIT: 1,
  DELETE: 2
} as const;

export const CollectionPositionType = {
  FRONT: 0,
  BACK: 1
} as const;

export const authInputSchema = z
  .object({
    password: z
      .string({ required_error: "Password is required" })
      .min(6, "Password must be at least 6 characters")
      .max(32, "Password must be at most 32 characters"),
    username: z
      .string()
      .min(4, "Username must be at least 4 characters")
      .max(20, "Username must be at most 20 characters")
      .optional(),
    email: z
      .string()
      .email()
      .min(6, "Email must be at least 6 characters")
      .max(140, "Email must be at most 140 characters")
      .optional()
  })
  .refine((data) => data.username || data.email, {
    message: "Either 'username' or 'email' must be provided",
    path: ["username", "email"]
  });

export type AuthInput = z.infer<typeof authInputSchema>;

export const registerInputSchema = z.object({
  username: z
    .string()
    .min(4, "Username must be at least 4 characters")
    .max(20, "Username must be at most 20 characters")
    .optional(),
  email: z
    .string()
    .email()
    .min(6, "Email must be at least 6 characters")
    .max(140, "Email must be at most 140 characters")
    .optional(),
  password: z
    .string({ required_error: "Password is required" })
    .min(6, "Password must be at least 6 characters")
    .max(32, "Password must be at most 32 characters"),
  confirmPassword: z
    .string({ required_error: "Confirm password is required" })
    .min(6, "Password must be at least 6 characters")
    .max(32, "Password must be at most 32 characters")
});

export type RegisterInput = z.infer<typeof registerInputSchema>;

export const getCollectionInputSchema = z.object({
  limit: z.number().optional(),
  offset: z.number().optional(),
  types: z.array(z.number({ invalid_type_error: "Types must be a MediaType or number" }).optional())
});

export type getCollectionInput = z.infer<typeof getCollectionInputSchema>;

export const addCollectionInputSchema = z.object({
  name: z.string({ required_error: "Collection name is required" }),
  type: z.number().refine((v) => isInArray(v, [MediaType.COLLECTION, MediaType.PLAYLIST]), {
    message: "Type must be a MediaType collection or playlist"
  })
});

export const dbUserSchema = z.object({
  _id: z.instanceof(ObjectId),
  name: z.string(),
  email: z.string().email(),
  emailVerified: z.boolean(),
  createdAt: z.date(),
  updatedAt: z.date(),
  username: z.string(),
  displayUsername: z.string(),
  profileimg: z.string(),
  role: z.array(z.number())
});

export type DBUser = z.infer<typeof dbUserSchema>;

export const userSchema = z.object({
  _id: z.string(),
  name: z.string(),
  email: z.string().email(),
  emailVerified: z.boolean(),
  createdAt: z.date(),
  updatedAt: z.date(),
  username: z.string(),
  displayUsername: z.string(),
  profileimg: z.string(),
  role: z.array(z.number()),
  isAdmin: z.boolean()
});

export type User = z.infer<typeof userSchema>;

export const parentSchema = z.object({
  parent: z.union([
    z.instanceof(ObjectId),
    z.object({ _id: z.instanceof(ObjectId), mediaType: z.number(), name: z.string() })
  ]),
  ancestors: z.instanceof(ObjectId).array(),
  order: z.string()
});

export const metadataSchema = z.object({
  name: z.string(),
  value: z.any()
});

export type Metadata = z.infer<typeof metadataSchema>;

export const bookmarkSchema = z.object({
  note: z.string(),
  time: z.number()
});

const smartCriteriaSchema = z.object({
  op: z.string(),
  value: z.any()
});

export const smartQuerySchema = z.object({
  operation: z.string(),
  field: z.string(),
  criteria: smartCriteriaSchema
});

export type SmartQuery = z.infer<typeof smartQuerySchema>;

export const mediaACLSchema = z.object({
  userID: z.instanceof(ObjectId),
  role: z.array(z.number())
});

export const mediaSchema = z.object({
  _id: z.instanceof(ObjectId),
  acl: z.array(mediaACLSchema),
  mediaType: z.number(),
  parents: z.array(parentSchema),
  dateModified: z.date(),
  dateAdded: z.date(),
  rating: z.number(),
  name: z.string(),
  tags: z.array(z.string().optional()),
  metadata: z.array(metadataSchema),
  bookmarks: z.array(bookmarkSchema),
  smart: z.boolean().optional(),
  smartQuery: z.array(smartQuerySchema).optional(),
  artwork: z.array(z.string()),
  description: z.string()
});

export type Media = z.infer<typeof mediaSchema>;

export const setPermissionsSchema = z.object({
  principleID: z.string(),
  mediaID: z.array(z.string()),
  recursive: z.boolean(),
  roles: z.array(z.number())
});

export const collectionInputSchema = z.object(
  {
    id: z.string({ required_error: "Collection ID is required" }),
    name: z.string({ required_error: "Collection name is required" }),
    mediaType: z.coerce.number({
      required_error: "MediaType is required",
      invalid_type_error: "MediaType must be a number"
    })
  },
  {
    required_error: "Collection is required"
  }
);

export type CollectionInput = z.infer<typeof collectionInputSchema>;

export const getCollectionMediaInputSchema = z.object({
  collection: collectionInputSchema,
  limit: z.coerce.number({ invalid_type_error: "Limit must be a number" }),
  mediaID: z.string().default("")
});

export const reorderCollectionInputSchema = z.object({
  collection: collectionInputSchema,
  after: z.boolean({ required_error: "After is required" }),
  destinationOrder: z.string({ required_error: "Destination order is required" }),
  mediaID: z.string({ required_error: "Media ID is required" })
});

export const addMediaToCollectionInputSchema = z.object({
  mediaID: z
    .array(z.string(), { invalid_type_error: "Media IDs must be an array of strings" })
    .nonempty({ message: "Media IDs are required" }),
  collectionID: z.string({ required_error: "Collection ID is required" }),
  position: z.number().refine((v) => isInArray(v, Object.values(CollectionPositionType)), {
    message: "Position must be a CollectionPositionType"
  })
});

export const mediaUpdateInputSchema = z.object({
  name: z.string(),
  value: z.any(),
  edit: z.number()
});

export type MediaUpdateInput = z.infer<typeof mediaUpdateInputSchema>;

export const metadataInputSchema = z.object({
  name: z.string(),
  value: z.any()
});

export const bookmarkInputSchema = z.object({
  note: z.string(),
  time: z.number()
});

export const mediaInputSchema = z.object({
  name: z.string(),
  mediaType: z.number(),
  dateModified: z.date(),
  dateAdded: z.date(),
  rating: z.number(),
  metadata: metadataInputSchema.array(),
  tags: z.string().array(),
  bookmarks: bookmarkInputSchema.array(),
  artwork: z.string().array(),
  description: z.string()
});

export type MediaInput = z.infer<typeof mediaInputSchema>;

export const userInfoInputSchema = z
  .object({
    id: z.union([z.string(), z.instanceof(ObjectId)]).optional(),
    username: z.string().optional()
  })
  .refine((data) => data.id || data.username, {
    message: "Either 'username' or 'id' must be provided",
    path: ["username", "id"]
  });
