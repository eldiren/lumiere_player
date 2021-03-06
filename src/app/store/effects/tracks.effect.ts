import { Injectable } from '@angular/core';
import { Actions, ofType, createEffect } from '@ngrx/effects';
import { of } from 'rxjs';
import { switchMap, map, catchError } from 'rxjs/operators';

import { TracksService } from '../../services/tracks.service';
import * as fromTracks from '../actions/tracks.action';

@Injectable()
export class TracksEffects {
    constructor(
        private tracksSvc: TracksService,
        private actions$: Actions
    ) {}

    loadTracks$ = createEffect(() => this.actions$.pipe(
        ofType(fromTracks.loadTracks),
        switchMap((action) => {
            return this.tracksSvc.getTracks(action.playlist).pipe(
                map(data => fromTracks.loadTracksSuccess({tracks: (data.data as any).getTracks})),
                catchError(err => of(fromTracks.loadTracksFail(err)))
            );
        })
    ))
}