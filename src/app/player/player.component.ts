import { Component, ElementRef, Input, OnInit, ViewChild } from '@angular/core';
import { Track } from '../interfaces/track';

@Component({
  selector: 'app-player',
  templateUrl: './player.component.html',
  styleUrls: ['./player.component.scss']
})
export class PlayerComponent implements OnInit {
  @Input() track:Track;
  @ViewChild('audioPlayer') audioElement!: ElementRef<HTMLAudioElement>;
  @ViewChild('audioPlayer') videoElement!: ElementRef<HTMLAudioElement>;
  playing:boolean;

  constructor() { }

  ngOnInit(): void { }

  ngOnChanges() {
    const audioEle = this.audioElement.nativeElement;
    const videoEle = this.videoElement.nativeElement;
 
    console.log(this.track.name);

    if(this.track.kind == "MPEG audio file") {
      audioEle.src = 'media' + this.track.location;
      audioEle.load();
    }
  }

  isFirstPlaying() {

  }

  previous() {

  }

  play() {
    const audioEle = this.audioElement.nativeElement;
    const videoEle = this.videoElement.nativeElement;

    if(this.track.kind == "MPEG audio file") {
      if(!audioEle.paused) {
        this.playing = false;
        audioEle.pause();
      }
      else {
        this.playing = true;
        audioEle.play();
      }
    }

    //if(this.track.kind = "MPEG audio file") {
    //  if(!audioEle.src) {
    //    audioEle.src = '/mnt/datadrive01/lomedia01/media/Music'+this.track.location;
    //    audioEle.load();
    //  }
    //  
    //  if(!audioEle.paused)
    //    audioEle.pause();
    //  else
    //    audioEle.play();
    //}
  }

  isLastPlaying() {
  }

  next(){

  }

  changeVol(vol: any) {
    const audioEle = this.audioElement.nativeElement;

    console.log(vol);
    audioEle.volume = vol.value;
  }
}
