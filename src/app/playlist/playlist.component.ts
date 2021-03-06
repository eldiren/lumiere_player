import { Component, Input, OnInit, Output, EventEmitter } from '@angular/core';
import { Playlist } from '../interfaces/playlist';

@Component({
  selector: 'app-playlist',
  templateUrl: './playlist.component.html',
  styleUrls: ['./playlist.component.scss']
})
export class PlaylistComponent implements OnInit {
  @Input() playlists: Playlist[];

  @Output() playlistEvent = new EventEmitter<string>();

  constructor() { }

  ngOnInit(): void { }

  loadPlaylist(playlist:string) {
    this.playlistEvent.emit(playlist);
  }
}
