import { ObjectId } from "mongodb";
import type { RequestHandler } from "./$types";

export const POST: RequestHandler = async (event) => {
  const body = await event.request.json();

  //returns [Media], { nullable: "items" })

  const userID = event.locals.session?.userId ? event.locals.session.userId : "";

  if (!isAdmin(userID)) throw new Error("Must be admin");

  const puser = await UserModel.findById(principleID);

  if (!puser) throw new Error("User not found");

  const updateACL = async (query: any): Promise<Media[] | null> => {
    await mediaModel.updateMany(query, {
      $pull: {
        acl: {
          userID: new ObjectId(principleID)
        }
      }
    });

    if (roles.length) {
      await mediaModel.updateMany(query, {
        $push: {
          acl: {
            userID: new ObjectId(principleID),
            role: roles
          }
        }
      });
    }

    return mediaModel.find(query).populate({
      path: "parents.parent",
      model: "Media"
    });
  };

  const uMedia: Media[] = [];

  for (let i = 0; i < mediaID.length; i++) {
    let cmedia = await updateACL({
      _id: new ObjectId(mediaID[i])
    });

    if (!cmedia) continue;

    uMedia.push(cmedia[0]);

    if (recursive) {
      let recursiveQuery = {};

      if ([MediaType.PLAYLIST, MediaType.COLLECTION].includes(cmedia[0].mediaType)) {
        if (!cmedia[0].smart) {
          recursiveQuery = {
            "parents.ancestors": new ObjectId(cmedia[0]._id)
          };
        }
      } else if (cmedia[0].mediaType === MediaType.ALBUM) {
        recursiveQuery = { album: cmedia[0].name };
      }

      const media = await updateACL(recursiveQuery);

      if (media) uMedia.push(...media);
    }
  }

  return uMedia;
};
