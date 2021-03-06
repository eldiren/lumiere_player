import { Component, Input, OnInit, Output, EventEmitter } from '@angular/core';
import { Track } from '../interfaces/track';

@Component({
  selector: 'app-tracks',
  templateUrl: './tracks.component.html',
  styleUrls: ['./tracks.component.scss']
})
export class TracksComponent implements OnInit {
  @Input() tracks: Track[]
  constructor() { }

  @Output('track') trackEmitter = new EventEmitter<Track>();

  ngOnInit(): void { }

  loadTrack(track:Track, index:Number) {
    this.trackEmitter.emit(track);
  }
}
