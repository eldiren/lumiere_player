import type { RequestHandler } from "@sveltejs/kit";
//import { addMediaPost } from "$lib/server/util/media";

export const POST: RequestHandler = async (event) => {
    //addMediaPost(event.request);

    return new Response(null, { status: 200 });
}