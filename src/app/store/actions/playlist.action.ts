import { createAction, props } from '@ngrx/store';
import { Playlist } from '../../interfaces/playlist';

export const loadPlaylists = createAction('[Playlist] Load Playlists');
export const loadPlaylistsFail = createAction('[Playlist] Load Playlists Fail', props<any>());
export const loadPlaylistsSuccess = createAction('[Playlist] Load Playlists Success', props<{playlists: Playlist[]}>());