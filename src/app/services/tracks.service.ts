import { Injectable } from '@angular/core';
import { Apollo } from 'apollo-angular';

import { getTracksQuery } from './graphql';

@Injectable()
export class TracksService {
  constructor(private _apollo: Apollo) { }

  getTracks (playlist: string) {
    return this._apollo.query({
      query: getTracksQuery,
      variables: {
        limit: 3
      }
    })
  }
}