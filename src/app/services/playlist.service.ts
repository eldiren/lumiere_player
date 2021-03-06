import { Injectable } from '@angular/core';
import { Apollo } from 'apollo-angular';

import { getTracksQuery } from './graphql';

@Injectable()
export class PlaylistService {
  constructor(private _apollo: Apollo) { }

  loadPlaylists () {
    return this._apollo.query({
      query: getTracksQuery,
      variables: {
        limit: 3
      }
    })
  }
}