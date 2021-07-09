from typing import Collection
import os
import pymongo
import json
from dotenv import load_dotenv

load_dotenv()

cluster = pymongo.MongoClient(os.getenv('MONGODB'))
db = cluster["lumiereplayer"]
collPlaylists = db["playlists"]
collTracks = db["tracks"]

with open('playlists.json', 'r') as pf:
    plist = json.load(pf)

    for l in plist:
        try:
            collPlaylists.insert_one({'name': l['Name']})
        except TypeError:
            print("playlist error")
            print(1)
            pass
        for track in l['Tracks']:
            try:
                fTrack = collTracks.find_one({'location': track['Location']})
                collPlaylists.update_one({'playlist': l['Name']}, {
                    '$push': {'tracks': fTrack['_id']}})
            except TypeError:
                print("Track error")
                print(track)
                pass
