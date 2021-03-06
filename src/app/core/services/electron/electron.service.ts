import { Injectable } from '@angular/core';

// If you import a module but never use any of the imported values other than as TypeScript types,
// the resulting javascript file will look as if you never imported the module at all.
import { ipcRenderer, webFrame, remote } from 'electron';
import * as childProcess from 'child_process';
import * as fs from 'fs';
import * as mongoose from 'mongoose';
import { BehaviorSubject } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class ElectronService {
  ipcRenderer: typeof ipcRenderer;
  webFrame: typeof webFrame;
  remote: typeof remote;
  childProcess: typeof childProcess;
  fs: typeof fs;
  mongoose: typeof mongoose;
  private assetsSubject = new BehaviorSubject<any>([])
  assetsData = this.assetsSubject.asObservable()
  db
  assetsModel

  get isElectron(): boolean {
    return !!(window && window.process && window.process.type);
  }

  constructor() {
    // Conditional imports
    if (this.isElectron) {
      this.ipcRenderer = window.require('electron').ipcRenderer;
      this.webFrame = window.require('electron').webFrame;

      // If you wan to use remote object, pleanse set enableRemoteModule to true in main.ts
      // this.remote = window.require('electron').remote;

      this.childProcess = window.require('child_process');
      this.fs = window.require('fs');
      this.mongoose = window.require('mongoose')

      this.db = this.mongoose.createConnection("mongodb://localhost:27017/lumiere_editor")

      var assetsSchema = new this.mongoose.Schema({
        "assetType": Number,
        "envVarName": String,
        "location": String,
        "name": String,
        "notes": String,
        "parent": this.mongoose.SchemaTypes.ObjectId,
        "description": String,
        "tags": this.mongoose.SchemaTypes.Array,
        "previews": Object,
        "categories": this.mongoose.SchemaTypes.Array
      })

      this.assetsModel = this.db.model("assets", assetsSchema)
    }
  }

  async getProjects() {
    await this.assetsModel.find({
      'parent': this.mongoose.Types.ObjectId("000000000000000000000000")}, (err, docs) => {
        let items = []
        docs.forEach(doc => {
          items.push({
            "name": doc.name
          })
        });

        this.assetsSubject.next(items) 
      })  
  }
}
