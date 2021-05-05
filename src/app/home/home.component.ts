import { Component, OnInit } from '@angular/core';
import { Observable } from 'rxjs';

import { ElectronService } from '../core/services';
import { Store } from '@ngrx/store';
import { Track, TracksState } from '../interfaces/track';
import { 
  loadTracks,
  getTracks
} from '../store';

@Component({
  selector: 'app-home',
  templateUrl: './home.component.html',
  styleUrls: ['./home.component.scss']
})
export class HomeComponent implements OnInit {
  currentTrack: Track;
  tracks$!: Observable<Track[]>;
  
  constructor(private electronService: ElectronService, private store:Store<TracksState>) { }

  ngOnInit() {
    this.store.dispatch(loadPlaylists());

    this.tracks$ = this.store.select(getTracks);
  }

  loadTracks(playlist: string): void {
    this.store.dispatch(loadTracks({playlist}));
  }

  selectTrack(track: Track) {
    this.currentTrack = track;
  }
}
