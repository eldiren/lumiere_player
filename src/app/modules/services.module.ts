import { NgModule } from '@angular/core';

import { UserService } from '../services/user.service';
import { TracksService } from '../services/tracks.service';
import { PlaylistService } from '../services/playlist.service';

@NgModule({
  declarations: [],
  imports: [],
  providers: [
    UserService,
    TracksService,
    PlaylistService
]
})
export class ServicesModule { }
