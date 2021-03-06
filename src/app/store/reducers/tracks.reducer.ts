import * as fromTracks from '../actions/tracks.action';
import { TracksState } from '../../interfaces/track';
import { createFeatureSelector, createReducer, createSelector, on } from '@ngrx/store';

export const initialState:TracksState = {
    data: [],
    loaded: false,
    loading: false,
    hasError: false,
    errors: null
};

export const tracksReducer = createReducer(initialState,
    on(fromTracks.loadTracks, state => ({...state, loading: true})),
    on(fromTracks.loadTracksSuccess, (state, action) => ({...state, data: action.tracks, loading: false, loaded: true})),
    on(fromTracks.loadTracksFail, state => ({...state, loading: false, loaded: false}))
);

export const getTracksState = createFeatureSelector<TracksState>('tracks');
export const getTracks = createSelector(
    getTracksState,
    (state: TracksState) => state.data
    );