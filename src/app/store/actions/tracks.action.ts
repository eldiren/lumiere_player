import { createAction, props } from '@ngrx/store';
import { Track } from '../../interfaces/track';

export const loadTracks = createAction('[Tracks] Load Tracks', props<{playlist: string}>());
export const loadTracksFail = createAction('[Tracks] Load Tracks Fail', props<any>());
export const loadTracksSuccess = createAction('[Tracks] Load Tracks Success', props<{tracks: Track[]}>());