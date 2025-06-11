import { readFileSync } from 'fs';
import * as mime from "mime-types";
import path from 'path';
import { spawn } from 'child_process';
import { ytdlpPlaylistInfo, ytdplStatus, ytdplVideoInfo } from './interfaces/types.js';

export const isDev = (): boolean => process.env.NODE_ENV === 'development'

export const isMac = (): boolean => process.platform === 'darwin'

export const upsertKeyValue = (obj: { [x: string]: any; }, keyToChange: string, value: any) => {
  const keyToChangeLower = keyToChange.toLowerCase();
  for (const key of Object.keys(obj)) {
    if (key.toLowerCase() === keyToChangeLower) {
      // Reassign old key
      obj[key] = value;
      // Done
      return;
    }
  }
  // Insert at end instead
  obj[keyToChange] = value;
}


export const encodeFromFile = async (filePath: string): Promise<string> => {
  if (!filePath) throw new Error('filePath is required.');

  let mediaType: string | boolean = mime.lookup(filePath);
  if (mediaType === false)
    throw new Error('Media type unrecognized.');
  else if (typeof mediaType !== 'string')
    throw new Error('Media type is not string.');

  const fileData = readFileSync(filePath);
  mediaType = /\//.test(mediaType) ? mediaType : 'image/' + mediaType;
  const dataBase64 = Buffer.isBuffer(fileData) ? fileData.toString('base64') : Buffer.from(fileData).toString('base64');

  return 'data:' + mediaType + ';base64,' + dataBase64;
}

export const ytGetInfo = (appPath: string, url: string) => {
  return new Promise<ytdplVideoInfo | ytdlpPlaylistInfo>((resolve, reject) => {
    let finalData = ""

    const child = spawn(
      `${path.join(appPath, './', 'bin')}/yt-dlp`,
      [
        "-J",
        url
      ])

    child.stdout.on('data', (data) => {
      finalData += data;
    });

    child.stderr.on('data', (data) => {
      console.error(`stderr: ${data}`);
    });

    child.on('error', (error) => {
      console.error(`error: ${error.message}`);
    });

    child.on('exit', (code, signal) => {
      if (code === 0) resolve(JSON.parse(finalData));
      else
        reject(new Error(`yt-dlp process exited with code ${code} and signal ${signal}`))
    });
  })
}

export const ytDownload = (event: Electron.IpcMainInvokeEvent, appPath: string, youtubeID: string, downloadLocation: string) => {
  return new Promise((resolve, reject) => {
    const child = spawn(
      `${path.join(appPath, './', 'bin')}/yt-dlp`,
      [
        "--progress-template",
        "%(progress)j",
        "-f",
        "bestvideo[height<=1080]+bestaudio/best[height<=1080]",
        "--merge-output-format",
        "mp4",
        "-o",
        downloadLocation,
        `http://www.youtube.com/watch?v=${youtubeID}`
      ])

    child.stdout.on('data', (data) => {
      if (data.includes('{"status":')) {
        try {
          const status: ytdplStatus = JSON.parse(data);

          event.sender.send("onYoutubeProgress", {
            vID: youtubeID,
            progress: status.downloaded_bytes / status.total_bytes,
          });
        } catch (err) { console.log(err) }
      }
    });

    child.stderr.on('data', (data) => {
      console.error(`stderr: ${data}`);
    });

    child.on('error', (error) => {
      console.error(`error: ${error.message}`);
    });

    child.on('exit', (code, signal) => {
      if (code !== 0) reject(new Error(`yt-dlp process exited with code ${code} and signal ${signal}`))

      resolve(0);
    });
  })
}

export const getFileExtension = (fileName: string): string => {
  const idx = fileName.lastIndexOf(".");
  return idx !== -1 ? fileName.slice(idx + 1) : '';
}