import { Injectable } from '@angular/core';
import { Actions, ofType, createEffect } from '@ngrx/effects';
import { of } from 'rxjs';
import { switchMap, map, catchError } from 'rxjs/operators';

import { PlaylistService } from '../../services/playlist.service';
import * as fromPlaylist from '../actions/playlist.action';

@Injectable()
export class PlaylistEffects {
    constructor(
        private playlistSvc: PlaylistService,
        private actions$: Actions
    ) {}

    loadTracks$ = createEffect(() => this.actions$.pipe(
        ofType(fromPlaylist.loadPlaylists),
        switchMap(() => {
            return this.playlistSvc.loadPlaylists().pipe(
                map(data => fromPlaylist.loadPlaylistsSuccess({playlists: (data.data as any).loadPlaylists})),
                catchError(err => of(fromPlaylist.loadPlaylistsFail(err)))
            );
        })
    ))
}